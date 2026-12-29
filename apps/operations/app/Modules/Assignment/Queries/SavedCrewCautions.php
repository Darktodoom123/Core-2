<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Support\OperatorHosSummaryBuilder;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Models\SosIncident;
use Illuminate\Database\Eloquent\Builder;

/**
 * What to know about the saved crew before sending a job, and on a sent job until
 * that person accepts (FR-ASG-004). A caution never blocks: BR-HOS-002 warns from
 * 9 h and the phone stops the person at 10 h. A crane the certificates do not name
 * stays shown after the person accepts (BR-ASG-009).
 *
 * @phpstan-import-type CraneTypeCaution from CraneTypeCautions
 *
 * @phpstan-type Caution array{user_id: int, name: string, code: string, severity: 'warning'|'danger', message: string, summary: string}
 */
final class SavedCrewCautions
{
    private const string TIMEZONE = 'Asia/Manila';

    /** A shift still open now reaches past midnight: its hours count for a job this soon. */
    private const int OPEN_SHIFT_REACH_HOURS = 8;

    /** A longer job runs over several days, and its work hours per day are not recorded. */
    private const int LONGEST_SINGLE_SHIFT_MINUTES = 24 * 60;

    private const array SENT = [
        DispatchStatus::Dispatched, DispatchStatus::Accepted, DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working,
    ];

    public function __construct(private readonly CraneTypeCautions $craneTypes) {}

    /**
     * The crew is read from the loaded assignments, which hold only what the viewer may see.
     * What stops a person from working comes first.
     *
     * @return list<Caution|CraneTypeCaution>
     */
    public function for(DispatchJob $job, User $viewer): array
    {
        $isSent = in_array($job->status, self::SENT, true);
        if (! $isSent && ! in_array($job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true)) {
            return [];
        }

        return [...$this->peopleToday($job, $viewer, $isSent), ...$this->craneTypes->for($job, $viewer)];
    }

    /** @return list<Caution> */
    private function peopleToday(DispatchJob $job, User $viewer, bool $isSent): array
    {
        $crew = $job->personnelAssignments
            ->whereNull('active_until')
            ->reject(static fn (DispatchPersonnelAssignment $assignment): bool => $isSent && $assignment->response_status === AssignmentResponse::Accepted)
            ->map(static fn (DispatchPersonnelAssignment $assignment): ?User => $assignment->user)
            ->filter()
            ->unique('id')
            ->values();
        if ($crew->isEmpty()) {
            return [];
        }

        $hours = self::hoursApplyTo($job) ? OperatorHosSummaryBuilder::forUsers($crew) : [];
        $inSos = self::peopleWithOpenSos($viewer, array_values($crew->map(static fn (User $person): int => (int) $person->getKey())->all()));
        $cautions = [];

        foreach ($crew as $person) {
            $id = (int) $person->getKey();
            $caution = self::hoursToday($hours[$id] ?? null, $job);
            if ($caution !== null) {
                $cautions[] = ['user_id' => $id, 'name' => $person->name, ...$caution, 'summary' => self::hoursSummary($person->name, $caution['code'], $hours[$id], $job)];
            }
            if (in_array($id, $inSos, true)) {
                $cautions[] = [
                    'user_id' => $id, 'name' => $person->name, 'code' => 'open_sos', 'severity' => 'danger',
                    'message' => 'SOS active', 'summary' => "{$person->name} has an active SOS",
                ];
            }
        }

        usort($cautions, static fn (array $left, array $right): int => ($right['severity'] === 'danger') <=> ($left['severity'] === 'danger'));

        return $cautions;
    }

