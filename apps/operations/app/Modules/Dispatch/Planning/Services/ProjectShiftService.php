<?php

namespace App\Modules\Dispatch\Planning\Services;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Actions\CreateManualDispatchHandoff;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanRequirementSlot;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Services\DispatchAggregateLock;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Data\AssetUsageSource;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ProjectShiftService
{
    public function __construct(
        private readonly ProjectPlanService $plans,
        private readonly CreateManualDispatchHandoff $createDispatch,
        private readonly DispatchResourceEligibility $eligibility,
        private readonly OperationalAssetAvailability $availability,
        private readonly RecordAuditEvent $audit,
        private readonly CraneTypeConfirmations $craneTypes,
        private readonly ?UnitLinkReleaser $unitLinks = null,
    ) {}

    /** @param array<string, mixed> $data */
    public function generate(User $actor, ProjectPlan $plan, int $phaseId, array $data): void
    {
        $this->plans->change($actor, $plan, (int) $data['version'], 'project_plan.shifts_generated', function (ProjectPlan $locked) use ($actor, $phaseId, $data) {
            $shiftCount = ProjectShift::query()->whereHas('phase', fn ($query) => $query->where('project_plan_id', $locked->id))->count();
            if ($shiftCount + (int) $data['days'] > 1000) {
                throw ValidationException::withMessages(['days' => 'A project plan may contain at most 1,000 shifts.']);
            }
            $phase = $this->plans->phase($locked, $phaseId);
            $start = CarbonImmutable::parse($data['starts_at']);
            $end = CarbonImmutable::parse($data['ends_at']);
            if ($start->diffInHours($end) > 24) {
                throw ValidationException::withMessages(['ends_at' => 'A shift may span at most 24 hours.']);
            }
            for ($day = 0; $day < (int) $data['days']; $day++) {
                $from = $start->addDays($day);
                $to = $end->addDays($day);
                if ($from->lt($phase->starts_at) || $to->gt($phase->ends_at)) {
                    throw ValidationException::withMessages(['starts_at' => 'Every generated shift must fit inside the phase.']);
                }
                if ($phase->shifts()->whereHas('job', fn ($q) => $q->where('scheduled_start', $from)->where('scheduled_end', $to))->exists()) {
                    throw ValidationException::withMessages(['starts_at' => 'A shift already exists for this time window.']);
                }
                $job = $this->createDispatch->handle($actor, [
                    'client' => $locked->client, 'title' => $locked->name.' · '.$phase->name,
                    'site' => $locked->site, 'scheduled_start' => $from, 'scheduled_end' => $to,
                    'priority' => 'routine', 'requirements' => ['Project reference: '.$locked->source_reference],
                ]);
                $phase->shifts()->create(['dispatch_job_id' => $job->id]);
            }
        }, false);
    }

