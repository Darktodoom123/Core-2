<?php

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Data\CandidatePage;
use App\Modules\Assignment\Data\CraneTypeState;
use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Assignment\Support\CredentialSummary;
use App\Modules\Assignment\Support\OperatorDayState;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\OperatorHosSummaryBuilder;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Support\LikePattern;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * @phpstan-import-type JobNow from OperatorDayState
 * @phpstan-import-type CraneCertificateProp from CraneTypeCheck
 */
final class PersonnelCandidateQuery
{
    public function __construct(
        private readonly DispatchResourceEligibility $eligibility,
        private readonly OperatorCommitments $commitments,
    ) {}

    /** @return CandidatePage<array<string, mixed>> */
    public function page(DispatchJob $job, ListDispatchCandidatesRequest $filters): CandidatePage
    {
        if ($filters->resource() === 'assets') {
            return CandidatePage::error($job, 'Personnel candidates were not requested.');
        }

        if ($filters->eligibleOnly()) {
            return $this->eligiblePage($job, $filters);
        }

        $listedLast = $this->listedLast($job, $filters->user());
        $declinedToday = $this->declinedToday($job, $filters->user());
        $results = $this->query($job, $filters->type(), $filters->search(), $listedLast, array_keys($declinedToday))->paginate(
            perPage: $filters->perPage(),
            columns: ['users.id', 'users.name', 'users.is_active', 'users.suspended_at'],
            pageName: 'personnel_page',
            page: $filters->page(),
        );

        /** @var Collection<int, User> $pageUsers */
        $pageUsers = collect($results->items());
        $data = $this->rows($pageUsers, $job, $filters->type(), $declinedToday);
        usort($data, static fn (array $left, array $right): int => [! $left['eligible'], ...self::pickerOrder($left, $listedLast)] <=> [! $right['eligible'], ...self::pickerOrder($right, $listedLast)]);

        return CandidatePage::fromPaginator($results, $job, $data);
    }

    /** @return CandidatePage<array<string, mixed>> */
    private function eligiblePage(DispatchJob $job, ListDispatchCandidatesRequest $filters): CandidatePage
    {
        $eligible = [];
        $listedLast = $this->listedLast($job, $filters->user());
        $declinedToday = $this->declinedToday($job, $filters->user());
        $this->query($job, $filters->type(), $filters->search())->reorder('users.id')->chunkById(100, function (Collection $users) use ($job, $filters, $declinedToday, &$eligible): void {
            foreach ($this->rows($users, $job, $filters->type(), $declinedToday) as $candidate) {
                if ($candidate['eligible']) {
                    $eligible[] = $candidate;
                }
            }
        }, 'users.id', 'id');

        usort($eligible, static fn (array $left, array $right): int => self::pickerOrder($left, $listedLast) <=> self::pickerOrder($right, $listedLast));

        return CandidatePage::fromEvaluated($eligible, $job, $filters->perPage(), $filters->page());
    }

    /**
     * How many of the people the picker lists could take each role in this
     * window. The dispatch's own crew counts as free for it.
     *
     * @return array<string, array{free: int, total: int}>
     */
    public function availability(DispatchJob $job): array
    {
        $counts = array_fill_keys(ListDispatchCandidatesRequest::personnelTypes(), ['free' => 0, 'total' => 0]);
        $this->query($job)->reorder('users.id')->chunkById(100, function (Collection $users) use ($job, &$counts): void {
            foreach ($users as $user) {
                if ($this->eligibility->personnelAssignmentType($user) === null) {
                    continue;
                }
                foreach (array_keys($counts) as $type) {
                    $counts[$type]['total']++;
                    $counts[$type]['free'] += (int) $this->eligibility->personnel($user, $type, $job, ignoreCurrentJobAssignment: true)['eligible'];
                }
            }
        }, 'users.id', 'id');

        return $counts;
    }

    /**
     * One Operator's row exactly as the picker shows it, also when they cannot
     * be assigned. Null when the person is not an Operator.
     *
     * @return array<string, mixed>|null
     */
    public function person(DispatchJob $job, int $userId, ?string $type = null, ?User $viewer = null): ?array
    {
        $users = User::query()
            ->select(['users.id', 'users.name', 'users.is_active', 'users.suspended_at'])
            ->role(RoleName::CraneOperator->value)
            ->with($this->evidenceRelations($job, $type))
            ->whereKey($userId)
            ->get()
            ->toBase();

        return $this->rows($users, $job, $type, $this->declinedToday($job, $viewer))[0] ?? null;
    }

