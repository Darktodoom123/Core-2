<?php

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Data\CandidatePage;
use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Support\OperatorHosSummaryBuilder;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

final class PersonnelCandidateQuery
{
    public function __construct(private readonly DispatchResourceEligibility $eligibility) {}

    /** @return CandidatePage<array<string, mixed>> */
    public function page(DispatchJob $job, ListDispatchCandidatesRequest $filters): CandidatePage
    {
        if ($filters->resource() === 'assets') {
            return CandidatePage::error($job, 'Personnel candidates were not requested.');
        }

        if ($filters->eligibleOnly()) {
            return $this->eligiblePage($job, $filters);
        }

        $results = $this->query($job, $filters)->paginate(
            perPage: $filters->perPage(),
            columns: ['users.id', 'users.name', 'users.is_active', 'users.suspended_at'],
            pageName: 'personnel_page',
            page: $filters->page(),
        );

        /** @var Collection<int, User> $pageUsers */
        $pageUsers = collect($results->items());
        $hosByUser = OperatorHosSummaryBuilder::forUsers($pageUsers);

        $data = $pageUsers
            ->map(fn (User $user): ?array => $this->assess($user, $job, $filters, $hosByUser[(int) $user->getKey()] ?? null))
            ->filter()
            ->sortBy([
                ['eligible', 'desc'],
                ['name', 'asc'],
                ['id', 'asc'],
            ])
            ->values()
            ->all();

        $data = array_values($data);

        return CandidatePage::fromPaginator($results, $job, $data);
    }

    /** @return CandidatePage<array<string, mixed>> */
    private function eligiblePage(DispatchJob $job, ListDispatchCandidatesRequest $filters): CandidatePage
    {
        $eligible = [];
        $this->query($job, $filters)->reorder('users.id')->chunkById(100, function (Collection $users) use ($job, $filters, &$eligible): void {
            /** @var Collection<int, User> $users */
            $hosByUser = OperatorHosSummaryBuilder::forUsers($users);
            foreach ($users as $user) {
                $candidate = $this->assess($user, $job, $filters, $hosByUser[(int) $user->getKey()] ?? null);
                if ($candidate !== null && $candidate['eligible']) {
                    $eligible[] = $candidate;
                }
            }
        }, 'users.id', 'id');

        usort($eligible, static fn (array $left, array $right): int => [$left['name'], $left['id']] <=> [$right['name'], $right['id']]);

        return CandidatePage::fromEvaluated($eligible, $job, $filters->perPage(), $filters->page());
    }

    /**
     * @param  array<string, mixed>|null  $hosSummary
     * @return array<string, mixed>|null
     */
    private function assess(User $user, DispatchJob $job, ListDispatchCandidatesRequest $filters, ?array $hosSummary = null): ?array
    {
        if ($filters->type() === null && $this->prefersDriver($job)) {
            $baseType = $this->eligibility->personnelAssignmentType($user);
            if ($baseType === null) {
                return null;
            }

            $assignmentType = 'driver';
            $evaluation = $this->eligibility->personnel($user, $assignmentType, $job);
        } else {
            $assignmentType = $filters->type() === 'driver'
                ? 'driver'
                : $this->eligibility->personnelAssignmentType($user);
            if ($assignmentType === null) {
                return null;
            }

            $evaluation = $this->eligibility->personnel($user, $assignmentType, $job);
            if ($filters->type() === null
                && $assignmentType === 'crane_operator'
                && $evaluation['credential']['status'] !== 'valid') {
                $driverEvaluation = $this->eligibility->personnel($user, 'driver', $job);
                if ($driverEvaluation['credential']['status'] === 'valid') {
                    $assignmentType = 'driver';
                    $evaluation = $driverEvaluation;
                }
            }
        }

        $warnings = $this->warnings($hosSummary, $evaluation['credential']);

        return [
            'id' => (int) $user->getKey(),
            'name' => $user->name,
            'assignment_type' => $assignmentType,
            'assignment_label' => $this->eligibility->personnelAssignmentLabel($assignmentType),
            ...$evaluation,
            'hos_summary' => $hosSummary,
            'warnings' => $warnings,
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
     * @param  array{kind: string|null, label: string, status: string, expires_at: string|null, expires_soon: bool}  $credential
     * @return list<array{code: string, severity: 'warning'|'danger', message: string}>
     */
    private function warnings(?array $hosSummary, array $credential): array
    {
        $warnings = [];

        if ($hosSummary !== null) {
            $hoursElapsed = number_format((float) $hosSummary['hours_elapsed'], 1);
            $capHours = (int) $hosSummary['limit_cap_hours'];
            if ((bool) $hosSummary['dole_limit_reached']) {
                $warnings[] = [
                    'code' => 'hos_cap_reached_10h',
                    'severity' => 'danger',
                    'message' => sprintf('At %s h of %d h DOLE-OSHC shift cap today.', $hoursElapsed, $capHours),
                ];
            } elseif ((bool) $hosSummary['dole_warning']) {
                $warnings[] = [
                    'code' => 'hos_warning_9h',
                    'severity' => 'warning',
                    'message' => sprintf('At %s h of %d h DOLE-OSHC shift limit today (9 h warning).', $hoursElapsed, $capHours),
                ];
            }
        }

        if ($credential['status'] === 'valid' && $credential['expires_soon']) {
            $warnings[] = [
                'code' => 'credential_expiring_soon',
                'severity' => 'warning',
                'message' => sprintf(
                    '%s expires %s (within 30 days).',
                    $credential['label'],
                    $credential['expires_at'] ?? 'soon',
                ),
            ];
        }

        return $warnings;
    }

    /** @return Builder<User> */
    private function query(DispatchJob $job, ListDispatchCandidatesRequest $filters): Builder
    {
        $roles = ListDispatchCandidatesRequest::personnelTypes();
        $scheduledStart = $job->scheduled_start?->toImmutable();
        $scheduledEnd = $job->scheduled_end?->toImmutable();

        return User::query()
            ->select(['users.id', 'users.name', 'users.is_active', 'users.suspended_at'])
            ->where('users.is_active', true)
            ->whereNull('users.suspended_at')
            ->whereHas('roles', function (Builder $query) use ($roles, $filters): void {
                $query->whereIn('name', $roles)
                    ->when($filters->type() !== null, fn (Builder $role): Builder => $role->where(
                        'name',
                        $filters->type() === 'driver' ? RoleName::CraneOperator->value : $filters->type(),
                    ));
            })
            ->with([
                'roles:id,name',
                'personnelProfile:user_id,availability_status',
                'personnelCredentials' => function ($query) use ($filters): void {
                    $query->select(['id', 'user_id', 'kind', 'issued_at', 'expires_at', 'status'])
                        ->when($filters->type() === 'driver', fn (Builder $credential): Builder => $credential->where('kind', 'driver_license'))
                        ->when($filters->type() === 'crane_operator', fn (Builder $credential): Builder => $credential->where('kind', 'operator_certification'));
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
            ])
            ->when($filters->search() !== null, function (Builder $query) use ($filters): void {
                $search = $filters->search();
                $query->where(function (Builder $searchQuery) use ($search): void {
                    $searchQuery->where('users.name', 'like', "%{$search}%")
                        ->orWhereHas('roles', fn (Builder $role): Builder => $role->where('name', 'like', "%{$search}%"));
                });
            })
            ->orderBy('users.name')
            ->orderBy('users.id');
    }
}
