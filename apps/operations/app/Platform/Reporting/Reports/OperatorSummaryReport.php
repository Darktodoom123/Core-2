<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Reports;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\PersonnelCredentialStatus;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Support\ReportPage;
use App\Platform\Reporting\Support\ReportPeriod;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * What each Operator did in a period (FR-RPT-004): jobs by scheduled start, hours by shift start.
 * Qualifications are listed by name and date only; no licence or phone number is ever read.
 *
 * @phpstan-type Qualification array{name: string, expires_at: string, is_expired: bool}
 * @phpstan-type Licence array{expires_at: string|null}
 * @phpstan-type OperatorRow array{operator_id: int, name: string, is_active: bool, jobs_assigned: int, jobs_completed: int, declines: int, shifts: int, operating_minutes: int, on_duty_minutes: int, days_at_warning: int, days_at_cap: int, qualifications: list<Qualification>, has_credential: bool, licence: Licence|null, credential_issue: string|null}
 */
final class OperatorSummaryReport
{
    public const EXPIRY_WARNING_DAYS = 30;

    /** An operator was on a job when they did not decline it and were still on it when it was due to start. */
    private const KEPT = 'personnel.response_status <> ? AND (personnel.active_until IS NULL OR personnel.active_until > dispatch_jobs.scheduled_start)';

    /** What a list may put first, so a link about some operators opens on them. */
    public const FIRST = ['expired', 'expiring', 'none'];

    public function __construct(private readonly DispatchResourceEligibility $eligibility) {}

    public static function canView(User $user): bool
    {
        return $user->can(PermissionName::DispatchViewAll->value) && $user->can(PermissionName::AssignmentsViewAll->value);
    }

    /** @return array<string, mixed> */
    public function build(ReportPeriod $period, int $page, ?string $first = null): array
    {
        $rows = self::firstOnes($this->rows($period), $first);

        return [
            'period' => $period->toArray(),
            'thresholds' => ['warning_minutes' => DoleOperatingLimit::WARNING_MINUTES, 'cap_minutes' => DoleOperatingLimit::CAP_MINUTES],
            'totals' => $this->totals($rows, $period),
            'rows' => array_slice($rows, ($page - 1) * ReportPage::SIZE, ReportPage::SIZE),
            'meta' => ReportPage::meta($page, count($rows)),
        ];
    }

    /**
     * Every active Operator by name, and former ones who had a job or a shift in the period.
     *
     * @return list<OperatorRow>
     */
    public function rows(ReportPeriod $period): array
    {
        $jobs = $this->jobs($period);
        $duty = $this->duty($period);
        $qualifications = $this->qualifications();
        $judgedAt = now(ReportPeriod::TIMEZONE);
        $listedUpTo = self::listedUpTo();
        $operators = User::role(RoleName::CraneOperator->value)
            ->with('personnelCredentials:id,user_id,kind,credential_type,status,issued_at,expires_at')
            ->orderBy('name')->orderBy('id')
            ->get(['id', 'name', 'is_active', 'suspended_at']);

        $rows = [];
        foreach ($operators as $user) {
            $id = (int) $user->id;
            $isActive = $user->is_active && $user->suspended_at === null;
            if (! $isActive && ! isset($jobs[$id]) && ! isset($duty[$id])) {
                continue;
            }

            $rows[] = [
                'operator_id' => $id,
                'name' => $user->name,
                'is_active' => $isActive,
                ...($jobs[$id] ?? ['jobs_assigned' => 0, 'jobs_completed' => 0, 'declines' => 0]),
                ...($duty[$id] ?? ['shifts' => 0, 'operating_minutes' => 0, 'on_duty_minutes' => 0, 'days_at_warning' => 0, 'days_at_cap' => 0]),
                'qualifications' => $qualifications[$id] ?? [],
                ...$this->credential($user, $judgedAt, $listedUpTo),
            ];
        }

        return $rows;
    }

    /**
     * Totals over all listed operators. A job counts once however many of them were on it.
     *
     * @param  list<OperatorRow>  $rows
     * @return array{operators: int, jobs_assigned: int, jobs_completed: int, declines: int, shifts: int, operating_minutes: int, on_duty_minutes: int, days_at_warning: int, days_at_cap: int, operators_with_expired: int, operators_with_expiring: int, operators_without_credential: int}
     */
    public function totals(array $rows, ReportPeriod $period): array
    {
        $sum = static fn (string $key): int => (int) array_sum(array_column($rows, $key));
        $withQualification = static fn (bool $expired): int => count(array_filter(
            $rows,
            static fn (array $row): bool => in_array($expired, array_column($row['qualifications'], 'is_expired'), true),
        ));

        return [
            'operators' => count($rows),
            ...$this->jobsWithOperator($period, array_column($rows, 'operator_id')),
            'declines' => $sum('declines'),
            'shifts' => $sum('shifts'),
            'operating_minutes' => $sum('operating_minutes'),
            'on_duty_minutes' => $sum('on_duty_minutes'),
            'days_at_warning' => $sum('days_at_warning'),
            'days_at_cap' => $sum('days_at_cap'),
            'operators_with_expired' => $withQualification(true),
            'operators_with_expiring' => $withQualification(false),
            'operators_without_credential' => count($rows) - count(array_filter(array_column($rows, 'has_credential'))),
        ];
    }

