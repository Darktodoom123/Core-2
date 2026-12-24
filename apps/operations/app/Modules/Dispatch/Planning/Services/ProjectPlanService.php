<?php

namespace App\Modules\Dispatch\Planning\Services;

use App\Modules\Dispatch\Planning\Enums\ProjectPlanStatus;
use App\Modules\Dispatch\Planning\Models\ProjectAllocation;
use App\Modules\Dispatch\Planning\Models\ProjectPhase;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Data\AssetUsageSource;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ProjectPlanService
{
    public function __construct(private readonly RecordAuditEvent $audit, private readonly OperationalAssetAvailability $availability) {}

    /** @param array<string, mixed> $data */
    public function create(User $actor, array $data): ProjectPlan
    {
        abort_unless(PlanningAccess::edit($actor), 403);

        return DB::transaction(function () use ($actor, $data) {
            $plan = ProjectPlan::query()->create([
                'name' => $data['name'], 'source_reference' => $data['source_reference'],
                'client' => $data['client'], 'site' => $data['site'], 'created_by' => $actor->id,
            ]);
            $this->audit->handle($actor, $plan, 'project_plan.created', null, $plan->toArray());

            return $plan;
        });
    }

    /** @param Closure(ProjectPlan):void $operation */
    public function change(User $actor, ProjectPlan $plan, int $version, string $action, Closure $operation, bool $baseline = true, ?string $reason = null): void
    {
        abort_unless(PlanningAccess::edit($actor), 403);
        DB::transaction(function () use ($actor, $plan, $version, $action, $operation, $baseline, $reason) {
            $locked = ProjectPlan::query()->lockForUpdate()->findOrFail($plan->id);
            $this->assertVersion($locked, $version);
            $before = $locked->toArray();
            $operation($locked);
            $locked->version++;
            if ($baseline) {
                $locked->status = ProjectPlanStatus::Draft->value;
                $locked->approved_version = null;
                $locked->approved_by = null;
                $locked->approved_at = null;
                $locked->submitted_by = null;
            }
            $locked->save();
            $this->audit->handle($actor, $locked, $action, $before, $locked->toArray(), $reason);
        });
    }

    public function assertVersion(ProjectPlan $plan, int $version): void
    {
        if ($plan->version !== $version) {
            throw ValidationException::withMessages(['version' => 'This project plan changed. Refresh and review the latest version.']);
        }
    }

    public function phase(ProjectPlan $plan, int $id): ProjectPhase
    {
        return $plan->phases()->whereKey($id)->firstOrFail();
    }

    /** @param array<string, mixed> $data */
    public function savePhase(User $actor, ProjectPlan $plan, array $data, ?int $id = null): void
    {
        $rawReason = $data['change_reason'] ?? $data['reason'] ?? null;
        $reason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;

        $this->change($actor, $plan, (int) $data['version'], 'project_plan.phase_changed', function (ProjectPlan $locked) use ($data, $id, $actor, $reason) {
            if ($id === null && $locked->phases()->count() >= 32) {
                throw ValidationException::withMessages(['phase' => 'A project plan may contain at most 32 phases.']);
            }
            $phase = $id === null ? new ProjectPhase(['project_plan_id' => $locked->id]) : $this->phase($locked, $id);
            if ($phase->exists && $phase->shifts()->whereHas('job', fn ($query) => $query->whereNull('deleted_at')
                ->whereNotIn('status', ['draft', 'pending_approval', 'scheduled', 'completed', 'cancelled']))->exists()) {
                throw ValidationException::withMessages(['phase' => 'An active shift uses this phase. Finish or cancel it before changing the phase.']);
            }
            $start = CarbonImmutable::parse($data['starts_at']);
            $end = CarbonImmutable::parse($data['ends_at']);
            if ($phase->exists && ($phase->allocations()->where(fn ($q) => $q->where('starts_at', '<', $start)->orWhere('ends_at', '>', $end))->exists()
                || $phase->shifts()->whereHas('job', fn ($q) => $q->where('scheduled_start', '<', $start)->orWhere('scheduled_end', '>', $end))->exists())) {
                throw ValidationException::withMessages(['starts_at' => 'The phase must contain all existing allocations and shifts.']);
            }
            $before = $phase->exists ? $phase->toArray() : null;
            $phase->fill(['name' => $data['name'], 'kind' => $data['kind'], 'starts_at' => $start, 'ends_at' => $end, 'coverage' => $data['coverage']])->save();
            $this->audit->handle($actor, $phase, 'project_phase.saved', $before, $phase->toArray(), $reason);
        }, true, $reason);
    }

    /**
     * Read-only impact preview for editing an existing operating phase (FR-PLN-002 / BR-PLN-001).
     *
     * @param  array<string, mixed>  $data
     * @return array{
     *   affected_dispatches: list<array{id:int, reference:string, title:string, status:string, scheduled_start:string|null, scheduled_end:string|null}>,
     *   affected_count: int,
     *   reservation_conflicts: list<array{allocation_id:int, asset_id:int, asset_code:string|null, asset_name:string|null, kind:string, starts_at:string, ends_at:string, reason:string, message:string}>,
     *   baseline_resets_to_draft: bool,
     *   consequence: string
     * }
     */
    public function phasePreview(ProjectPhase $phase, array $data): array
    {
        $phase->loadMissing(['plan', 'allocations.asset', 'shifts.job.assetAssignments']);
        $plan = $phase->plan;
        $start = CarbonImmutable::parse((string) $data['starts_at']);
        $end = CarbonImmutable::parse((string) $data['ends_at']);

        $shifts = $phase->shifts;
        $excludedAssignmentIds = $shifts
            ->flatMap(fn ($shift) => $shift->job->assetAssignments->pluck('id'))
            ->values()
            ->all();

        $reservationConflicts = [];
        foreach ($phase->allocations as $allocation) {
            $asset = $allocation->asset;
            $assetCode = $asset?->code;
            $assetName = $asset?->name;
            $assetLabel = trim(($assetCode ?? 'Asset').($assetName !== null ? ' · '.$assetName : ''));
            $conflictEntry = static fn (string $reason, string $message): array => [
                'allocation_id' => $allocation->id,
                'asset_id' => $allocation->operational_asset_id,
                'asset_code' => $assetCode,
                'asset_name' => $assetName,
                'kind' => $allocation->kind,
                'starts_at' => $allocation->starts_at->toIso8601String(),
                'ends_at' => $allocation->ends_at->toIso8601String(),
                'reason' => $reason,
                'message' => $message,
            ];

            if ($allocation->starts_at->lt($start) || $allocation->ends_at->gt($end)) {
                $reservationConflicts[] = $conflictEntry(
                    'outside_phase_window',
                    "{$assetLabel} ({$allocation->kind}) falls outside the proposed phase dates.",
                );
            }

            $assessment = $this->availability->assess(new AssetUsageRequest(
                $allocation->operational_asset_id,
                AssetUsageType::DispatchAssign,
                $allocation->starts_at->toImmutable(),
                $allocation->ends_at->toImmutable(),
                source: new AssetUsageSource('project_phase', (int) $phase->id),
                excludedAssignmentIds: $excludedAssignmentIds,
            ));

            foreach ($assessment->conflicts as $conflict) {
                if ($allocation->kind === 'maintenance' && in_array($conflict->code, ['asset.not_dispatchable', 'asset.maintenance_block', 'asset.inspection_required'], true)) {
                    continue;
                }

                $reservationConflicts[] = $conflictEntry(
                    $conflict->code,
                    "{$assetLabel}: {$conflict->message}",
                );
            }
        }

        $affectedDispatches = [];
        $hasActiveShift = false;
        $hasOutOfWindowShift = false;
        foreach ($shifts as $shift) {
            $job = $shift->job;
            if ($job->trashed() || in_array($job->status->value, ['completed', 'cancelled'], true)) {
                continue;
            }

            $outside = $job->scheduled_start?->lt($start) === true || $job->scheduled_end?->gt($end) === true;
            $overlaps = $job->scheduled_start !== null
                && $job->scheduled_end !== null
                && $job->scheduled_start->lt($end)
                && $job->scheduled_end->gt($start);

            if ($outside || $overlaps || $job->scheduled_start === null || $job->scheduled_end === null) {
                $affectedDispatches[] = [
                    'id' => $job->id,
                    'reference' => $job->reference,
                    'title' => $job->title,
                    'status' => $job->status->value,
                    'scheduled_start' => $job->scheduled_start?->toIso8601String(),
                    'scheduled_end' => $job->scheduled_end?->toIso8601String(),
                ];
            }

            if ($outside) {
                $hasOutOfWindowShift = true;
            }

            if (! in_array($job->status->value, ['draft', 'pending_approval', 'scheduled'], true)) {
                $hasActiveShift = true;
            }
        }

        $baselineResetsToDraft = $plan->statusEnum()->isApproved();

        if ($hasActiveShift) {
            $consequence = 'An active shift uses this phase. Finish or cancel it before changing the phase.';
        } elseif ($hasOutOfWindowShift || $reservationConflicts !== []) {
            $consequence = 'Existing shifts or asset reservations fall outside the proposed phase dates or have booking conflicts. Adjust them before saving.';
        } elseif ($baselineResetsToDraft) {
            $consequence = 'This returns the confirmed baseline to Draft. Confirm the baseline again and reconfirm crews before affected shifts can dispatch.';
        } elseif ($affectedDispatches !== []) {
            $consequence = 'Confirm the baseline and shift crews before affected shifts can dispatch.';
        } else {
            $consequence = 'This updates the draft operating phase.';
        }

        return [
            'affected_dispatches' => $affectedDispatches,
            'affected_count' => count($affectedDispatches),
            'reservation_conflicts' => $reservationConflicts,
            'baseline_resets_to_draft' => $baselineResetsToDraft,
            'consequence' => $consequence,
        ];
    }

    /** @param array<string, mixed> $data
     * @return array{conflicts:list<string>,affected_shifts:list<array{id:int,reference:string}>,consequence:string}
     */
    public function allocationPreview(ProjectPhase $phase, array $data, ?int $id = null, bool $forConfirmation = false): array
    {
        $start = CarbonImmutable::parse($data['starts_at']);
        $end = CarbonImmutable::parse($data['ends_at']);
        $conflicts = [];
        if ($start->lt($phase->starts_at) || $end->gt($phase->ends_at)) {
            $conflicts[] = 'Keep the allocation within the phase dates.';
        }
        $sameKind = $phase->allocations()->where('operational_asset_id', $data['operational_asset_id'])
            ->where('kind', $data['kind'])->when($id !== null, fn ($q) => $q->where('id', '<>', $id))
            ->where('starts_at', '<', $end)->where('ends_at', '>', $start)->exists();
        if ($sameKind) {
            $conflicts[] = 'This asset already has an overlapping allocation of this type in the phase.';
        }

        $shifts = $phase->shifts()->with('job.assetAssignments')->get();
        $activeOnThisPhase = $forConfirmation && $shifts->contains(function (ProjectShift $shift) use ($data): bool {
            $job = $shift->job;
            if ($job->trashed() || in_array($job->status->value, ['draft', 'pending_approval', 'scheduled', 'completed', 'cancelled'], true)) {
                return false;
            }

            return $job->assetAssignments->whereNull('active_until')
                ->contains('operational_asset_id', (int) $data['operational_asset_id']);
        });
        $assetStatus = $activeOnThisPhase
            ? OperationalAsset::query()->whereKey((int) $data['operational_asset_id'])->value('status')
            : null;
        $statusValue = $assetStatus instanceof AssetStatus ? $assetStatus : (is_string($assetStatus) ? AssetStatus::tryFrom($assetStatus) : null);
        $ignoreInUseStatus = $activeOnThisPhase
            && $statusValue !== null
            && in_array($statusValue, [AssetStatus::Assigned, AssetStatus::Working], true);

        $assessment = $this->availability->assess(new AssetUsageRequest(
            (int) $data['operational_asset_id'], AssetUsageType::DispatchAssign, $start, $end,
            source: new AssetUsageSource('project_phase', (int) $phase->id),
            excludedAssignmentIds: $shifts->flatMap(fn ($s) => $s->job->assetAssignments->pluck('id'))->all(),
        ));
        foreach ($assessment->conflicts as $conflict) {
            // Maintenance may target an unsafe asset, but cannot displace another commitment.
            if ($data['kind'] === 'maintenance' && in_array($conflict->code, ['asset.not_dispatchable', 'asset.maintenance_block', 'asset.inspection_required'], true)) {
                continue;
            }
            if ($ignoreInUseStatus && $conflict->code === 'asset.not_dispatchable') {
                continue;
            }
            $conflicts[] = $conflict->message;
        }
        $affected = [];
        foreach ($shifts as $shift) {
            $job = $shift->job;
            if ($job->trashed() || in_array($job->status->value, ['completed', 'cancelled'], true)) {
                continue;
            }
            $affected[] = ['id' => $job->id, 'reference' => $job->reference];
            if (! $forConfirmation && ! in_array($job->status->value, ['draft', 'pending_approval', 'scheduled'], true)) {
                $conflicts[] = 'An active shift uses this phase. Finish or cancel it before changing allocations.';
            }
        }

        return ['conflicts' => array_values(array_unique($conflicts)), 'affected_shifts' => $affected, 'consequence' => 'This changes the baseline. Confirm it again and reconfirm crews before affected shifts can dispatch.'];
    }

    /** @param array<string, mixed> $data */
    public function saveAllocation(User $actor, ProjectPlan $plan, int $phaseId, array $data, ?int $id = null): void
    {
        $this->change($actor, $plan, (int) $data['version'], 'project_plan.allocation_changed', function (ProjectPlan $locked) use ($actor, $phaseId, $data, $id) {
            $phase = $this->phase($locked, $phaseId);
            $allocation = $id === null ? new ProjectAllocation(['project_phase_id' => $phase->id]) : $phase->allocations()->whereKey($id)->firstOrFail();
            $this->availability->lockAssetsForUpdate(array_filter([(int) $data['operational_asset_id'], $allocation->operational_asset_id]));
            $preview = $this->allocationPreview($phase, $data, $id);
            if ($preview['conflicts'] !== []) {
                throw ValidationException::withMessages(['allocation' => $preview['conflicts']]);
            }
            $before = $allocation->exists ? $allocation->toArray() : null;
            $allocation->fill([
                'operational_asset_id' => $data['operational_asset_id'], 'kind' => $data['kind'],
                'starts_at' => $data['starts_at'], 'ends_at' => $data['ends_at'], 'notes' => $data['notes'] ?? null,
            ])->save();
            $this->audit->handle($actor, $allocation, 'project_allocation.saved', $before, $allocation->toArray());
        });
    }

    /**
     * The manager confirms the baseline themselves. This is a deliberate save,
     * not an approval: it re-checks every reservation under asset locks and
     * records who confirmed it. Editing a phase or allocation returns it to draft.
     */
    public function confirm(User $actor, ProjectPlan $plan, int $version): void
    {
        abort_unless(PlanningAccess::confirm($actor), 403);
        DB::transaction(function () use ($actor, $plan, $version) {
            $locked = ProjectPlan::query()->lockForUpdate()->findOrFail($plan->id);
            $this->assertVersion($locked, $version);
            if (! $locked->statusEnum()->canTransitionTo(ProjectPlanStatus::Approved)) {
                throw ValidationException::withMessages(['plan' => 'This baseline is already confirmed.']);
            }
            $phases = $locked->phases()->with('allocations')->get();
            if ($phases->isEmpty()) {
                throw ValidationException::withMessages(['plan' => 'Add at least one phase before confirming the baseline.']);
            }
            // Previews are advisory; re-check every reservation at confirmation.
            $this->availability->lockAssetsForUpdate($phases->flatMap(fn ($p) => $p->allocations->pluck('operational_asset_id'))->all());
            foreach ($phases as $phase) {
                foreach ($phase->allocations as $allocation) {
                    $preview = $this->allocationPreview($phase, $allocation->toArray(), $allocation->id, forConfirmation: true);
                    if ($preview['conflicts'] !== []) {
                        throw ValidationException::withMessages(['plan' => $preview['conflicts']]);
                    }
                }
            }
            $before = $locked->toArray();
            $locked->update([
                'status' => ProjectPlanStatus::Approved->value, 'version' => $version + 1, 'approved_version' => $version + 1,
                'approved_by' => $actor->id, 'approved_at' => now(), 'submitted_by' => $actor->id, 'decision_reason' => null,
            ]);
            $this->audit->handle($actor, $locked, 'project_plan.confirmed', $before, $locked->toArray());
        });
    }

    public function deleteAllocation(User $actor, ProjectPlan $plan, int $phaseId, int $allocationId, int $version): void
    {
        $this->change($actor, $plan, $version, 'project_plan.allocation_deleted', function (ProjectPlan $locked) use ($actor, $phaseId, $allocationId): void {
            $phase = $this->phase($locked, $phaseId);
            if ($phase->shifts()->whereHas('job', fn ($query) => $query->whereNull('deleted_at')
                ->whereNotIn('status', ['draft', 'pending_approval', 'scheduled', 'completed', 'cancelled']))->exists()) {
                throw ValidationException::withMessages(['allocation' => 'An active shift uses this phase. Finish or cancel it before removing allocations.']);
            }

            /** @var ProjectAllocation $allocation */
            $allocation = $phase->allocations()->whereKey($allocationId)->lockForUpdate()->firstOrFail();
            $before = $allocation->toArray();
            $assetId = (int) $allocation->operational_asset_id;
            $kind = (string) $allocation->kind;
            $startsAt = $allocation->starts_at;
            $endsAt = $allocation->ends_at;
            $allocation->delete();

            if ($kind === 'reservation') {
                $now = now();
                $shifts = $phase->shifts()->with('job.attempts.planVersions.requirementSlots')->get();
                foreach ($shifts as $shift) {
                    $job = $shift->job;
                    if ($job->trashed() || ! in_array($job->status->value, ['draft', 'pending_approval', 'scheduled'], true)) {
                        continue;
                    }
                    if ($job->scheduled_start === null || $job->scheduled_end === null) {
                        continue;
                    }
                    if (! ($job->scheduled_start->lt($endsAt) && $job->scheduled_end->gt($startsAt))) {
                        continue;
                    }
                    $stillCovered = $phase->allocations()
                        ->where('kind', 'reservation')
                        ->where('operational_asset_id', $assetId)
                        ->where('starts_at', '<=', $job->scheduled_start)
                        ->where('ends_at', '>=', $job->scheduled_end)
                        ->exists();
                    if (! $stillCovered) {
                        $job->assetAssignments()
                            ->whereNull('active_until')
                            ->where('operational_asset_id', $assetId)
                            ->update(['active_until' => $now]);

                        $attempt = $job->attempts->sortByDesc('attempt_number')->first();
                        $executionPlan = $attempt?->planVersions->sortByDesc('version')->first();
                        $executionPlan?->requirementSlots()
                            ->where('kind', 'asset')
                            ->where('operational_asset_id', $assetId)
                            ->delete();
                    }
                }
            }

            $this->audit->handle($actor, $allocation, 'project_allocation.deleted', $before, null);
        }, true);
    }

    public function deletePhase(User $actor, ProjectPlan $plan, int $phaseId, int $version): void
    {
        $this->change($actor, $plan, $version, 'project_plan.phase_deleted', function (ProjectPlan $locked) use ($actor, $phaseId): void {
            $phase = $this->phase($locked, $phaseId);
            if ($phase->shifts()->exists()) {
                throw ValidationException::withMessages(['phase' => 'Phases with generated shifts cannot be deleted.']);
            }
            $before = $phase->toArray();
            $phase->delete();
            $this->audit->handle($actor, $phase, 'project_phase.deleted', $before, null);
        }, true);
    }

    public function deletePlan(User $actor, ProjectPlan $plan, int $version): void
    {
        abort_unless($plan->statusEnum()->isApproved() ? PlanningAccess::confirm($actor) : PlanningAccess::edit($actor), 403);

        DB::transaction(function () use ($actor, $plan, $version): void {
            $locked = ProjectPlan::query()->lockForUpdate()->findOrFail($plan->id);
            abort_unless($locked->statusEnum()->isApproved() ? PlanningAccess::confirm($actor) : PlanningAccess::edit($actor), 403);
            $this->assertVersion($locked, $version);

            $hasShifts = ProjectShift::query()
                ->whereHas('phase', fn ($q) => $q->where('project_plan_id', $locked->id))
                ->exists();
            if ($hasShifts) {
                throw ValidationException::withMessages(['plan' => 'Project plans with generated shifts cannot be deleted.']);
            }

            $before = $locked->toArray();
            $locked->delete();
            $this->audit->handle($actor, $locked, 'project_plan.deleted', $before, null);
        });
    }
}
