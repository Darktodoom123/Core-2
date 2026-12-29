<?php

namespace App\Modules\Dispatch\Planning\Queries;

use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Planning\Models\ProjectAllocation;
use App\Modules\Dispatch\Planning\Models\ProjectPhase;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Planning\Services\PlanningAccess;
use App\Modules\Dispatch\Planning\Support\ShiftCraneTypes;
use App\Platform\Identity\Models\User;

final class ProjectPlanningQuery
{
    /** @return array<string, mixed>|null */
    public function make(User $actor): ?array
    {
        if (! PlanningAccess::view($actor)) {
            return null;
        }
        $pageNumber = max(1, (int) request()->query('planning_page', 1));
        $search = substr((string) request()->query('planning_search', ''), 0, 100);
        $page = ProjectPlan::query()->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('name', 'like', '%'.$search.'%')->orWhere('source_reference', 'like', '%'.$search.'%')))
            ->with(['phases.allocations.asset', 'phases.shifts.job.personnelAssignments.user.personnelCredentials:id,user_id,kind,credential_type,status,issued_at,expires_at', 'phases.shifts.job.assetAssignments.asset'])
            ->latest('id')->paginate(10, ['*'], 'planning_page', $pageNumber);
        $page->through(fn (ProjectPlan $plan) => [
            'id' => $plan->id, 'name' => $plan->name, 'source_reference' => $plan->source_reference,
            'client' => $plan->client, 'site' => $plan->site, 'status' => $plan->status, 'version' => $plan->version,
            'approved_version' => $plan->approved_version, 'approved_at' => $plan->approved_at?->toIso8601String(),
            'phases' => $plan->phases->map(fn (ProjectPhase $phase) => [
                'id' => $phase->id, 'name' => $phase->name, 'kind' => $phase->kind,
                'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String(), 'coverage' => $phase->coverage,
                'allocations' => $phase->allocations->map(fn (ProjectAllocation $a) => ['id' => $a->id, 'operational_asset_id' => $a->operational_asset_id, 'code' => $a->asset->code, 'name' => $a->asset->name, 'crane_type' => CraneTypeCheck::ofAsset($a->asset->kind, $a->asset->subtype), 'status' => $a->asset->status->value, 'kind' => $a->kind, 'starts_at' => $a->starts_at->toIso8601String(), 'ends_at' => $a->ends_at->toIso8601String(), 'notes' => $a->notes])->all(),
                'shifts' => $phase->shifts->map(fn (ProjectShift $s) => $this->shift($s, $phase))->values()->all(),
            ])->all(),
        ]);

        return ['projects' => $page->items(), 'page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'can_edit' => PlanningAccess::edit($actor), 'can_confirm' => PlanningAccess::confirm($actor), 'as_of' => now()->toIso8601String()];
    }

    /** @return array<string, mixed> */
    private function shift(ProjectShift $shift, ProjectPhase $phase): array
    {
        $job = $shift->job;
        $crew = $job->personnelAssignments->whereNull('active_until');
        $assets = $job->assetAssignments->whereNull('active_until');
        $craneTypes = ShiftCraneTypes::afterRosterSave($job, $phase->allocations);

        return [
            'id' => $shift->id, 'job_id' => $job->id, 'reference' => $job->reference, 'status' => $job->status->value,
            'starts_at' => $job->scheduled_start?->toIso8601String(), 'ends_at' => $job->scheduled_end?->toIso8601String(),
            'version' => $shift->version, 'locked' => ($job->scheduled_start?->lte(now()->addDay()) ?? true) || ! in_array($job->status->value, ['draft', 'pending_approval', 'scheduled'], true), 'archived' => $job->trashed(),
            'personnel' => $crew->map(fn ($a) => ['user_id' => $a->user_id, 'name' => $a->user->name, 'assignment_type' => $a->assignment_type, 'response' => $a->response_status->value, 'crane_certificate' => CraneTypeCheck::operatesCrane($a->assignment_type) ? CraneTypeCheck::prop($a->user->personnelCredentials, $job->scheduled_start ?? now(), $craneTypes) : null])->values()->all(),
            'assets' => $assets->map(fn ($a) => ['id' => (int) $a->operational_asset_id, 'code' => $a->asset->code, 'name' => $a->asset->name, 'crane_type' => CraneTypeCheck::ofAsset($a->asset->kind, $a->asset->subtype), 'status' => $a->asset->status->value])->values()->all(),
            'crane_types' => $craneTypes,
            'confirmed_plan_version' => $shift->confirmed_plan_version,
        ];
    }
}