    /**
     * The picker's words for hours near or at today's limit, or for a job that
     * would take the person past it.
     *
     * @param  array<string, mixed>|null  $hosSummary
     * @return array{code: string, severity: 'warning'|'danger', message: string}|null
     */
    public static function hoursToday(?array $hosSummary, DispatchJob $job): ?array
    {
        if ($hosSummary === null) {
            return null;
        }

        $hoursElapsed = number_format((float) $hosSummary['hours_elapsed'], 1);
        $capHours = (int) $hosSummary['limit_cap_hours'];
        $hoursAfter = self::hoursAfter($hosSummary, $job);

        return match (true) {
            (bool) $hosSummary['dole_limit_reached'] => [
                'code' => 'hos_cap_reached_10h',
                'severity' => 'danger',
                'message' => sprintf('%s of %d h today: the phone will not let them start work.', $hoursElapsed, $capHours),
            ],
            $hoursAfter !== null && $hoursAfter > $capHours => [
                'code' => 'hos_would_pass_10h',
                'severity' => 'danger',
                'message' => sprintf(
                    '%s h so far today; %s would take them to about %s h. The limit is %d h.',
                    $hoursElapsed,
                    sprintf($job->status === DispatchStatus::Working ? 'the %s h left of this job' : 'this %s h job', (string) self::jobHours($job)),
                    number_format($hoursAfter, 1),
                    $capHours,
                ),
            ],
            (bool) $hosSummary['dole_warning'] => [
                'code' => 'hos_warning_9h',
                'severity' => 'warning',
                'message' => sprintf('At %s h of %d h DOLE-OSHC shift limit today (9 h warning).', $hoursElapsed, $capHours),
            ],
            default => null,
        };
    }

    /**
     * Whether today's hours say anything about this job: it starts today in
     * Manila, its start has passed and it is sent now, or it starts so soon after
     * midnight that the shift open now still counts.
     */
    public static function hoursApplyTo(DispatchJob $job): bool
    {
        $start = $job->scheduled_start;

        return $start !== null && $start->lessThanOrEqualTo(
            now(self::TIMEZONE)->endOfDay()->max(now(self::TIMEZONE)->addHours(self::OPEN_SHIFT_REACH_HOURS)),
        );
    }

    /**
     * Who has an SOS that is not resolved; nobody when the viewer may not see it.
     *
     * @param  list<int>|null  $among  null for everyone
     * @return list<int>
     */
    public static function peopleWithOpenSos(?User $viewer, ?array $among = null): array
    {
        if ($viewer === null || ! $viewer->can(PermissionName::SosView->value)) {
            return [];
        }

        return array_values(SosIncident::query()
            ->unresolved()
            ->whereNotNull('reporter_id')
            ->when($among !== null, static fn (Builder $incident): Builder => $incident->whereIn('reporter_id', $among))
            ->distinct()
            ->pluck('reporter_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all());
    }

    /**
     * The planned hours of a job within one shift: all of them, or what is left
     * once the work is under way. Null when they are not known.
     */
    private static function jobHours(DispatchJob $job): ?float
    {
        $start = $job->scheduled_start;
        $end = $job->scheduled_end;
        if ($start === null || $end === null || $start->diffInMinutes($end) > self::LONGEST_SINGLE_SHIFT_MINUTES) {
            return null;
        }

        $from = $job->status === DispatchStatus::Working ? $start->max(now()) : $start;
        $minutes = $from->diffInMinutes($end);

        return $minutes > 0 ? round($minutes / 60, 1) : null;
    }

    /** @param  array<string, mixed>  $hosSummary */
    private static function hoursAfter(array $hosSummary, DispatchJob $job): ?float
    {
        $jobHours = self::jobHours($job);

        return $jobHours === null ? null : round((float) $hosSummary['hours_elapsed'] + $jobHours, 1);
    }

    /** @param  array<string, mixed>  $hosSummary */
    private static function hoursSummary(string $name, string $code, array $hosSummary, DispatchJob $job): string
    {
        $capHours = (int) $hosSummary['limit_cap_hours'];

        return match ($code) {
            'hos_cap_reached_10h' => sprintf('%s is over the %d h limit today', $name, $capHours),
            'hos_would_pass_10h' => sprintf('%s would pass the %d h limit today (about %s h)', $name, $capHours, number_format((float) self::hoursAfter($hosSummary, $job), 1)),
            default => sprintf('%s has %s of %d h today', $name, number_format((float) $hosSummary['hours_elapsed'], 1), $capHours),
        };
    }
}
