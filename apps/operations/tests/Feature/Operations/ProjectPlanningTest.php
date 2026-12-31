<?php

use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Planning\Queries\ProjectPlanningQuery;
use App\Modules\Dispatch\Planning\Services\ProjectShiftReadiness;
use App\Modules\Dispatch\Planning\Services\ProjectShiftService;
use App\Modules\Dispatch\Services\DispatchV2CommandService;
use App\Modules\Dvir\Enums\DvirInspectionType;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create();
    $this->manager->assignRole(RoleName::OperationsManager->value);
    $this->asset = OperationalAsset::query()->create(['code' => 'PLAN-CR-1', 'name' => 'Site crane', 'kind' => 'crane', 'status' => AssetStatus::Available]);
    clearDispatchAsset($this->asset);
    $this->start = now()->addDays(7)->startOfDay();
});

function planningProject($test): ProjectPlan
{
    $test->actingAs($test->manager)->post('/operations/project-plans', [
        'name' => 'Three-month bridge works', 'source_reference' => 'CORE1-PROJ-100',
        'client' => 'Bridge contractor', 'site' => 'Bridge site',
    ])->assertRedirect();

    $plan = ProjectPlan::query()->sole();
    $test->post("/operations/project-plans/{$plan->id}/phases", [
        'version' => $plan->version, 'name' => 'Lifting operations', 'kind' => 'operations',
        'starts_at' => $test->start->toIso8601String(), 'ends_at' => $test->start->copy()->addMonths(3)->toIso8601String(),
        'coverage' => ['crane_operator' => 1, 'driver' => 0],
    ])->assertRedirect();

    return $plan->refresh();
}

it('reserves a crane across three months and blocks other usage', function () {
    $plan = planningProject($this);
    $phase = $plan->phases()->sole();
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}/allocations", [
        'version' => $plan->version, 'operational_asset_id' => $this->asset->id, 'kind' => 'reservation',
        'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String(), 'notes' => 'Remains on site',
    ])->assertRedirect();
    $assessment = app(OperationalAssetAvailability::class)->assess(new AssetUsageRequest(
        $this->asset->id, AssetUsageType::DispatchAssign, $this->start->toImmutable(), $this->start->copy()->addHour()->toImmutable(),
    ));
    expect($assessment->allowed())->toBeFalse();
});

it('lets the creator confirm their own baseline with no second person', function () {
    $plan = planningProject($this);
    $version = $plan->version;

    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $version])->assertRedirect()->assertSessionHasNoErrors();

    $plan->refresh();
    expect($plan->status)->toBe('approved')
        ->and($plan->version)->toBe($version + 1)
        ->and($plan->approved_version)->toBe($version + 1)
        ->and($plan->approved_by)->toBe($this->manager->id)
        ->and($plan->approved_at)->not->toBeNull()
        ->and(AuditEvent::query()->where('action', 'project_plan.confirmed')->count())->toBe(1);
});

it('refuses a stale, repeated, or empty baseline confirmation', function () {
    $plan = planningProject($this);
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->version - 1])->assertSessionHasErrors('version');
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->version])->assertSessionHasNoErrors();
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->refresh()->version])->assertSessionHasErrors('plan');

    $this->post('/operations/project-plans', ['name' => 'Empty plan', 'source_reference' => 'CORE1-PROJ-EMPTY', 'client' => 'Client', 'site' => 'Site'])->assertRedirect();
    $empty = ProjectPlan::query()->where('source_reference', 'CORE1-PROJ-EMPTY')->sole();
    $this->post("/operations/project-plans/{$empty->id}/confirm", ['version' => $empty->version])->assertSessionHasErrors('plan');
    expect($empty->refresh()->status)->toBe('draft');
});

it('returns a confirmed baseline to draft when a phase or allocation changes', function () {
    $plan = planningProject($this);
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->version])->assertSessionHasNoErrors();
    $phase = $plan->phases()->sole();

    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}/allocations", [
        'version' => $plan->refresh()->version, 'operational_asset_id' => $this->asset->id, 'kind' => 'reservation',
        'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String(),
    ])->assertSessionHasNoErrors();

    expect($plan->refresh()->status)->toBe('draft')
        ->and($plan->approved_version)->toBeNull()
        ->and($plan->approved_by)->toBeNull();
});

it('only lets users who could approve a baseline confirm one', function () {
    $plan = planningProject($this);
    $editor = User::factory()->create();
    $editor->givePermissionTo(['dispatch.view_all', 'assignments.view_all', 'dispatch.create', 'assignments.create']);

    $this->actingAs($editor)->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->version])->assertForbidden();
    expect($plan->refresh()->status)->toBe('draft');
});

it('no longer serves the baseline submit or decision routes', function () {
    $plan = planningProject($this);
    $this->post("/operations/project-plans/{$plan->id}/submit", ['version' => $plan->version])->assertNotFound();
    $this->post("/operations/project-plans/{$plan->id}/decision", ['version' => $plan->version, 'decision' => 'approved', 'reason' => 'Reviewed'])->assertNotFound();
});

it('generates a week of distinct linked shifts and prevents duplicates on retry', function () {
    $plan = planningProject($this);
    $phase = $plan->phases()->sole();
    $payload = ['version' => $plan->version, 'starts_at' => $this->start->copy()->addHours(7)->toIso8601String(), 'ends_at' => $this->start->copy()->addHours(15)->toIso8601String(), 'days' => 7];
    $url = "/operations/project-plans/{$plan->id}/phases/{$phase->id}/shifts";
    $this->post($url, $payload)->assertRedirect();
    expect(ProjectShift::query()->count())->toBe(7);
    $this->post($url, $payload)->assertSessionHasErrors('version');
    expect(ProjectShift::query()->count())->toBe(7);
});

