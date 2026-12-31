<?php

namespace App\Modules\Assignment\Actions;

use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchAssignmentNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class AssignDispatchResources
{
    public function __construct(
        private RecordAuditEvent $audit,
        private DispatchResourceEligibility $eligibility,
        private OperationalAssetAvailability $availability,
        private CraneTypeConfirmations $craneTypes,
    ) {}

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     * @param  list<array{user_id: int, crane_type: string}>  $craneTypeConfirmations
     */
    public function handle(
        User $actor,
        DispatchJob $job,
        array $personnel,
        array $assets,
        ?int $version = null,
        array $craneTypeConfirmations = [],
    ): DispatchJob {
        Gate::forUser($actor)->authorize('assignResources', $job);
        if (ProjectShift::query()->where('dispatch_job_id', $job->id)->exists()) {
            throw ValidationException::withMessages(['resources' => 'Use Fill coverage in the project plan to change this shift.']);
        }

        return DB::transaction(function () use ($actor, $job, $personnel, $assets, $version, $craneTypeConfirmations): DispatchJob {
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);
            Gate::forUser($actor)->authorize('assignResources', $job);

            if ($version !== null) {
                $this->assertVersion($job, $version);
            }

            $this->assertJobAcceptsAssignments($job, $personnel, $assets);

            $personnelIds = array_column($personnel, 'user_id');
            $assetIds = array_column($assets, 'operational_asset_id');
            $this->assertNoDuplicateResources($personnelIds, $assetIds);

            $users = $this->lockPersonnel($personnelIds);
            $lockedAssets = $this->availability->lockAssetsForUpdate($assetIds);
            Gate::forUser($actor)->authorize('assignResources', $job);
            $this->assertResourcesExist($users, $personnelIds, $lockedAssets, $assetIds);
            $this->loadEligibilityRelations($users, $lockedAssets, $job);

            $personnelConflicts = $this->personnelConflicts($users, $personnel, $job);
            $assetConflicts = $this->assetConflicts($lockedAssets, $assets, $job);
            if ($personnelConflicts !== [] || $assetConflicts !== []) {
                throw ValidationException::withMessages([
                    'personnel' => $personnelConflicts,
                    'assets' => $assetConflicts,
                ]);
            }

            $confirmed = $this->craneTypes->assertSave($job, $this->craneTypes->afterSave($job, $personnel, $assets), $craneTypeConfirmations);

            $this->createAssignments($actor, $job, $personnel, $assets);
            $this->audit->handle($actor, $job, 'dispatch.resources_assigned', null, ['personnel' => $personnel, 'assets' => $assets]);
            $job->update(['version' => $job->version + 1]);
            $this->craneTypes->recordConfirmed($actor, $job, $confirmed, 'assign');

            DB::afterCommit(function () use ($job, $personnel): void {
                foreach ($personnel as $assignment) {
                    $user = User::query()->find($assignment['user_id']);
                    if ($user && $user->is_active) {
                        SendQueuedNotificationJob::dispatch(
                            $user,
                            new DispatchAssignmentNotification($job, $assignment['assignment_type'])
                        );
                    }
                }
            });

            return $job->load(['personnelAssignments.user', 'assetAssignments.asset']);
        });
    }

    private function assertVersion(DispatchJob $job, int $version): void
    {
        if ($job->version !== $version) {
            throw ValidationException::withMessages([
                'version' => 'Someone else changed this dispatch. Refresh to see the latest.',
            ]);
        }
    }

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     */
    private function assertJobAcceptsAssignments(DispatchJob $job, array $personnel, array $assets): void
    {
        if ($personnel === [] && $assets === []) {
            throw ValidationException::withMessages([
                'resources' => 'Select at least one eligible person or asset.',
            ]);
        }

        if ($job->scheduled_start === null || $job->scheduled_end === null) {
            throw ValidationException::withMessages([
                'resources' => 'Schedule the dispatch before assigning resources.',
            ]);
        }

        if (! $job->status->acceptsNewAssignments()) {
            throw ValidationException::withMessages([
                'resources' => 'Resources can only be assigned before dispatch activation.',
            ]);
        }
    }

    /**
     * @param  list<int>  $personnelIds
     * @param  list<int>  $assetIds
     */
    private function assertNoDuplicateResources(array $personnelIds, array $assetIds): void
    {
        if (count($personnelIds) !== count(array_unique($personnelIds))) {
            throw ValidationException::withMessages(['personnel' => 'Each person may only be selected once.']);
        }

        if (count($assetIds) !== count(array_unique($assetIds))) {
            throw ValidationException::withMessages(['assets' => 'Each asset may only be selected once.']);
        }
    }

    /**
     * @param  list<int>  $personnelIds
     * @return Collection<int, User>
     */
    private function lockPersonnel(array $personnelIds): Collection
    {
        return User::query()
            ->whereIn('id', $personnelIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('id');
    }

    /**
     * @param  Collection<int, User>  $users
     * @param  list<int>  $personnelIds
     * @param  Collection<int, OperationalAsset>  $assets
     * @param  list<int>  $assetIds
     */
    private function assertResourcesExist(Collection $users, array $personnelIds, Collection $assets, array $assetIds): void
    {
        if ($users->count() !== count($personnelIds)) {
            throw ValidationException::withMessages(['personnel' => 'One or more selected personnel records no longer exist.']);
        }

        if ($assets->count() !== count($assetIds)) {
            throw ValidationException::withMessages(['assets' => 'One or more selected asset records no longer exist.']);
        }
    }

    /**
     * @param  Collection<int, User>  $users
     * @param  Collection<int, OperationalAsset>  $assets
     */
    private function loadEligibilityRelations(Collection $users, Collection $assets, DispatchJob $job): void
    {
        $users->load([
            'roles:id,name',
            'personnelProfile',
            'personnelCredentials',
            'dispatchAssignments' => fn ($query) => $query
                ->whereNull('active_until')
                ->with('job'),
            'rentalOperatorAssignments' => fn ($query) => $query
                ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', $job->scheduled_start ?? now()))
                ->with('reservation:id,reference,status,dispatch_job_id'),
        ]);
    }

    /**
     * @param  Collection<int, User>  $users
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @return list<string>
     */
    private function personnelConflicts(Collection $users, array $personnel, DispatchJob $job): array
    {
        $conflicts = [];

        foreach ($personnel as $assignment) {
            $user = $users->get($assignment['user_id']);
            if (! $user instanceof User) {
                throw ValidationException::withMessages(['personnel' => 'Selected personnel no longer exist.']);
            }

            $assessment = $this->eligibility->personnel($user, $assignment['assignment_type'], $job);
            if (! $assessment['eligible']) {
                $label = $this->eligibility->personnelAssignmentLabel($assignment['assignment_type']);
                $conflicts[] = "{$user->name} cannot be assigned as {$label}: ".implode(' ', $assessment['reasons']);
            }
        }

        return $conflicts;
    }

    /**
     * @param  Collection<int, OperationalAsset>  $assets
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assignments
     * @return list<string>
     */
    private function assetConflicts(Collection $assets, array $assignments, DispatchJob $job): array
    {
        $conflicts = [];

        foreach ($assignments as $assignment) {
            $asset = $assets->get($assignment['operational_asset_id']);
            if (! $asset instanceof OperationalAsset) {
                throw ValidationException::withMessages(['assets' => 'Selected assets no longer exist.']);
            }

            $assessment = $this->eligibility->asset($asset, $assignment['assignment_type'], $job);
            if (! $assessment['eligible']) {
                $label = $this->eligibility->assetAssignmentLabel($assignment['assignment_type']);
                $conflicts[] = "{$asset->code} cannot be assigned as {$label}: ".implode(' ', $assessment['reasons']);
            }
        }

        return $conflicts;
    }

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     */
    private function createAssignments(User $actor, DispatchJob $job, array $personnel, array $assets): void
    {
        foreach ($personnel as $assignment) {
            $job->personnelAssignments()->create([
                ...$assignment,
                'assigned_by' => $actor->id,
                'active_from' => $job->scheduled_start,
            ]);
        }

        foreach ($assets as $assignment) {
            $job->assetAssignments()->create([
                ...$assignment,
                'assigned_by' => $actor->id,
                'active_from' => $job->scheduled_start,
            ]);
        }
    }
}
