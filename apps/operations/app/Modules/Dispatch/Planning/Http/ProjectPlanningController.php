<?php

namespace App\Modules\Dispatch\Planning\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Planning\Services\PlanningAccess;
use App\Modules\Dispatch\Planning\Services\ProjectPlanService;
use App\Modules\Dispatch\Planning\Services\ProjectShiftService;
use App\Modules\Dispatch\Planning\Support\ShiftCraneTypes;
use App\Modules\HoursOfService\Queries\OpenShiftsAfterReplacement;
use App\Platform\Identity\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

final class ProjectPlanningController extends Controller
{
    public function store(PlanningRequest $request, ProjectPlanService $plans): RedirectResponse
    {
        $plan = $plans->create($request->user(), $request->validated());

        return redirect('/?view=assign&assign_tab=coverage&project='.$plan->id)->with('flash', ['tone' => 'success', 'message' => 'Project dispatch plan created. Add its phases and reservations.']);
    }

    public function phase(PlanningRequest $request, ProjectPlan $projectPlan, ProjectPlanService $plans, ?int $phase = null): RedirectResponse
    {
        $plans->savePhase($request->user(), $projectPlan, $request->validated(), $phase);

        return $this->saved('Phase saved. Confirm the updated baseline before dispatch.');
    }

    public function phasePreview(PlanningRequest $request, ProjectPlan $projectPlan, int $phase, ProjectPlanService $plans): JsonResponse
    {
        $validated = $request->validated();
        if (isset($validated['version'])) {
            $plans->assertVersion($projectPlan, (int) $validated['version']);
        }
        $model = $plans->phase($projectPlan, $phase);

        return response()->json($plans->phasePreview($model, $validated));
    }

    public function allocation(PlanningRequest $request, ProjectPlan $projectPlan, int $phase, ProjectPlanService $plans, ?int $allocation = null): RedirectResponse
    {
        $plans->saveAllocation($request->user(), $projectPlan, $phase, $request->validated(), $allocation);

        return $this->saved('Allocation saved. Confirm the updated baseline before dispatch.');
    }

    public function preview(PlanningRequest $request, ProjectPlan $projectPlan, int $phase, ProjectPlanService $plans, ?int $allocation = null): JsonResponse
    {
        $plans->assertVersion($projectPlan, (int) $request->validated('version'));
        $model = $plans->phase($projectPlan, $phase);
        if ($allocation !== null) {
            $model->allocations()->whereKey($allocation)->firstOrFail();
        }

        return response()->json($plans->allocationPreview($model, $request->validated(), $allocation));
    }

    public function confirm(PlanningRequest $request, ProjectPlan $projectPlan, ProjectPlanService $plans): RedirectResponse
    {
        $plans->confirm($request->user(), $projectPlan, (int) $request->validated('version'));

        return $this->saved('Baseline confirmed. Confirm each shift crew against it before dispatch.');
    }

    public function shifts(PlanningRequest $request, ProjectPlan $projectPlan, int $phase, ProjectShiftService $shifts): RedirectResponse
    {
        $shifts->generate($request->user(), $projectPlan, $phase, $request->validated());

        return $this->saved('Shift dispatches created. Fill the required crew coverage.');
    }

    public function roster(PlanningRequest $request, ProjectPlan $projectPlan, int $shift, ProjectShiftService $shifts, OpenShiftsAfterReplacement $openShifts): RedirectResponse
    {
        $job = ProjectShift::query()->whereRelation('phase', 'project_plan_id', $projectPlan->id)->with('job')->find($shift)?->job;
        $crewIds = $job !== null && $job->status->isPostActivation()
            ? array_values($job->personnelAssignments()->whereNull('active_until')->pluck('id')->map(static fn (mixed $id): int => (int) $id)->all())
            : [];
        $shifts->roster($request->user(), $projectPlan, $shift, $request->validated());
        // Whoever is still on the crew is left out there.
        $stillOnShift = $job === null ? [] : $openShifts->for($job, $crewIds, $request->user());

        return $this->saved('Crew change saved.', $stillOnShift === [] ? [] : ['open_shifts' => $stillOnShift]);
    }