it('denies field users the project planning mutation and data', function () {
    $field = User::factory()->create();
    $field->assignRole(RoleName::CraneOperator->value);
    $this->actingAs($field)->post('/operations/project-plans', ['name' => 'Forged'])->assertForbidden();
    // The refused write ended the operator's web session; there is no workspace to read.
    $this->actingAs($field)->get('/?view=dispatch')->assertRedirect(route('login'));
});

function planningPreparedShift($test): ProjectShift
{
    $plan = planningProject($test);
    $phase = $plan->phases()->sole();
    $phase->allocations()->create(['operational_asset_id' => $test->asset->id, 'kind' => 'reservation', 'starts_at' => $phase->starts_at, 'ends_at' => $phase->ends_at]);
    $test->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}/shifts", ['version' => $plan->version, 'starts_at' => $test->start->copy()->addHours(7)->toIso8601String(), 'ends_at' => $test->start->copy()->addHours(15)->toIso8601String(), 'days' => 1])->assertSessionHasNoErrors();
    $test->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->refresh()->version])->assertSessionHasNoErrors();
    $worker = User::factory()->create();
    $worker->assignRole(RoleName::CraneOperator->value);
    $worker->personnelCredentials()->create(['kind' => 'operator_certification', 'credential_number' => 'OP-PLAN', 'credential_type' => 'TESDA', 'status' => 'active', 'issued_at' => now()->subYear(), 'expires_at' => now()->addYear()]);
    $shift = $phase->shifts()->sole();
    $test->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", ['version' => $plan->refresh()->version, 'shift_version' => $shift->version, 'personnel' => [['user_id' => $worker->id, 'assignment_type' => 'crane_operator']], 'reason' => 'Weekly coverage'])->assertSessionHasNoErrors();

    return $shift->refresh();
}

it('allows maintenance inside its phase reservation but rejects other phase commitments', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan;
    $payload = ['version' => $plan->version, 'operational_asset_id' => $this->asset->id, 'kind' => 'maintenance', 'starts_at' => $this->start->copy()->addDays(2)->toIso8601String(), 'ends_at' => $this->start->copy()->addDays(3)->toIso8601String()];
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}/allocations", $payload)->assertSessionHasNoErrors();
    $other = $plan->phases()->create(['name' => 'Other phase', 'kind' => 'operations', 'starts_at' => $phase->starts_at, 'ends_at' => $phase->ends_at, 'coverage' => $phase->coverage]);
    $payload['version'] = $plan->refresh()->version;
    $this->post("/operations/project-plans/{$plan->id}/phases/{$other->id}/allocations", $payload)->assertSessionHasErrors('allocation');
    expect($other->allocations()->count())->toBe(0);
});

it('applies a crew change straight away on both sides of the 24-hour lock and audits locked changes', function (int $minutesBeforeLock, bool $locked) {
    $shift = planningPreparedShift($this);
    $plan = $shift->phase->plan;
    $this->travelTo($shift->job->scheduled_start->copy()->subDay()->subMinutes($minutesBeforeLock));

    $this->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", [
        'version' => $plan->version, 'shift_version' => $shift->version,
        'personnel' => [], 'reason' => 'Review operator vacancy',
    ])->assertSessionHasNoErrors();

    $lockedAudit = AuditEvent::query()->where('action', 'project_shift.locked_change_applied')->first();
    expect($shift->refresh()->pending_roster)->toBeNull()
        ->and($shift->confirmed_plan_version)->toBe($plan->refresh()->approved_version)
        ->and($shift->job->personnelAssignments()->whereNull('active_until')->count())->toBe(0)
        ->and($lockedAudit?->reason)->toBe($locked ? 'Review operator vacancy' : null)
        ->and(ApprovalRequest::query()->count())->toBe(0);
})->with([[1, false], [0, true]]);

it('requires a reason for a crew change', function () {
    $shift = planningPreparedShift($this);
    $plan = $shift->phase->plan;

    $this->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", [
        'version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [],
    ])->assertSessionHasErrors('reason');
});

it('only lets users who could approve a crew exception change a locked shift', function () {
    $shift = planningPreparedShift($this);
    $plan = $shift->phase->plan;
    $this->travelTo($shift->job->scheduled_start->copy()->subHours(2));
    $editor = User::factory()->create();
    $editor->givePermissionTo(['dispatch.view_all', 'assignments.view_all', 'dispatch.create', 'assignments.create']);

    $this->actingAs($editor)->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", [
        'version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [], 'reason' => 'Late change',
    ])->assertForbidden();
    expect($shift->job->personnelAssignments()->whereNull('active_until')->count())->toBe(1);
});

it('blocks dispatch until crews are confirmed against the current baseline', function () {
    $shift = planningPreparedShift($this);
    $job = $shift->job;
    $phase = $shift->phase;
    $plan = $phase->plan;
    $readiness = app(ProjectShiftReadiness::class);
    expect($readiness->blockers($job))->toBe([]);

    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}", ['version' => $plan->version, 'name' => 'Renamed phase', 'kind' => $phase->kind, 'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String(), 'coverage' => $phase->coverage])->assertSessionHasNoErrors();
    expect($readiness->blockers($job->refresh()))->toContain('Confirm the project baseline.');

    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->refresh()->version])->assertSessionHasNoErrors();
    expect($readiness->blockers($job->refresh()))->toBe(['Confirm crew coverage against the current baseline.']);
    $this->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->version])->assertSessionHasErrors('project_plan');
});

it('links planned dispatch detail back to coverage and disables generic assignment controls', function () {
    $shift = planningPreparedShift($this);
    $this->get('/operations/dispatch-jobs/'.$shift->dispatch_job_id)->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('project_context.name', $shift->phase->plan->name)
            ->where('project_context.phase', $shift->phase->name)
            ->where('capabilities.assign_resources', false)
            ->where('capabilities.reassign_resources', false));
});