    /**
     * @param  list<OperatorRow>  $rows
     * @return list<OperatorRow> the asked for ones first, otherwise in the same order
     */
    private static function firstOnes(array $rows, ?string $first): array
    {
        if ($first === null) {
            return $rows;
        }

        $matches = static fn (array $row): bool => $first === 'none'
            ? ! $row['has_credential']
            : in_array($first === 'expired', array_column($row['qualifications'], 'is_expired'), true);

        return [...array_values(array_filter($rows, $matches)), ...array_values(array_filter($rows, static fn (array $row): bool => ! $matches($row)))];
    }

    /**
     * An operator had a job when they did not decline it and were still on it when it was due to start.
     *
     * @return array<int, array{jobs_assigned: int, jobs_completed: int, declines: int}>
     */
    private function jobs(ReportPeriod $period): array
    {
        $rejected = AssignmentResponse::Rejected->value;
        $kept = self::KEPT;

        $rows = $this->assignments($period)
            ->groupBy('personnel.user_id')
            ->selectRaw('personnel.user_id')
            ->selectRaw("COUNT(DISTINCT CASE WHEN {$kept} THEN dispatch_jobs.id END) AS assigned", [$rejected])
            ->selectRaw("COUNT(DISTINCT CASE WHEN {$kept} AND dispatch_jobs.status = ? THEN dispatch_jobs.id END) AS completed", [$rejected, DispatchStatus::Completed->value])
            ->selectRaw('COUNT(CASE WHEN personnel.response_status = ? THEN 1 END) AS declined', [$rejected])
            ->get();

        $jobs = [];
        foreach ($rows as $row) {
            $jobs[(int) $row->user_id] = [
                'jobs_assigned' => (int) $row->assigned,
                'jobs_completed' => (int) $row->completed,
                'declines' => (int) $row->declined,
            ];
        }

        return $jobs;
    }

    /**
     * @param  list<int>  $operatorIds
     * @return array{jobs_assigned: int, jobs_completed: int} jobs at least one of these operators had
     */
    private function jobsWithOperator(ReportPeriod $period, array $operatorIds): array
    {
        $rejected = AssignmentResponse::Rejected->value;
        $kept = self::KEPT;

        $row = $this->assignments($period)
            ->whereIn('personnel.user_id', $operatorIds)
            ->selectRaw("COUNT(DISTINCT CASE WHEN {$kept} THEN dispatch_jobs.id END) AS assigned", [$rejected])
            ->selectRaw("COUNT(DISTINCT CASE WHEN {$kept} AND dispatch_jobs.status = ? THEN dispatch_jobs.id END) AS completed", [$rejected, DispatchStatus::Completed->value])
            ->first();

        return ['jobs_assigned' => (int) ($row->assigned ?? 0), 'jobs_completed' => (int) ($row->completed ?? 0)];
    }

    /** The crew of the jobs due to start in the period. */
    private function assignments(ReportPeriod $period): QueryBuilder
    {
        return DB::table('dispatch_personnel_assignments AS personnel')
            ->join('dispatch_jobs', 'dispatch_jobs.id', '=', 'personnel.dispatch_job_id')
            ->whereNull('dispatch_jobs.deleted_at')
            ->where('dispatch_jobs.scheduled_start', '>=', $period->startUtc())
            ->where('dispatch_jobs.scheduled_start', '<', $period->endUtc());
    }

    /**
     * The certificate or licence as Assign judges it today. A licence is named for someone with no
     * usable certificate, unless the expiry list shows it; a refusal is named unless that list
     * says it already, as it does for an expired paper.
     *
     * @return array{has_credential: bool, licence: Licence|null, credential_issue: string|null}
     */
    private function credential(User $user, CarbonInterface $at, string $listedUpTo): array
    {
        ['credentials' => $credentials, 'blocked' => $blocked] = $this->eligibility->standingCredentials($user, $at);
        ['crane_operator' => $certificate, 'driver' => $licence] = $credentials;
        $namesLicence = $certificate['status'] !== 'valid' && $licence['status'] === 'valid'
            && ($licence['expires_at'] === null || $licence['expires_at'] > $listedUpTo);

        return [
            'has_credential' => ($blocked['status'] ?? null) !== 'missing',
            'licence' => $namesLicence ? ['expires_at' => $licence['expires_at']] : null,
            'credential_issue' => in_array($blocked['status'] ?? null, ['inactive', 'not_yet_valid'], true) ? $blocked['reason'] : null,
        ];
    }