    /** @param list<array{user_id:int,assignment_type:string}> $roster */
    public function validateRoster(ProjectShift $shift, array $roster): void
    {
        $job = $shift->job;
        $existingUserIds = $job->personnelAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('user_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all();
        $lockUserIds = array_values(array_unique([...$existingUserIds, ...array_map(static fn (array $entry): int => (int) $entry['user_id'], $roster)]));
        sort($lockUserIds);
        $users = $lockUserIds === []
            ? collect()
            : User::query()->whereIn('id', $lockUserIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $counts = [];
        foreach ($roster as $entry) {
            $user = $users->get($entry['user_id']);
            if ($user === null) {
                throw ValidationException::withMessages(['personnel' => 'A selected worker no longer exists.']);
            }
            $assessment = $this->eligibility->personnel($user, $entry['assignment_type'], $job, true);
            if (! $assessment['eligible']) {
                throw ValidationException::withMessages(['personnel' => $user->name.': '.implode(' ', $assessment['reasons'])]);
            }
            $counts[$entry['assignment_type']] = ($counts[$entry['assignment_type']] ?? 0) + 1;
        }
        foreach ($counts as $role => $count) {
            if ($count > ($shift->phase->coverage[$role] ?? 0)) {
                throw ValidationException::withMessages(['personnel' => 'Crew exceeds the baseline role coverage. Update the baseline first.']);
            }
        }
        if (! in_array($job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true)) {
            foreach ($shift->phase->coverage as $role => $required) {
                if (($counts[$role] ?? 0) < $required) {
                    throw ValidationException::withMessages(['personnel' => 'An active shift must keep its complete crew coverage.']);
                }
            }
        }
    }

    /** @param array<string, mixed> $data */
    public function roster(User $actor, ProjectPlan $plan, int $shiftId, array $data): void
    {
        DB::transaction(function () use ($actor, $plan, $shiftId, $data): void {
            $this->lockShiftAggregate($plan, $shiftId);
            $this->changeRoster($actor, $plan, $shiftId, $data);
        });
    }

    /** @param array<string, mixed> $data */
    private function changeRoster(User $actor, ProjectPlan $plan, int $shiftId, array $data): void
    {
        $this->plans->change($actor, $plan, (int) $data['version'], 'project_plan.coverage_changed', function (ProjectPlan $locked) use ($actor, $shiftId, $data) {
            $shift = $this->lockedShift($locked, $shiftId, (int) $data['shift_version']);
            if (! $locked->statusEnum()->isApproved()) {
                throw ValidationException::withMessages(['plan' => 'Confirm the baseline before naming shift crews.']);
            }
            // Inside 24 hours, or once the shift is active, a crew change used to
            // wait for a second approver. It now applies at once, needs the same
            // permission that approval needed, and its reason is audited.
            $isLocked = $shift->job->scheduled_start->lte(now()->addDay())
                || ! in_array($shift->job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true);
            abort_if($isLocked && ! PlanningAccess::confirm($actor), 403);
            $roster = $this->rosterData($data);
            $this->validateRoster($shift, $roster);
            $this->applyRoster($actor, $shift, $roster, $isLocked ? $actor->id : (int) $locked->approved_by, (string) $data['reason'], $data['crane_type_confirmations'] ?? []);
            if ($isLocked) {
                $this->audit->handle($actor, $shift, 'project_shift.locked_change_applied', null, ['personnel' => $roster], (string) $data['reason']);
            }
        }, false);
    }

    /**
     * Swap an assigned operational asset on an active project shift without resetting the baseline.
     *
     * @param  array<string, mixed>  $data
     */
    public function swapAsset(User $actor, ProjectPlan $plan, int $shiftId, array $data): void
    {
        abort_unless(PlanningAccess::confirm($actor), 403);

        DB::transaction(function () use ($actor, $plan, $shiftId, $data): void {
            $this->lockShiftAggregate($plan, $shiftId);
            // Global lock order: DispatchHandoff -> DispatchExecutionAttempt -> ProjectPlan -> ProjectShift -> DispatchJob -> Dispatch*Assignments -> OperationalAsset (asc ID).
            $lockedPlan = ProjectPlan::query()->lockForUpdate()->findOrFail($plan->id);
            $this->plans->assertVersion($lockedPlan, (int) $data['version']);

            $shift = $this->lockedShift($lockedPlan, $shiftId, (int) $data['shift_version']);
            $job = $shift->job;

            if (in_array($job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true)) {
                throw ValidationException::withMessages(['shift' => 'Swap unit is only available for active shifts. Update the phase allocation before activation.']);
            }

            $oldAssetId = (int) $data['old_asset_id'];
            $newAssetId = (int) $data['new_asset_id'];
            $reason = trim((string) $data['reason']);

            if ($oldAssetId === $newAssetId) {
                throw ValidationException::withMessages(['new_asset_id' => 'Choose a different replacement unit.']);
            }

            /** @var DispatchAssetAssignment|null $oldAssignment */
            $oldAssignment = $job->assetAssignments()
                ->whereNull('active_until')
                ->where('operational_asset_id', $oldAssetId)
                ->orderBy('id')
                ->lockForUpdate()
                ->first();

            if (! $oldAssignment instanceof DispatchAssetAssignment) {
                throw ValidationException::withMessages(['old_asset_id' => 'The selected unit is not actively assigned to this shift.']);
            }

            if ($job->assetAssignments()->whereNull('active_until')->where('operational_asset_id', $newAssetId)->exists()) {
                throw ValidationException::withMessages(['new_asset_id' => 'The replacement unit is already assigned to this shift.']);
            }

            $lockedAssets = $this->availability->lockAssetsForUpdate([$oldAssetId, $newAssetId]);
            $oldAsset = $lockedAssets->get($oldAssetId);
            $newAsset = $lockedAssets->get($newAssetId);

            if (! $newAsset instanceof OperationalAsset || $newAsset->trashed()) {
                throw ValidationException::withMessages(['new_asset_id' => 'The replacement unit is no longer available.']);
            }

            $assessment = $this->eligibility->asset(
                $newAsset,
                $oldAssignment->assignment_type,
                $job,
                [$oldAssignment->id],
                excludeCurrentJob: true,
            );
            if (! $assessment['eligible']) {
                throw ValidationException::withMessages([
                    'new_asset_id' => "{$newAsset->code} cannot replace {$oldAsset?->code}: ".implode(' ', $assessment['reasons']),
                ]);
            }
            $confirmed = $this->craneTypes->assertSave($job, $this->craneTypes->afterSave(
                $job,
                assets: [['operational_asset_id' => $newAssetId, 'assignment_type' => $oldAssignment->assignment_type]],
                endedAssetAssignmentIds: [(int) $oldAssignment->id],
            ), $data['crane_type_confirmations'] ?? []);

            $now = now();
            $oldAssignment->update(['active_until' => $now, 'approved_by' => $actor->id]);

            ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchResources(
                $job->id,
                [],
                [$oldAssetId],
                UnitLinkReleaseReason::Reassigned,
            );
            if ($oldAsset instanceof OperationalAsset) {
                EquipmentHandover::cancelPendingForJob($job->id, assetCode: $oldAsset->code);
            }

            $newAssignment = $job->assetAssignments()->create([
                'operational_asset_id' => $newAsset->id,
                'assignment_type' => $oldAssignment->assignment_type,
                'assigned_by' => $actor->id,
                'approved_by' => $actor->id,
                'active_from' => $now,
            ]);

            $attempt = $job->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first()
                ?? $job->canonicalHandoff?->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first();
            $executionPlan = $attempt?->planVersions()->latest('version')->latest('id')->lockForUpdate()->first();
            if ($attempt instanceof DispatchExecutionAttempt && $executionPlan instanceof DispatchPlanVersion) {
                $slot = $executionPlan->requirementSlots()
                    ->where('kind', 'asset')
                    ->where('operational_asset_id', $oldAssetId)
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->first();
                if ($slot instanceof DispatchPlanRequirementSlot) {
                    $slot->update([
                        'operational_asset_id' => $newAsset->id,
                        'assignment_type' => $newAssignment->assignment_type,
                    ]);
                } else {
                    DispatchPlanRequirementSlot::query()->create([
                        'attempt_id' => $attempt->id,
                        'plan_version_id' => $executionPlan->id,
                        'workspace_key' => $attempt->workspace_key,
                        'kind' => 'asset',
                        'slot_key' => 'asset_'.$newAsset->id,
                        'assignment_type' => $newAssignment->assignment_type,
                        'is_mandatory' => true,
                        'operational_asset_id' => $newAsset->id,
                        'created_by' => $actor->id,
                    ]);
                }
            }

            $beforePlan = $lockedPlan->toArray();
            $shift->update(['version' => $shift->version + 1]);
            $job->increment('version');
            $lockedPlan->increment('version');

            $this->audit->handle(
                $actor,
                $shift,
                'project_shift.asset_swapped',
                ['old_asset_id' => $oldAssetId, 'old_asset_code' => $oldAsset?->code],
                ['new_asset_id' => $newAsset->id, 'new_asset_code' => $newAsset->code, 'shift_version' => $shift->version],
                $reason,
            );
            $this->audit->handle(
                $actor,
                $job,
                'dispatch.resources_reassigned',
                ['ended_asset_ids' => [$oldAssignment->id]],
                ['version' => $job->version, 'new_personnel' => [], 'new_assets' => [['operational_asset_id' => $newAsset->id, 'assignment_type' => $newAssignment->assignment_type]]],
                $reason,
            );
            $this->craneTypes->recordConfirmed($actor, $job, $confirmed, 'project_swap_asset');
            $this->audit->handle($actor, $lockedPlan, 'project_plan.coverage_changed', $beforePlan, $lockedPlan->fresh()->toArray(), $reason);
        });
    }

    /** Takes the execution locks before the plan; a shift's job never changes. */
    private function lockShiftAggregate(ProjectPlan $plan, int $shiftId): void
    {
        $jobId = ProjectShift::query()
            ->whereHas('phase', fn ($q) => $q->where('project_plan_id', $plan->id))
            ->whereKey($shiftId)
            ->value('dispatch_job_id');

        if ($jobId !== null) {
            DispatchAggregateLock::beforeJob((int) $jobId);
        }
    }

    private function lockedShift(ProjectPlan $plan, int $id, int $version): ProjectShift
    {
        $shift = ProjectShift::query()->whereHas('phase', fn ($q) => $q->where('project_plan_id', $plan->id))->with('phase.plan')->lockForUpdate()->findOrFail($id);
        $job = DispatchJob::query()->withTrashed()->lockForUpdate()->findOrFail($shift->dispatch_job_id);
        $shift->setRelation('job', $job);
        if ($job->trashed()) {
            throw ValidationException::withMessages(['shift' => 'Restore the archived shift before changing its crew.']);
        }
        if ($shift->version !== $version) {
            throw ValidationException::withMessages(['version' => 'This shift changed. Refresh before editing its crew.']);
        }
        if (in_array($job->status, [DispatchStatus::Completed, DispatchStatus::Cancelled], true)) {
            throw ValidationException::withMessages(['shift' => 'Completed or cancelled shifts cannot be changed.']);
        }

        return $shift;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return list<array{user_id:int, assignment_type:string}>
     */
    private function rosterData(array $data): array
    {
        $value = $data['personnel'] ?? null;
        if (! is_array($value)) {
            throw ValidationException::withMessages(['personnel' => 'Choose a valid crew roster.']);
        }

        $roster = [];
        foreach ($value as $entry) {
            if (! is_array($entry) || ! isset($entry['user_id'], $entry['assignment_type']) || ! is_numeric($entry['user_id']) || ! is_string($entry['assignment_type'])) {
                throw ValidationException::withMessages(['personnel' => 'Choose a valid crew roster.']);
            }
            $roster[] = ['user_id' => (int) $entry['user_id'], 'assignment_type' => $entry['assignment_type']];
        }

        return $roster;
    }

    /**
     * @param  list<array{user_id:int,assignment_type:string}>  $roster
     * @param  list<array{user_id: int, crane_type: string}>  $craneTypeConfirmations
     */
    private function applyRoster(User $actor, ProjectShift $shift, array $roster, int $approverId, string $reason, array $craneTypeConfirmations): void
    {
        $job = $shift->job;
        $phase = $shift->phase;
        $plan = $phase->plan;
        $isActive = ! in_array($job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true);

        $existing = $job->personnelAssignments()->whereNull('active_until')->orderBy('id')->lockForUpdate()->get();
        $before = $existing->toArray();

        $removedAssignments = $existing->filter(
            fn (DispatchPersonnelAssignment $assignment): bool => ! collect($roster)->contains(
                fn (array $entry): bool => (int) $entry['user_id'] === $assignment->user_id && $entry['assignment_type'] === $assignment->assignment_type,
            ),
        )->values();
        $removedUserIds = $removedAssignments->pluck('user_id')->map(static fn (mixed $id): int => (int) $id)->unique()->sort()->values()->all();

        $lockUserIds = array_values(array_unique([...$removedUserIds, ...array_map(static fn (array $entry): int => (int) $entry['user_id'], $roster)]));
        sort($lockUserIds);
        if ($lockUserIds !== []) {
            User::query()->whereIn('id', $lockUserIds)->orderBy('id')->lockForUpdate()->get();
        }

        $removedAssetIds = [];
        $removedAssetCodes = [];
        $removedAssetAssignmentIds = [];
        $addedAssets = collect();
        $assets = collect();
        if (! $isActive) {
            $reservations = $phase->allocations()->where('kind', 'reservation')->where('starts_at', '<=', $job->scheduled_start)->where('ends_at', '>=', $job->scheduled_end)->get();
            $currentAssetAssignments = $job->assetAssignments()->whereNull('active_until')->orderBy('id')->lockForUpdate()->get();
            $lockAssetIds = array_values(array_unique([
                ...$reservations->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->all(),
                ...$currentAssetAssignments->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->all(),
            ]));
            $lockedAssets = $this->availability->lockAssetsForUpdate($lockAssetIds);
            $reservationAssetIds = $reservations->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->unique()->all();
            $assets = $lockedAssets->only($reservationAssetIds)->keyBy('id');
            $currentAssetAssignmentIds = $currentAssetAssignments
                ->pluck('id')
                ->map(static fn (mixed $id): int => (int) $id)
                ->values()
                ->all();
            foreach ($assets as $asset) {
                $this->availability->assertNoConflict(new AssetUsageRequest(
                    $asset->id, AssetUsageType::DispatchAssign, $job->scheduled_start->toImmutable(), $job->scheduled_end->toImmutable(),
                    source: new AssetUsageSource('dispatch_job', $job->id),
                    excludedAssignmentIds: $currentAssetAssignmentIds,
                ), 'assets');
            }
            $removedAssetAssignments = $currentAssetAssignments->whereNotIn('operational_asset_id', $assets->keys());
            $removedAssetAssignmentIds = array_values($removedAssetAssignments->map(static fn (DispatchAssetAssignment $assignment): int => (int) $assignment->id)->all());
            $addedAssets = $assets->except($currentAssetAssignments->pluck('operational_asset_id')->all());
            $removedAssetIds = $removedAssetAssignments->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->unique()->values()->all();
            $removedAssetCodes = $lockedAssets->only($removedAssetIds)->pluck('code')->filter()->values()->all();
        }

        $keptKeys = $existing->diff($removedAssignments)->map(static fn (DispatchPersonnelAssignment $assignment): string => $assignment->user_id.':'.$assignment->assignment_type)->all();
        $confirmed = $this->craneTypes->assertSave($job, $this->craneTypes->afterSave(
            $job,
            array_values(array_filter($roster, static fn (array $entry): bool => ! in_array($entry['user_id'].':'.$entry['assignment_type'], $keptKeys, true))),
            array_values($addedAssets->map(static fn (OperationalAsset $asset): array => ['operational_asset_id' => (int) $asset->id, 'assignment_type' => $asset->kind])->all()),
            array_values($removedAssignments->map(static fn (DispatchPersonnelAssignment $assignment): int => (int) $assignment->id)->all()),
            $removedAssetAssignmentIds,
        ), $craneTypeConfirmations);

        $now = now();
        foreach ($removedAssignments as $assignment) {
            $assignment->update(['active_until' => $now]);
        }

        /** @var array<string, DispatchPersonnelAssignment> $activeAssignmentsByKey */
        $activeAssignmentsByKey = [];
        foreach ($existing as $assignment) {
            if (! $removedAssignments->contains('id', $assignment->id)) {
                $activeAssignmentsByKey[$assignment->user_id.':'.$assignment->assignment_type] = $assignment;
            }
        }
        foreach ($roster as $entry) {
            $key = $entry['user_id'].':'.$entry['assignment_type'];
            if (! isset($activeAssignmentsByKey[$key])) {
                $activeAssignmentsByKey[$key] = $job->personnelAssignments()->create([
                    ...$entry,
                    'assigned_by' => $actor->id,
                    'approved_by' => $approverId,
                    'active_from' => $isActive ? $now : $job->scheduled_start,
                ]);
            }
        }

        if (! $isActive) {
            if ($removedAssetIds !== []) {
                $job->assetAssignments()->whereNull('active_until')->whereIn('operational_asset_id', $removedAssetIds)->update(['active_until' => $now]);
            }
            foreach ($assets as $asset) {
                $job->assetAssignments()->firstOrCreate(
                    ['operational_asset_id' => $asset->id, 'active_until' => null],
                    ['assignment_type' => $asset->kind, 'assigned_by' => $actor->id, 'approved_by' => $approverId, 'active_from' => $job->scheduled_start],
                );
            }
        }

        ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchResources(
            $job->id,
            $removedUserIds,
            $removedAssetIds,
            UnitLinkReleaseReason::Reassigned,
        );
        foreach ($removedUserIds as $removedUserId) {
            EquipmentHandover::cancelPendingForJob($job->id, outgoingUserId: $removedUserId);
        }
        foreach ($removedAssetCodes as $removedAssetCode) {
            EquipmentHandover::cancelPendingForJob($job->id, assetCode: (string) $removedAssetCode);
        }

        $shift->update(['pending_roster' => null, 'requested_by' => null, 'confirmed_plan_version' => $plan->approved_version, 'version' => $shift->version + 1]);
        $job->increment('version');
        $this->craneTypes->recordConfirmed($actor, $job, $confirmed, 'project_roster');

        $this->syncV2ExecutionPlan(
            $actor,
            $job,
            $roster,
            array_values($assets->all()),
            $approverId,
            $activeAssignmentsByKey,
            syncAssetSlots: ! $isActive,
        );

        $this->audit->handle($actor, $job, 'project_shift.coverage_confirmed', ['personnel' => $before], ['personnel' => $roster, 'project_plan_id' => $plan->id, 'baseline_version' => $plan->approved_version], $reason);
    }

    /**
     * Keep V2 execution plan requirement slots and offers aligned with the confirmed shift roster/assets.
     *
     * @param  list<array{user_id:int,assignment_type:string}>  $roster
     * @param  list<OperationalAsset>  $assets
     * @param  array<string, DispatchPersonnelAssignment>  $activeAssignmentsByKey
     */
    private function syncV2ExecutionPlan(
        User $actor,
        DispatchJob $job,
        array $roster,
        array $assets,
        int $approverId,
        array $activeAssignmentsByKey = [],
        bool $syncAssetSlots = true,
    ): void {
        /** @var DispatchExecutionAttempt|null $attempt */
        $attempt = $job->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first()
            ?? $job->canonicalHandoff?->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first();
        if (! $attempt instanceof DispatchExecutionAttempt) {
            return;
        }

        /** @var DispatchPlanVersion|null $executionPlan */
        $executionPlan = $attempt->planVersions()->latest('version')->latest('id')->lockForUpdate()->first();
        if (! $executionPlan instanceof DispatchPlanVersion) {
            return;
        }

        $now = now();
        // Rejected, withdrawn, expired and ended offers are history: a person kept
        // on the roster gets a new offer below instead of reviving a closed one.
        $openOffers = $attempt->offers()
            ->where('plan_version_id', $executionPlan->id)
            ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $activeOffers = collect();
        foreach ($openOffers as $offer) {
            $retained = collect($roster)->contains(
                fn (array $entry): bool => $entry['user_id'] === $offer->user_id && $entry['assignment_type'] === $offer->assignment_type
            );
            if (! $retained) {
                $offer->release($actor->id, 'Removed by project shift roster update.', $now);
            } else {
                $key = $offer->user_id.':'.$offer->assignment_type;
                $legacyAssignment = $activeAssignmentsByKey[$key] ?? null;
                $updates = [];
                if ($legacyAssignment !== null && $offer->legacy_assignment_id !== $legacyAssignment->id) {
                    $updates['legacy_assignment_id'] = $legacyAssignment->id;
                }
                if ($offer->status === DispatchAssignmentOfferStatus::Proposed) {
                    $offer->transitionTo(DispatchAssignmentOfferStatus::Offered, ['offered_at' => $now, ...$updates]);
                } elseif ($updates !== []) {
                    $offer->update($updates);
                }
                $activeOffers->push($offer->fresh());
            }
        }

        foreach ($roster as $entry) {
            $alreadyOpen = $activeOffers->contains(
                fn (DispatchAssignmentOffer $offer): bool => $offer->user_id === $entry['user_id'] && $offer->assignment_type === $entry['assignment_type']
            );
            if (! $alreadyOpen) {
                $key = $entry['user_id'].':'.$entry['assignment_type'];
                $legacyAssignment = $activeAssignmentsByKey[$key] ?? null;
                $createdOffer = DispatchAssignmentOffer::query()->create([
                    'attempt_id' => $attempt->id,
                    'plan_version_id' => $executionPlan->id,
                    'workspace_key' => $attempt->workspace_key,
                    'user_id' => $entry['user_id'],
                    'legacy_assignment_id' => $legacyAssignment?->id,
                    'assignment_type' => $entry['assignment_type'],
                    'is_mandatory' => true,
                    'status' => DispatchAssignmentOfferStatus::Offered,
                    'offered_at' => $now,
                    'responded_at' => null,
                    'accepted_at' => null,
                    'created_by' => $actor->id,
                    'approved_by' => $approverId,
                ]);
                $activeOffers->push($createdOffer);
            }
        }

        $currentLeadId = $attempt->designated_lead_offer_id === null ? null : (int) $attempt->designated_lead_offer_id;
        $leadStillOpen = $currentLeadId !== null && $activeOffers->contains('id', $currentLeadId);

        if ($activeOffers->isEmpty()) {
            if ($currentLeadId !== null) {
                $attempt->update([
                    'designated_lead_offer_id' => null,
                    'lead_designated_by' => null,
                    'lead_designated_at' => null,
                    'lead_designation_reason' => null,
                ]);
            }
        } elseif (! $leadStillOpen) {
            /** @var DispatchAssignmentOffer $initialLead */
            $initialLead = $activeOffers->firstWhere('assignment_type', 'crane_operator')
                ?? $activeOffers->first();
            $attempt->update([
                'designated_lead_offer_id' => $initialLead->id,
                'lead_designated_by' => $actor->id,
                'lead_designated_at' => $now,
                'lead_designation_reason' => 'Initial project shift lead designation.',
            ]);
        }

        if ($syncAssetSlots) {
            $executionPlan->requirementSlots()->where('kind', 'asset')->delete();
            foreach ($assets as $index => $asset) {
                DispatchPlanRequirementSlot::query()->create([
                    'attempt_id' => $attempt->id,
                    'plan_version_id' => $executionPlan->id,
                    'workspace_key' => $attempt->workspace_key,
                    'kind' => 'asset',
                    'slot_key' => 'asset_'.($index + 1),
                    'assignment_type' => $asset->kind,
                    'is_mandatory' => true,
                    'operational_asset_id' => $asset->id,
                    'created_by' => $actor->id,
                ]);
            }
        }
    }
}