it('rechecks maintenance conflicts at baseline confirmation', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan;
    $other = $plan->phases()->create(['name' => 'Other phase', 'kind' => 'operations', 'starts_at' => $phase->starts_at, 'ends_at' => $phase->ends_at, 'coverage' => $phase->coverage]);
    $other->allocations()->create(['operational_asset_id' => $this->asset->id, 'kind' => 'maintenance', 'starts_at' => $phase->starts_at, 'ends_at' => $phase->ends_at]);
    // Written straight to the table, so return the baseline to draft as an edit would.
    $plan->update(['status' => 'draft', 'approved_version' => null]);
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->version])
        ->assertSessionHasErrors(['plan' => 'Planned maintenance blocks this asset during the selected window.']);
    expect($plan->refresh()->status)->toBe('draft');
});

it('allows incomplete crews before activation but never applies them to an active shift', function () {
    $shift = planningPreparedShift($this);
    $plan = $shift->phase->plan;
    $url = "/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster";
    $this->post($url, ['version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [], 'reason' => 'Pending staffing'])->assertSessionHasNoErrors();
    $shift->job->update(['status' => DispatchStatus::Working]);
    $this->post($url, ['version' => $plan->refresh()->version, 'shift_version' => $shift->refresh()->version, 'personnel' => [], 'reason' => 'Remove all workers'])->assertSessionHasErrors('personnel');
});

it('shows archived shift history without breaking planning or allocation previews', function () {
    $shift = planningPreparedShift($this);
    $shift->job->update(['status' => DispatchStatus::Cancelled]);
    $shift->job->delete();
    $projection = app(ProjectPlanningQuery::class)->make($this->manager);
    expect($projection['projects'][0]['phases'][0]['shifts'][0]['archived'])->toBeTrue();
    $phase = $shift->phase;
    $allocation = $phase->allocations()->sole();
    $this->get('/operations/project-plans/'.$phase->project_plan_id.'/phases/'.$phase->id.'/allocation-preview/'.$allocation->id.'?'.http_build_query(['version' => $phase->plan->version, 'operational_asset_id' => $this->asset->id, 'kind' => 'reservation', 'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String()]))->assertOk();
});

it('projects a confirm capability and no approval fields', function () {
    $shift = planningPreparedShift($this);
    $projection = app(ProjectPlanningQuery::class)->make($this->manager);
    $project = $projection['projects'][0];
    $projectedShift = $project['phases'][0]['shifts'][0];

    expect($projection['can_confirm'])->toBeTrue()
        ->and($project)->not->toHaveKey('can_decide')
        ->and($project)->not->toHaveKey('decision_reason')
        ->and($projectedShift)->not->toHaveKey('can_decide')
        ->and($projectedShift)->not->toHaveKey('pending_roster')
        ->and($projectedShift['confirmed_plan_version'])->toBe($shift->phase->plan->approved_version);
});

it('enforces project baseline confirmation for reopened canonical attempts', function () {
    $shift = planningPreparedShift($this);
    $commands = app(DispatchV2CommandService::class);
    $attempt = $shift->job->attempts()->sole();
    $attempt = $commands->cancel($this->manager, $attempt, DispatchV2Mutation::forVersion($attempt->version, reason: 'Cancelled shift'));
    $replacement = $commands->reopen($this->manager, $attempt, DispatchV2Mutation::forVersion($attempt->version, reason: 'Replacement shift'));
    $shift->phase->plan->update(['status' => 'draft', 'approved_version' => null]);
    expect(fn () => $commands->dispatch($this->manager, $replacement, DispatchV2Mutation::forVersion($replacement->version)))
        ->toThrow(ValidationException::class, 'Confirm the project baseline.');
});

it('rejects a canonical schedule that differs from the confirmed project shift', function () {
    $shift = planningPreparedShift($this);
    $attempt = $shift->job->attempts()->sole();
    $commands = app(DispatchV2CommandService::class);
    $commands->submitPlan($this->manager, $attempt, DispatchV2Mutation::forVersion($attempt->version, reason: 'Different time', payload: ['snapshot' => ['scheduled_start' => $this->start->copy()->addMonths(4)->toIso8601String(), 'scheduled_end' => $this->start->copy()->addMonths(4)->addHours(8)->toIso8601String()]]));
    expect(fn () => $commands->dispatch($this->manager, $attempt->refresh(), DispatchV2Mutation::forVersion($attempt->version)))
        ->toThrow(ValidationException::class, 'The execution schedule differs from the confirmed project shift.');
});

it('applies an active-shift crew replacement at once when coverage stays complete', function () {
    $shift = planningPreparedShift($this);
    $job = $shift->job;
    $job->update(['status' => DispatchStatus::Working]);
    $original = $job->personnelAssignments()->whereNull('active_until')->sole();
    $replacement = User::factory()->create();
    $replacement->assignRole(RoleName::CraneOperator->value);
    $replacement->personnelCredentials()->create(['kind' => 'operator_certification', 'credential_number' => 'OP-REPLACE', 'credential_type' => 'TESDA', 'status' => 'active', 'expires_at' => now()->addYear()]);
    $plan = $shift->phase->plan;
    $this->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", ['version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [['user_id' => $replacement->id, 'assignment_type' => 'crane_operator']], 'reason' => 'Operator relief'])->assertSessionHasNoErrors();
    expect($original->refresh()->active_until)->not->toBeNull()
        ->and($job->personnelAssignments()->whereNull('active_until')->sole()->user_id)->toBe($replacement->id)
        ->and($shift->refresh()->pending_roster)->toBeNull()
        ->and(AuditEvent::query()->where('action', 'project_shift.locked_change_applied')->sole()->reason)->toBe('Operator relief');
});

it('dispatches aligned canonical resources and rejects an unconfirmed canonical crew', function (bool $reopened) {
    $shift = planningPreparedShift($this);
    if ($reopened) {
        $job = $shift->job;
        $workerId = $job->personnelAssignments()->whereNull('active_until')->sole()->user_id;
        $this->post("/operations/dispatch-jobs/{$job->id}/cancel", ['version' => $job->version, 'reason' => 'Pause'])->assertSessionHasNoErrors();
        $this->post("/operations/dispatch-jobs/{$job->id}/reopen", ['version' => $job->refresh()->version, 'reason' => 'Resume'])->assertSessionHasNoErrors();
        $plan = $shift->refresh()->phase->plan;
        $this->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", ['version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [['user_id' => $workerId, 'assignment_type' => 'crane_operator']], 'reason' => 'Reconfirmed'])->assertSessionHasNoErrors();
    }
    $attempt = $shift->job->canonicalHandoff->attempts()->latest('attempt_number')->firstOrFail();
    $executionPlan = $attempt->planVersions()->sole();
    $executionPlan->update(['status' => 'approved']);
    $workerId = $shift->job->personnelAssignments()->whereNull('active_until')->sole()->user_id;
    $offer = $attempt->offers()->where('plan_version_id', $executionPlan->id)->where('user_id', $workerId)->first()
        ?? $attempt->offers()->create(['workspace_key' => 'operations', 'plan_version_id' => $executionPlan->id, 'user_id' => $workerId, 'assignment_type' => 'crane_operator', 'status' => 'accepted', 'accepted_at' => now(), 'is_mandatory' => true]);
    if ($offer->status->value === 'offered') {
        $offer->transitionTo(DispatchAssignmentOfferStatus::Accepted, [
            'responded_at' => now(),
            'accepted_at' => now(),
        ]);
    }
    if (! $executionPlan->requirementSlots()->where('kind', 'asset')->where('operational_asset_id', $this->asset->id)->exists()) {
        $executionPlan->requirementSlots()->create(['attempt_id' => $attempt->id, 'workspace_key' => 'operations', 'kind' => 'asset', 'slot_key' => 'crane', 'assignment_type' => 'crane', 'is_mandatory' => true, 'operational_asset_id' => $this->asset->id]);
    }
    $attempt->update(['designated_lead_offer_id' => $offer->id]);
    $other = User::factory()->create();
    $offer->update(['user_id' => $other->id]);
    $commands = app(DispatchV2CommandService::class);
    expect(fn () => $commands->dispatch($this->manager, $attempt, DispatchV2Mutation::forVersion($attempt->version)))
        ->toThrow(ValidationException::class, 'The execution crew and assets must match the confirmed project shift.');
    $offer->update(['user_id' => $workerId]);
    expect($commands->dispatch($this->manager, $attempt, DispatchV2Mutation::forVersion($attempt->version))->status)->toBe(DispatchAttemptStatus::Dispatched);
})->with([false, true]);

it('checks maintenance against ordinary dispatch commitments at confirmation', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan;
    $otherAsset = OperationalAsset::query()->create(['code' => 'MAINT-CR-2', 'name' => 'Maintenance crane', 'kind' => 'crane', 'status' => AssetStatus::UnderMaintenance]);
    $payload = ['version' => $plan->version, 'operational_asset_id' => $otherAsset->id, 'kind' => 'maintenance', 'starts_at' => $this->start->copy()->addDays(2)->toIso8601String(), 'ends_at' => $this->start->copy()->addDays(3)->toIso8601String()];
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}/allocations", $payload)->assertSessionHasNoErrors();
    $otherJob = $shift->job->replicate(['reference']);
    $otherJob->fill(['reference' => 'OTHER-COMMITMENT', 'scheduled_start' => $payload['starts_at'], 'scheduled_end' => $payload['ends_at']])->save();
    $otherJob->assetAssignments()->create(['operational_asset_id' => $otherAsset->id, 'assignment_type' => 'crane', 'assigned_by' => $this->manager->id, 'active_from' => $payload['starts_at']]);
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->refresh()->version])->assertSessionHasErrors('plan');
});

it('cancels and reopens a staffed project shift using the reviewed legacy version', function () {
    $shift = planningPreparedShift($this);
    $job = $shift->job;
    $this->patch("/operations/dispatch-jobs/{$job->id}/resource-requirements", [
        'version' => $job->version,
        'resource_requirements' => ['personnel' => ['driver' => 1], 'assets' => ['truck' => 1]],
    ])->assertSessionHasErrors('resource_requirements');
    $oldVersion = $job->version;
    $workerId = $job->personnelAssignments()->whereNull('active_until')->sole()->user_id;
    expect($job->attempts()->sole()->version)->not->toBe($oldVersion);
    $this->post("/operations/dispatch-jobs/{$job->id}/cancel", ['version' => $oldVersion - 1, 'reason' => 'Stale cancellation'])->assertSessionHasErrors('version');
    expect($job->refresh()->status)->toBe(DispatchStatus::Draft);
    $this->post("/operations/dispatch-jobs/{$job->id}/cancel", ['version' => $oldVersion, 'reason' => 'Site paused'])->assertRedirect()->assertSessionHasNoErrors();
    expect($job->refresh()->status)->toBe(DispatchStatus::Cancelled)
        ->and($job->version)->toBe($oldVersion + 1)
        ->and($job->personnelAssignments()->whereNull('active_until')->count())->toBe(0)
        ->and($shift->refresh()->confirmed_plan_version)->toBeNull();
    $this->post("/operations/dispatch-jobs/{$job->id}/reopen", ['version' => $oldVersion, 'reason' => 'Stale reopening'])->assertSessionHasErrors('version');
    $this->post("/operations/dispatch-jobs/{$job->id}/reopen", ['version' => $job->version, 'reason' => 'Site resumed'])->assertRedirect()->assertSessionHasNoErrors();
    expect($job->refresh()->status)->toBe(DispatchStatus::Draft)
        ->and($job->version)->toBe($oldVersion + 2)
        ->and($job->canonicalHandoff->attempts()->count())->toBe(2)
        ->and(app(ProjectShiftReadiness::class)->blockers($job))->toContain('Confirm crew coverage against the current baseline.');
    $this->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->version])->assertSessionHasErrors('project_plan');
    $this->post("/operations/dispatch-jobs/{$job->id}/assignments", ['personnel' => [['user_id' => $workerId, 'assignment_type' => 'crane_operator']]])->assertSessionHasErrors('resources');
    $this->post("/operations/dispatch-jobs/{$job->id}/reassign", ['version' => $job->version, 'reason' => 'Bypass planning', 'personnel' => [['user_id' => $workerId, 'assignment_type' => 'crane_operator']]])->assertSessionHasErrors('resources');
    $plan = $shift->refresh()->phase->plan;
    $this->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/roster", ['version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [['user_id' => $workerId, 'assignment_type' => 'crane_operator']], 'reason' => 'Reconfirmed resumed coverage'])->assertSessionHasNoErrors();
    expect(app(ProjectShiftReadiness::class)->blockers($job->refresh()))->toBe([]);
    $this->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->version])->assertRedirect()->assertSessionHasNoErrors();
    expect($job->refresh()->status)->toBe(DispatchStatus::Dispatched);
});