    /**
     * @param  Collection<int, User>  $users
     * @param  array<int, string>  $declinedToday
     * @return list<array<string, mixed>>
     */
    private function rows(Collection $users, DispatchJob $job, ?string $type, array $declinedToday): array
    {
        $userIds = array_values($users->map(static fn (User $user): int => (int) $user->getKey())->all());
        $jobsNow = $this->commitments->now($userIds);
        $booked = $this->commitments->besides($job, $userIds);
        $hosByUser = OperatorHosSummaryBuilder::forUsers($users);
        $declines = $this->declinesOf($users, $job);
        $craneTypes = CraneTypeState::typesOf($job);
        $rows = [];
        foreach ($users as $user) {
            $row = $this->assess($user, $job, $type, $hosByUser[(int) $user->getKey()] ?? null, $jobsNow[(int) $user->getKey()] ?? null, $craneTypes);
            if ($row !== null) {
                if (isset($declinedToday[$row['id']])) {
                    $row['warnings'][] = ['code' => 'declined_today', 'severity' => 'warning', 'message' => $declinedToday[$row['id']]];
                }
                $rows[] = [
                    ...$row,
                    'declined_this_job' => $declines[(int) $user->getKey()] ?? null,
                    'jobs_that_day' => $booked[(int) $user->getKey()]['jobs'] ?? [],
                    'jobs_that_day_total' => $booked[(int) $user->getKey()]['total'] ?? 0,
                ];
            }
        }

        return $rows;
    }

    /**
     * Who comes after everyone else: people this job would take past today's
     * limit or who have an open SOS (1), then those already over the limit (2).
     *
     * @return array<int, 1|2> by user id
     */
    private function listedLast(DispatchJob $job, ?User $viewer): array
    {
        $ranks = array_fill_keys(SavedCrewCautions::peopleWithOpenSos($viewer), 1);
        if (! SavedCrewCautions::hoursApplyTo($job)) {
            return $ranks;
        }

        $onShift = User::query()->whereIn('id', OperatorShift::query()->active()->select('user_id'))->get(['id'])->toBase();
        foreach (OperatorHosSummaryBuilder::forUsers($onShift) as $userId => $summary) {
            $rank = match (SavedCrewCautions::hoursToday($summary, $job)['code'] ?? null) {
                'hos_cap_reached_10h' => 2,
                'hos_would_pass_10h' => 1,
                default => null,
            };
            if ($rank !== null) {
                $ranks[$userId] = $rank;
            }
        }

        return $ranks;
    }

    /**
     * Each person's latest decline of this dispatch. It informs; it blocks nobody.
     *
     * @param  Collection<int, User>  $users
     * @return array<int, array{reason: string|null, responded_at: string|null}>
     */
    private function declinesOf(Collection $users, DispatchJob $job): array
    {
        return DispatchPersonnelAssignment::query()
            ->where('dispatch_job_id', $job->id)
            ->where('response_status', AssignmentResponse::Rejected->value)
            ->whereIn('user_id', $users->map(static fn (User $user): int => (int) $user->getKey())->all())
            ->orderBy('responded_at')
            ->orderBy('id')
            ->get(['id', 'user_id', 'response_reason', 'responded_at'])
            ->mapWithKeys(static fn (DispatchPersonnelAssignment $decline): array => [(int) $decline->user_id => [
                'reason' => $decline->response_reason,
                'responded_at' => $decline->responded_at?->toIso8601String(),
            ]])
            ->all();
    }

    /**
     * Who turned down another job today, when this one runs today. Told only to
     * someone who sees everyone's assignments, and only about jobs they see.
     *
     * @return array<int, string> the caution by user id
     */
    private function declinedToday(DispatchJob $job, ?User $viewer): array
    {
        $today = CarbonImmutable::now('Asia/Manila')->startOfDay();
        if ($viewer === null || ! $viewer->can(PermissionName::AssignmentsViewAll->value)
            || $job->scheduled_start === null || $job->scheduled_end === null
            || $job->scheduled_start >= $today->addDay() || $job->scheduled_end <= $today) {
            return [];
        }

        $declines = DispatchPersonnelAssignment::query()
            ->join('dispatch_jobs as declined_job', 'declined_job.id', '=', 'dispatch_personnel_assignments.dispatch_job_id')
            ->where('dispatch_personnel_assignments.response_status', AssignmentResponse::Rejected->value)
            ->where('dispatch_personnel_assignments.responded_at', '>=', $today->utc())
            ->where('dispatch_personnel_assignments.dispatch_job_id', '<>', $job->id)
            ->whereIn('dispatch_personnel_assignments.dispatch_job_id', DispatchJob::query()->visibleTo($viewer)->select('dispatch_jobs.id'))
            ->orderBy('dispatch_personnel_assignments.responded_at')
            ->orderBy('dispatch_personnel_assignments.id')
            ->get(['dispatch_personnel_assignments.user_id', 'dispatch_personnel_assignments.response_reason', 'declined_job.reference']);

        $cautions = [];
        foreach ($declines as $decline) {
            // The latest one wins.
            $cautions[(int) $decline->user_id] = sprintf(
                'Declined %s today: %s',
                $decline->getAttribute('reference'),
                trim((string) $decline->response_reason) ?: 'no reason given',
            );
        }

        return $cautions;
    }