    public function swapAsset(PlanningRequest $request, ProjectPlan $projectPlan, int $shift, ProjectShiftService $shifts): RedirectResponse
    {
        $shifts->swapAsset($request->user(), $projectPlan, $shift, $request->validated());

        return $this->saved('Unit swapped for this active shift.');
    }

    public function destroyAllocation(PlanningRequest $request, ProjectPlan $projectPlan, int $phase, int $allocation, ProjectPlanService $plans): RedirectResponse
    {
        $plans->deleteAllocation($request->user(), $projectPlan, $phase, $allocation, (int) $request->validated('version'));

        return $this->saved('Allocation removed. Confirm the updated baseline before dispatch.');
    }

    public function destroyPhase(PlanningRequest $request, ProjectPlan $projectPlan, int $phase, ProjectPlanService $plans): RedirectResponse
    {
        $plans->deletePhase($request->user(), $projectPlan, $phase, (int) $request->validated('version'));

        return $this->saved('Phase removed. Confirm the updated baseline before dispatch.');
    }

    public function destroyPlan(PlanningRequest $request, ProjectPlan $projectPlan, ProjectPlanService $plans): RedirectResponse
    {
        $plans->deletePlan($request->user(), $projectPlan, (int) $request->validated('version'));

        return $this->saved('Project dispatch plan deleted.');
    }

    public function candidates(Request $request, ProjectPlan $projectPlan, int $shift, DispatchResourceEligibility $eligibility): JsonResponse
    {
        abort_unless(PlanningAccess::view($request->user()), 403);
        $validated = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'role' => ['required', 'in:driver,crane_operator'], 'page' => ['sometimes', 'integer', 'min:1']]);
        $model = ProjectShift::query()->whereHas('phase', fn ($q) => $q->where('project_plan_id', $projectPlan->id))->with(['job', 'phase.allocations.asset'])->findOrFail($shift);
        $craneTypes = ShiftCraneTypes::afterRosterSave($model->job, $model->phase->allocations);
        $role = $validated['role'];
        $page = User::query()->role($role === 'driver' ? 'crane_operator' : $role)
            ->when($validated['search'] ?? null, function ($q, string $search): void {
                $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
                $q->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]);
            })
            ->with([
                'roles',
                'personnelProfile',
                'personnelCredentials',
                'dispatchAssignments' => fn ($q) => $q
                    ->whereNull('active_until')
                    ->whereHas('job', fn ($jobQuery) => $jobQuery->whereNotIn('status', [
                        DispatchStatus::Completed->value,
                        DispatchStatus::Cancelled->value,
                    ]))
                    ->with('job:id,reference,status,scheduled_start,scheduled_end'),
                'rentalOperatorAssignments' => fn ($q) => $q
                    ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', $model->job->scheduled_start ?? now()))
                    ->with('reservation:id,reference,status,dispatch_job_id'),
            ])
            ->orderBy('name')->paginate(25);
        $page->through(function (User $user) use ($role, $model, $eligibility, $craneTypes) {
            $assessment = $eligibility->personnel($user, $role, $model->job, true);

            return ['id' => $user->id, 'name' => $user->name, 'role' => $role, 'eligible' => $assessment['eligible'], 'reasons' => $assessment['reasons'], 'credential' => $assessment['credential'], ...CraneTypeCheck::row($user, $role, $model->job, $craneTypes), 'commitments' => $user->dispatchAssignments->filter(fn (DispatchPersonnelAssignment $a): bool => $a->job->scheduled_end?->gt(now()) === true)->map(fn ($a) => ['start' => $a->job->scheduled_start?->toIso8601String(), 'end' => $a->job->scheduled_end?->toIso8601String(), 'reference' => $a->job->reference])->values()->all()];
        });

        return response()->json($page);
    }

    /** @param  array<string, mixed>  $more */
    private function saved(string $message, array $more = []): RedirectResponse
    {
        return back()->with('flash', ['tone' => 'success', 'message' => $message, ...$more]);
    }
}