it('rejects phase edits while a shift is active without invalidating its confirmed baseline', function () {
    $shift = planningPreparedShift($this);
    $shift->job->update(['status' => DispatchStatus::Dispatched]);
    $phase = $shift->phase;
    $plan = $phase->plan;
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}", ['version' => $plan->version, 'name' => 'Changed active phase', 'kind' => $phase->kind, 'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String(), 'coverage' => $phase->coverage])->assertSessionHasErrors('phase');
    expect($plan->refresh()->status)->toBe('approved')->and($phase->refresh()->name)->toBe('Lifting operations');
});

it('bounds project phase count while still permitting edits to existing phases', function () {
    $plan = planningProject($this);
    $phase = $plan->phases()->sole();
    for ($index = 1; $index < 32; $index++) {
        $plan->phases()->create(['name' => 'Phase '.$index, 'kind' => $phase->kind, 'starts_at' => $phase->starts_at, 'ends_at' => $phase->ends_at, 'coverage' => $phase->coverage]);
    }
    $payload = ['version' => $plan->version, 'name' => 'Additional phase', 'kind' => $phase->kind, 'starts_at' => $phase->starts_at->toIso8601String(), 'ends_at' => $phase->ends_at->toIso8601String(), 'coverage' => $phase->coverage];
    $this->post("/operations/project-plans/{$plan->id}/phases", $payload)->assertSessionHasErrors('phase');
    expect($plan->phases()->count())->toBe(32);
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}", $payload)->assertSessionHasNoErrors();
});