    /**
     * People who already declined this dispatch, or another one today, come
     * after those without a danger, and people in danger last.
     *
     * @param  array<string, mixed>  $row
     * @param  array<int, 1|2>  $listedLast
     * @return array{int, bool, string, int}
     */
    private static function pickerOrder(array $row, array $listedLast): array
    {
        $declined = $row['declined_this_job'] !== null
            || in_array('declined_today', array_column($row['warnings'], 'code'), true);

        return [$listedLast[$row['id']] ?? 0, $declined, $row['name'], $row['id']];
    }

    /**
     * @param  array<string, mixed>|null  $hosSummary
     * @param  JobNow|null  $jobNow
     * @param  list<string>  $craneTypes  of the saved job
     * @return array<string, mixed>|null
     */
    private function assess(User $user, DispatchJob $job, ?string $type, ?array $hosSummary, ?array $jobNow, array $craneTypes): ?array
    {
        if ($type === null && $this->prefersDriver($job)) {
            $baseType = $this->eligibility->personnelAssignmentType($user);
            if ($baseType === null) {
                return null;
            }

            $assignmentType = 'driver';
            $evaluation = $this->eligibility->personnel($user, $assignmentType, $job);
        } else {
            $assignmentType = $type === 'driver'
                ? 'driver'
                : $this->eligibility->personnelAssignmentType($user);
            if ($assignmentType === null) {
                return null;
            }

            $evaluation = $this->eligibility->personnel($user, $assignmentType, $job);
            if ($type === null
                && $assignmentType === 'crane_operator'
                && $evaluation['credential']['status'] !== 'valid') {
                $driverEvaluation = $this->eligibility->personnel($user, 'driver', $job);
                if ($driverEvaluation['credential']['status'] === 'valid') {
                    $assignmentType = 'driver';
                    $evaluation = $driverEvaluation;
                }
            }
        }

        $hoursApply = SavedCrewCautions::hoursApplyTo($job);
        $craneCertificate = CraneTypeCheck::operatesCrane($assignmentType)
            ? CraneTypeCheck::prop($user->personnelCredentials, $job->scheduled_start ?? now(), $craneTypes)
            : null;

        return [
            'id' => (int) $user->getKey(),
            'name' => $user->name,
            'assignment_type' => $assignmentType,
            'assignment_label' => $this->eligibility->personnelAssignmentLabel($assignmentType),
            ...$evaluation,
            'availability' => OperatorDayState::availability($evaluation['availability'], $jobNow),
            'on_job_now' => $jobNow,
            'hos_summary' => $hosSummary,
            'hos_applies_to_job' => $hoursApply,
            'crane_certificate' => $craneCertificate,
            'warnings' => [
                ...$this->warnings($hoursApply ? $hosSummary : null, $evaluation['credential'], $job),
                ...CraneTypeCheck::warnings($craneCertificate, $craneTypes),
            ],
        ];
    }

    private function prefersDriver(DispatchJob $job): bool
    {
        $personnel = $job->resource_requirements['personnel'] ?? null;
        if (! is_array($personnel)) {
            return false;
        }

        $drivers = (int) ($personnel['driver'] ?? 0);
        $operators = (int) ($personnel['crane_operator'] ?? 0);

        return $drivers > 0 && $operators === 0;
    }

    /**
     * @param  array<string, mixed>|null  $hosSummary
     * @param  array{name: string|null, kind_label: string, status: string, expires_at: string|null, expires_soon: bool}  $credential
     * @return list<array{code: string, severity: 'warning'|'danger', message: string}>
     */
    private function warnings(?array $hosSummary, array $credential, DispatchJob $job): array
    {
        $hours = SavedCrewCautions::hoursToday($hosSummary, $job);
        $warnings = $hours === null ? [] : [$hours];

        if (CredentialSummary::expiredSinceStart($credential)) {
            $warnings[] = [
                'code' => 'credential_expired_since_start',
                'severity' => 'warning',
                'message' => sprintf('%s expired %s.', $credential['name'] ?? $credential['kind_label'], CredentialSummary::date((string) $credential['expires_at'])),
            ];
        }

        if ($credential['expires_soon'] && $credential['expires_at'] !== null) {
            $warnings[] = [
                'code' => 'credential_expiring_soon',
                'severity' => 'warning',
                'message' => sprintf(
                    '%s expires %s (within 30 days).',
                    $credential['name'] ?? $credential['kind_label'],
                    CredentialSummary::date($credential['expires_at']),
                ),
            ];
        }

        return $warnings;
    }