    /** The last expiry day the list of expired and soon expiring qualifications reaches. */
    private static function listedUpTo(): string
    {
        return CarbonImmutable::now(ReportPeriod::TIMEZONE)->addDays(self::EXPIRY_WARNING_DAYS)->toDateString();
    }

    /**
     * Hours of the shifts that started in the period, with the duty still running, counted as the
     * Hours of Service report counts them.
     *
     * @return array<int, array{shifts: int, operating_minutes: int, on_duty_minutes: int, days_at_warning: int, days_at_cap: int}>
     */
    private function duty(ReportPeriod $period): array
    {
        $now = CarbonImmutable::now();
        $duty = [];
        $warningDays = [];
        $capDays = [];

        foreach ($this->shifts($period)->cursor() as $shift) {
            $id = (int) $shift->user_id;
            $running = $shift->running_since !== null
                ? (int) max(0, CarbonImmutable::parse($shift->running_since, 'UTC')->diffInMinutes($now))
                : 0;
            $isOperating = in_array($shift->running_status, [DutyStatus::OPERATING->value, DutyStatus::DRIVING->value], true);
            $operating = (int) $shift->operating_minutes + (int) $shift->driving_minutes + ($isOperating ? $running : 0);
            $standby = (int) $shift->standby_minutes + ($isOperating ? 0 : $running);
            $day = ReportPeriod::dayOf(CarbonImmutable::parse($shift->started_at, 'UTC'));

            if ($operating >= DoleOperatingLimit::WARNING_MINUTES) {
                $warningDays[$id][$day] = true;
            }
            if ($operating >= DoleOperatingLimit::CAP_MINUTES || $shift->status === ShiftStatus::LOCKED_OUT->value) {
                $capDays[$id][$day] = true;
            }

            $duty[$id] = [
                'shifts' => ($duty[$id]['shifts'] ?? 0) + 1,
                'operating_minutes' => ($duty[$id]['operating_minutes'] ?? 0) + $operating,
                'on_duty_minutes' => ($duty[$id]['on_duty_minutes'] ?? 0) + $operating + $standby,
                'days_at_warning' => count($warningDays[$id] ?? []),
                'days_at_cap' => count($capDays[$id] ?? []),
            ];
        }

        return $duty;
    }

    /** One row per shift, with the working duty still running on an open shift. */
    private function shifts(ReportPeriod $period): QueryBuilder
    {
        $running = DB::table('operator_duty_logs')
            ->whereNull('ended_at')
            ->whereIn('duty_status', [DutyStatus::OPERATING->value, DutyStatus::DRIVING->value, DutyStatus::STANDBY->value])
            ->whereNotExists(static fn (QueryBuilder $later) => $later->from('operator_duty_logs AS later')
                ->whereColumn('later.operator_shift_id', 'operator_duty_logs.operator_shift_id')
                ->whereNull('later.ended_at')
                ->whereColumn('later.id', '>', 'operator_duty_logs.id'))
            ->select(['operator_shift_id', 'duty_status', 'started_at']);

        return DB::table('operator_shifts')
            ->leftJoinSub($running, 'running', static fn ($join) => $join
                ->on('running.operator_shift_id', '=', 'operator_shifts.id')
                ->whereIn('operator_shifts.status', array_map(static fn (ShiftStatus $status): string => $status->value, ShiftStatus::openValues())))
            ->where('operator_shifts.started_at', '>=', $period->startUtc())
            ->where('operator_shifts.started_at', '<', $period->endUtc())
            ->orderBy('operator_shifts.id')
            ->select([
                'operator_shifts.user_id', 'operator_shifts.status', 'operator_shifts.started_at',
                'operator_shifts.operating_minutes', 'operator_shifts.driving_minutes', 'operator_shifts.standby_minutes',
                'running.duty_status AS running_status', 'running.started_at AS running_since',
            ]);
    }

    /**
     * Qualifications expired or expiring within 30 days, as of today.
     *
     * @return array<int, list<Qualification>>
     */
    private function qualifications(): array
    {
        $byUser = [];
        PersonnelCredential::query()
            ->where('status', PersonnelCredentialStatus::Active->value)
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', self::listedUpTo().' 23:59:59')
            ->whereHas('user', static fn (Builder $user) => $user->whereHas('roles', static fn (Builder $role) => $role->where('name', RoleName::CraneOperator->value)))
            ->orderBy('expires_at')
            ->orderBy('id')
            ->get(['id', 'user_id', 'credential_type', 'expires_at'])
            ->each(static function (PersonnelCredential $credential) use (&$byUser): void {
                $byUser[(int) $credential->user_id][] = [
                    'name' => $credential->credential_type,
                    'expires_at' => (string) $credential->expires_at?->toDateString(),
                    'is_expired' => $credential->isExpired(),
                ];
            });

        return $byUser;
    }
}