it('rejects shift generation beyond the per-project limit before creating dispatches', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan;
    $attributes = $shift->job->getAttributes();
    unset($attributes['id']);
    foreach (array_chunk(range(1, 999), 100) as $chunk) {
        DispatchJob::query()->insert(array_map(fn ($index) => [...$attributes, 'reference' => 'LIMIT-SHIFT-'.$index], $chunk));
    }
    $jobIds = DispatchJob::query()->where('reference', 'like', 'LIMIT-SHIFT-%')->pluck('id')->all();
    foreach (array_chunk($jobIds, 100) as $chunk) {
        ProjectShift::query()->insert(array_map(fn ($jobId) => ['project_phase_id' => $phase->id, 'dispatch_job_id' => $jobId], $chunk));
    }
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}/shifts", ['version' => $plan->version, 'starts_at' => $this->start->copy()->addDays(2)->toIso8601String(), 'ends_at' => $this->start->copy()->addDays(2)->addHours(8)->toIso8601String(), 'days' => 1])->assertSessionHasErrors('days');
    expect(ProjectShift::query()->count())->toBe(1000)->and(DispatchJob::query()->count())->toBe(1000);
});

it('previews affected dispatches, reservation conflicts, and draft baseline reset for a phase edit without mutating state', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan->refresh();
    $otherPlan = ProjectPlan::query()->create([
        'name' => 'Other plan', 'source_reference' => 'CORE1-OTHER',
        'client' => 'Client', 'site' => 'Site', 'created_by' => $this->manager->id,
    ]);

    $shrunkStart = $shift->job->scheduled_end->copy()->addDay();
    $response = $this->getJson('/operations/project-plans/'.$plan->id.'/phases/'.$phase->id.'/preview?'.http_build_query([
        'version' => $plan->version,
        'starts_at' => $shrunkStart->toIso8601String(),
        'ends_at' => $phase->ends_at->toIso8601String(),
        'coverage' => ['crane_operator' => 2, 'driver' => 0],
    ]))->assertOk();

    expect($response->json('affected_count'))->toBe(1)
        ->and($response->json('affected_dispatches.0.id'))->toBe($shift->job->id)
        ->and($response->json('affected_dispatches.0.reference'))->toBe($shift->job->reference)
        ->and($response->json('affected_dispatches.0.title'))->toBe($shift->job->title)
        ->and($response->json('affected_dispatches.0.status'))->toBe($shift->job->status->value)
        ->and($response->json('reservation_conflicts'))->toHaveCount(1)
        ->and($response->json('reservation_conflicts.0.reason'))->toBe('outside_phase_window')
        ->and($response->json('baseline_resets_to_draft'))->toBeTrue()
        ->and($response->json('consequence'))->toBeString()->not->toBeEmpty()
        ->and($plan->refresh()->status)->toBe('approved');

    $plan->update(['status' => 'draft', 'approved_version' => null]);
    $draftResponse = $this->getJson('/operations/project-plans/'.$plan->id.'/phases/'.$phase->id.'/preview?'.http_build_query([
        'version' => $plan->version,
        'starts_at' => $phase->starts_at->toIso8601String(),
        'ends_at' => $phase->ends_at->toIso8601String(),
    ]))->assertOk();

    expect($draftResponse->json('baseline_resets_to_draft'))->toBeFalse()
        ->and($draftResponse->json('reservation_conflicts'))->toBe([]);

    $this->getJson('/operations/project-plans/'.$otherPlan->id.'/phases/'.$phase->id.'/preview?'.http_build_query([
        'starts_at' => $phase->starts_at->toIso8601String(),
        'ends_at' => $phase->ends_at->toIso8601String(),
    ]))->assertNotFound();
});