    /**
     * @param  array<int, 1|2>  $listedLast
     * @param  list<int>  $declinedToday
     * @return Builder<User>
     */
    private function query(DispatchJob $job, ?string $type = null, ?string $search = null, array $listedLast = [], array $declinedToday = []): Builder
    {
        $roles = ListDispatchCandidatesRequest::personnelTypes();

        return User::query()
            ->select(['users.id', 'users.name', 'users.is_active', 'users.suspended_at'])
            ->where('users.is_active', true)
            ->whereNull('users.suspended_at')
            ->whereHas('roles', function (Builder $query) use ($roles, $type): void {
                $query->whereIn('name', $roles)
                    ->when($type !== null, fn (Builder $role): Builder => $role->where(
                        'name',
                        $type === 'driver' ? RoleName::CraneOperator->value : $type,
                    ));
            })
            ->with($this->evidenceRelations($job, $type))
            ->when($search !== null, fn (Builder $query): Builder => $query->whereRaw("LOWER(users.name) LIKE ? ESCAPE '!'", [LikePattern::contains((string) $search)]))
            ->when($listedLast !== [], fn (Builder $query): Builder => $query->orderByRaw(
                'CASE users.id '.implode(' ', array_map(static fn (int $rank): string => "WHEN ? THEN {$rank}", $listedLast)).' ELSE 0 END',
                array_keys($listedLast),
            ))
            ->orderByRaw(
                'CASE WHEN EXISTS (SELECT 1 FROM dispatch_personnel_assignments AS declined WHERE declined.dispatch_job_id = ? AND declined.user_id = users.id AND declined.response_status = ?)'
                .($declinedToday === [] ? '' : ' OR users.id IN ('.implode(', ', array_fill(0, count($declinedToday), '?')).')')
                .' THEN 1 ELSE 0 END',
                [(int) $job->id, AssignmentResponse::Rejected->value, ...$declinedToday],
            )
            ->orderBy('users.name')
            ->orderBy('users.id');
    }

    /**
     * Everything the eligibility checks read, limited to what this dispatch can clash with.
     *
     * @return array<int|string, mixed>
     */
    private function evidenceRelations(DispatchJob $job, ?string $type): array
    {
        $scheduledStart = $job->scheduled_start?->toImmutable();
        $scheduledEnd = $job->scheduled_end?->toImmutable();

        return [
            'roles:id,name',
            'personnelProfile:user_id,availability_status',
            'personnelCredentials' => function ($query) use ($type): void {
                $query->select(['id', 'user_id', 'kind', 'credential_type', 'issued_at', 'expires_at', 'status'])
                    ->when($type === 'driver', fn (Builder $credential): Builder => $credential->where('kind', 'driver_license'))
                    ->when($type === 'crane_operator', fn (Builder $credential): Builder => $credential->where('kind', 'operator_certification'));
            },
            'dispatchAssignments' => function ($query) use ($scheduledStart, $scheduledEnd): void {
                $query->where(function (Builder $assignment): void {
                    $assignment->whereNull('active_until')->orWhere('active_until', '>', now());
                })
                    ->when(
                        $scheduledStart !== null && $scheduledEnd !== null,
                        fn (Builder $assignment): Builder => $assignment->whereHas('job', function (Builder $dispatch) use ($scheduledStart, $scheduledEnd): void {
                            $dispatch->whereNotIn('status', [
                                DispatchStatus::Completed->value,
                                DispatchStatus::Cancelled->value,
                            ])->where(function (Builder $window) use ($scheduledStart, $scheduledEnd): void {
                                $window->whereNull('scheduled_start')
                                    ->orWhereNull('scheduled_end')
                                    ->orWhere(function (Builder $complete) use ($scheduledStart, $scheduledEnd): void {
                                        $complete->where('scheduled_start', '<', $scheduledEnd)
                                            ->where('scheduled_end', '>', $scheduledStart);
                                    });
                            });
                        }),
                        fn (Builder $assignment): Builder => $assignment->whereHas('job', fn (Builder $dispatch): Builder => $dispatch->whereNotIn('status', [
                            DispatchStatus::Completed->value,
                            DispatchStatus::Cancelled->value,
                        ])),
                    )
                    ->with('job:id,reference,status,scheduled_start,scheduled_end');
            },
            'rentalOperatorAssignments' => fn ($query) => $query
                ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', $scheduledStart ?? now()))
                ->with('reservation:id,reference,status,dispatch_job_id'),
        ];
    }
}