it('forbids unauthorized users from previewing phase impact', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan;
    $viewer = User::factory()->create();
    $viewer->givePermissionTo(['dispatch.view_all', 'assignments.view_all']);

    $this->actingAs($viewer)->getJson('/operations/project-plans/'.$plan->id.'/phases/'.$phase->id.'/preview?'.http_build_query([
        'starts_at' => $phase->starts_at->toIso8601String(),
        'ends_at' => $phase->ends_at->toIso8601String(),
    ]))->assertForbidden();
});

it('records an optional change reason in the audit log when updating a phase', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan->refresh();

    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase->id}", [
        'version' => $plan->version,
        'name' => 'Extended lifting operations',
        'kind' => $phase->kind,
        'starts_at' => $phase->starts_at->toIso8601String(),
        'ends_at' => $phase->ends_at->copy()->addDays(2)->toIso8601String(),
        'coverage' => $phase->coverage,
        'change_reason' => 'Extended crane mobilization window',
    ])->assertSessionHasNoErrors();

    expect($plan->refresh()->status)->toBe('draft')
        ->and(AuditEvent::query()->where('action', 'project_phase.saved')->latest('id')->first()?->reason)->toBe('Extended crane mobilization window')
        ->and(AuditEvent::query()->where('action', 'project_plan.phase_changed')->latest('id')->first()?->reason)->toBe('Extended crane mobilization window');
});

it('creates Offered V2 offers with initial lead on shift roster confirmation so mobile operator accepts and progresses en_route', function () {
    $shift = planningPreparedShift($this);
    $job = $shift->job->refresh();
    $workerId = $job->personnelAssignments()->whereNull('active_until')->sole()->user_id;
    $worker = User::query()->findOrFail($workerId);
    $attempt = $job->canonicalHandoff->attempts()->latest('attempt_number')->firstOrFail();
    $offer = $attempt->offers()->where('user_id', $worker->id)->latest('id')->firstOrFail();

    expect($offer->status->value)->toBe('offered')
        ->and($offer->legacy_assignment_id)->not->toBeNull()
        ->and($attempt->designated_lead_offer_id)->toBe($offer->id);

    $executionPlan = $attempt->planVersions()->latest('version')->firstOrFail();
    $executionPlan->update(['status' => 'approved']);
    $job->update(['status' => DispatchStatus::Dispatched, 'activated_by' => $this->manager->id]);
    $attempt->update(['status' => DispatchAttemptStatus::Dispatched, 'activated_by' => $this->manager->id]);

    DvirInspection::query()->create([
        'user_id' => $worker->id,
        'operational_asset_id' => $this->asset->id,
        'dispatch_job_id' => $job->id,
        'inspection_type' => DvirInspectionType::PRE_TRIP->value,
        'asset_code' => $this->asset->code,
        'asset_name' => $this->asset->name,
        'inspector_name' => $worker->name,
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => true,
        'completed_at' => now()->addSecond(),
    ]);

    app('auth')->forgetGuards();
    $token = $worker->createToken('proj-mobile', ['api-token'])->plainTextToken;
    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$offer->legacy_assignment_id}/response", [
            'response' => 'accepted',
            'version' => $attempt->version,
        ])
        ->assertOk();

    $attempt->refresh();
    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'en_route',
            'version' => $attempt->version,
        ])
        ->assertOk()
        ->assertJsonPath('data.status.value', 'en_route');
    app('auth')->forgetGuards();
});

it('locks the execution attempt before the plan and the job when crew or equipment changes', function () {
    $shift = planningPreparedShift($this);
    $plan = $shift->phase->plan->refresh();
    $worker = $shift->job->personnelAssignments()->sole();
    $firstReads = static function (Closure $change): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $change();
        DB::disableQueryLog();

        return collect(DB::getQueryLog())->pluck('query')
            ->map(static fn (string $sql): ?string => preg_match('/^select .*? from "(dispatch_handoffs|dispatch_execution_attempts|dispatch_project_plans|dispatch_jobs)"/', $sql, $match) === 1 ? $match[1] : null)
            ->filter()->unique()->values()->all();
    };
    $order = ['dispatch_handoffs', 'dispatch_execution_attempts', 'dispatch_project_plans', 'dispatch_jobs'];

    expect($firstReads(fn () => app(ProjectShiftService::class)->roster($this->manager, $plan, $shift->id, [
        'version' => $plan->version,
        'shift_version' => $shift->version,
        'personnel' => [['user_id' => $worker->user_id, 'assignment_type' => 'crane_operator']],
        'reason' => 'Confirm the same crew',
    ])))->toBe($order);

    $shift->job->refresh()->update(['status' => DispatchStatus::Working]);
    $swapCrane = OperationalAsset::query()->create([
        'code' => 'PLAN-CR-ORDER',
        'name' => 'Replacement crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    clearDispatchAsset($swapCrane);
    $plan->refresh();
    $shift->refresh();

    expect($firstReads(fn () => app(ProjectShiftService::class)->swapAsset($this->manager, $plan, $shift->id, [
        'version' => $plan->version,
        'shift_version' => $shift->version,
        'old_asset_id' => $this->asset->id,
        'new_asset_id' => $swapCrane->id,
        'reason' => 'Hydraulic leak',
    ])))->toBe($order);
});

it('supports active-shift swapAsset, crew relief on a DVIR-locked shift, delete actions, and multi-phase reconfirm', function () {
    $shift = planningPreparedShift($this);
    $phase = $shift->phase;
    $plan = $phase->plan->refresh();
    $job = $shift->job->refresh();
    $job->update(['status' => DispatchStatus::Working]);

    $swapCrane = OperationalAsset::query()->create([
        'code' => 'PLAN-CR-SWAP',
        'name' => 'Replacement crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    clearDispatchAsset($swapCrane);

    // Active-shift swapAsset replaces old asset without resetting baseline.
    $this->actingAs($this->manager)->post("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/swap-asset", [
        'version' => $plan->version,
        'shift_version' => $shift->version,
        'old_asset_id' => $this->asset->id,
        'new_asset_id' => $swapCrane->id,
        'reason' => 'Hydraulic leak replacement',
    ])->assertSessionHasNoErrors();

    expect($job->assetAssignments()->whereNull('active_until')->sole()->operational_asset_id)->toBe($swapCrane->id)
        ->and($plan->refresh()->status)->toBe('approved')
        ->and(AuditEvent::query()->where('action', 'project_shift.asset_swapped')->exists())->toBeTrue();

    // Crew relief succeeds even when the shift's asset is DVIR-locked UnderMaintenance.
    $swapCrane->update(['status' => AssetStatus::UnderMaintenance]);
    $relief = User::factory()->create(['is_active' => true]);
    $relief->assignRole(RoleName::CraneOperator->value);
    $relief->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-RELIEF-LOCKED',
        'credential_type' => 'TESDA',
        'status' => 'active',
        'expires_at' => now()->addYear(),
    ]);
    $this->post("/operations/project-plans/{$plan->refresh()->id}/shifts/{$shift->id}/roster", [
        'version' => $plan->version,
        'shift_version' => $shift->refresh()->version,
        'personnel' => [['user_id' => $relief->id, 'assignment_type' => 'crane_operator']],
        'reason' => 'Crew relief while unit awaits service',
    ])->assertSessionHasNoErrors();
    expect($job->personnelAssignments()->whereNull('active_until')->sole()->user_id)->toBe($relief->id);

    // Multi-phase reconfirm succeeds when Phase 1 has an active shift using an Assigned crane.
    $swapCrane->update(['status' => AssetStatus::Assigned]);
    $this->asset->update(['status' => AssetStatus::Assigned]);
    $phase2Start = $this->start->copy()->addMonths(3)->addDay();
    $this->post("/operations/project-plans/{$plan->refresh()->id}/phases", [
        'version' => $plan->version,
        'name' => 'Phase 2 Demob',
        'kind' => 'demobilization',
        'starts_at' => $phase2Start->toIso8601String(),
        'ends_at' => $phase2Start->copy()->addDays(10)->toIso8601String(),
        'coverage' => ['crane_operator' => 1, 'driver' => 0],
    ])->assertSessionHasNoErrors();
    $phase2 = $plan->refresh()->phases()->where('name', 'Phase 2 Demob')->sole();
    // Phase 1 has an active shift assigning $swapCrane, so reconfirm ignores Assigned on Phase 1's own asset.
    $job->assetAssignments()->whereNull('active_until')->update(['operational_asset_id' => $this->asset->id]);
    $this->post("/operations/project-plans/{$plan->id}/confirm", ['version' => $plan->version])
        ->assertSessionHasNoErrors();
    expect($plan->refresh()->status)->toBe('approved');

    // Deleting a phase with shifts is blocked; deleting an empty phase & draft plan works.
    $extraAsset = OperationalAsset::query()->create(['code' => 'PLAN-DEL-1', 'name' => 'Del crane', 'kind' => 'crane', 'status' => AssetStatus::Available]);
    $this->post("/operations/project-plans/{$plan->id}/phases/{$phase2->id}/allocations", [
        'version' => $plan->version,
        'operational_asset_id' => $extraAsset->id,
        'kind' => 'reservation',
        'starts_at' => $phase2Start->toIso8601String(),
        'ends_at' => $phase2Start->copy()->addDays(2)->toIso8601String(),
    ])->assertSessionHasNoErrors();
    $alloc = $phase2->allocations()->sole();
    $this->delete("/operations/project-plans/{$plan->id}/phases/{$phase2->id}/allocations/{$alloc->id}", [
        'version' => $plan->refresh()->version,
    ])->assertSessionHasNoErrors();
    expect($phase2->allocations()->count())->toBe(0);

    $this->delete("/operations/project-plans/{$plan->id}/phases/{$phase->id}", [
        'version' => $plan->refresh()->version,
    ])->assertSessionHasErrors('phase');

    $this->delete("/operations/project-plans/{$plan->id}/phases/{$phase2->id}", [
        'version' => $plan->refresh()->version,
    ])->assertSessionHasNoErrors();
    expect($plan->phases()->whereKey($phase2->id)->exists())->toBeFalse();

    $this->delete("/operations/project-plans/{$plan->id}", [
        'version' => $plan->refresh()->version,
    ])->assertSessionHasErrors('plan');

    // Deleting a plan with no shifts succeeds.
    $this->post('/operations/project-plans', [
        'name' => 'Disposable Plan',
        'source_reference' => 'CORE1-DISP-DEL',
        'client' => 'Client',
        'site' => 'Site',
    ])->assertRedirect();
    $emptyPlan = ProjectPlan::query()->where('source_reference', 'CORE1-DISP-DEL')->sole();
    $this->delete("/operations/project-plans/{$emptyPlan->id}", ['version' => $emptyPlan->version])
        ->assertSessionHasNoErrors();
    expect(ProjectPlan::query()->whereKey($emptyPlan->id)->exists())->toBeFalse();
});

it('redirects project plan store to assign coverage, guards admin return_url, and rejects reschedule on project shifts', function () {
    $shift = planningPreparedShift($this);

    $response = $this->actingAs($this->manager)->post('/operations/project-plans', [
        'name' => 'Redirect Plan',
        'source_reference' => 'CORE1-REDIR-01',
        'client' => 'Bridge contractor',
        'site' => 'Bridge site',
    ]);
    $plan = ProjectPlan::query()->where('source_reference', 'CORE1-REDIR-01')->sole();
    $response->assertRedirect('/?view=assign&assign_tab=coverage&project='.$plan->id);

    $admin = User::factory()->create();
    $admin->assignRole(RoleName::SystemAdministrator->value);

    $this->actingAs($admin)->get('/operations/dispatch-jobs/'.$shift->dispatch_job_id)
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('project_context.return_url', null)
            ->where('capabilities.reschedule', false));

    $this->actingAs($this->manager)->patch('/operations/dispatch-jobs/'.$shift->dispatch_job_id.'/reschedule', [
        'scheduled_start' => $this->start->copy()->addDays(2)->toIso8601String(),
        'scheduled_end' => $this->start->copy()->addDays(2)->addHours(8)->toIso8601String(),
        'version' => $shift->job->version,
    ])->assertSessionHasErrors('scheduled_start');
});

it('asks for the crane type tick when a shift crew is saved, planned or running', function (DispatchStatus $status) {
    $shift = planningPreparedShift($this);
    $shift->job->update(['status' => $status]);
    $plan = $shift->phase->plan;
    $tower = User::factory()->create(['name' => 'Ramon Tower']);
    $tower->assignRole(RoleName::CraneOperator->value);
    $tower->personnelCredentials()->create(['kind' => 'operator_certification', 'credential_number' => 'OP-TOWER', 'credential_type' => 'Tower crane', 'status' => 'active', 'expires_at' => now()->addYear()]);
    $url = "/operations/project-plans/{$plan->id}/shifts/{$shift->id}";
    $payload = ['version' => $plan->version, 'shift_version' => $shift->version, 'personnel' => [['user_id' => $tower->id, 'assignment_type' => 'crane_operator']], 'reason' => 'Relief'];

    $row = collect($this->getJson("{$url}/candidates?role=crane_operator")->assertOk()->json('data'))->firstWhere('id', $tower->id);
    expect($row['eligible'])->toBeTrue()
        ->and($row['crane_certificate'])->toBe(['status' => 'mismatch', 'types' => ['tower_cranes'], 'names' => ['Tower crane']])
        ->and($row['warnings'][0]['code'])->toBe('crane_type_mismatch');

    $this->post("{$url}/roster", $payload)->assertSessionHasErrors("crane_type_confirmations.{$tower->id}.mobile_cranes");
    expect($shift->job->personnelAssignments()->whereNull('active_until')->where('user_id', $tower->id)->exists())->toBeFalse();
    $this->post("{$url}/roster", [...$payload, 'crane_type_confirmations' => [['user_id' => $tower->id, 'crane_type' => 'mobile_cranes']]])->assertSessionHasNoErrors();

    $events = AuditEvent::query()->where('action', 'dispatch.crane_type_confirmed');
    expect($events->sole()->after)->toMatchArray(['user_id' => $tower->id, 'path' => 'project_roster', 'asset_codes' => ['PLAN-CR-1']]);

    $this->post("{$url}/roster", [...$payload, 'version' => $plan->refresh()->version, 'shift_version' => $shift->refresh()->version])->assertSessionHasNoErrors();
    expect($events->count())->toBe(1);

    $projected = app(ProjectPlanningQuery::class)->make($this->manager)['projects'][0]['phases'][0];
    expect($projected['allocations'][0]['crane_type'])->toBe('mobile_cranes')
        ->and($projected['shifts'][0]['crane_types'])->toBe(['mobile_cranes'])
        ->and($projected['shifts'][0]['assets'][0]['crane_type'])->toBe('mobile_cranes')
        ->and($projected['shifts'][0]['personnel'][0]['crane_certificate']['status'])->toBe('mismatch');
})->with([DispatchStatus::Scheduled, DispatchStatus::Working]);

it('asks for the crane type tick when a running shift swaps to another kind of crane', function () {
    $shift = planningPreparedShift($this);
    $shift->job->update(['status' => DispatchStatus::Working]);
    $plan = $shift->phase->plan;
    $worker = $shift->job->personnelAssignments()->whereNull('active_until')->sole()->user;
    $worker->personnelCredentials()->update(['credential_type' => 'Mobile crane']);
    $tower = OperationalAsset::query()->create(['code' => 'PLAN-TC', 'name' => 'Tower crane', 'kind' => 'crane', 'subtype' => 'Tower', 'status' => AssetStatus::Available]);
    clearDispatchAsset($tower);
    $url = "/operations/project-plans/{$plan->id}/shifts/{$shift->id}/swap-asset";
    $payload = ['version' => $plan->version, 'shift_version' => $shift->version, 'old_asset_id' => $this->asset->id, 'new_asset_id' => $tower->id, 'reason' => 'Leak'];

    $this->post($url, $payload)->assertSessionHasErrors("crane_type_confirmations.{$worker->id}.tower_cranes");
    expect($shift->job->assetAssignments()->whereNull('active_until')->sole()->operational_asset_id)->toBe($this->asset->id);
    $this->post($url, [...$payload, 'crane_type_confirmations' => [['user_id' => $worker->id, 'crane_type' => 'tower_cranes']]])->assertSessionHasNoErrors();
    expect(AuditEvent::query()->where('action', 'dispatch.crane_type_confirmed')->sole()->after['path'])->toBe('project_swap_asset');
});
