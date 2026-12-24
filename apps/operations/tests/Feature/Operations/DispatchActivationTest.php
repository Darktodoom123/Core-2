<?php

use App\Modules\Dispatch\Enums\ApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function activationUser(RoleName $role, string $name): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

function activationJob(
    User $creator,
    string $reference,
    DispatchPriority $priority = DispatchPriority::Routine,
    int $version = 1,
): DispatchJob {
    return DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Core Test Client',
        'title' => 'Dispatch activation',
        'site' => 'Pasig City',
        'site_notes' => 'Review access and lifting conditions.',
        'scheduled_start' => now()->addDays(2)->startOfHour(),
        'scheduled_end' => now()->addDays(2)->startOfHour()->addHours(4),
        'priority' => $priority,
        'status' => DispatchStatus::Draft,
        'created_by' => $creator->id,
        'version' => $version,
    ]);
}

/** @return array{driver: User, asset: OperationalAsset} */
function activationResources(string $suffix): array
{
    $driver = activationUser(RoleName::CraneOperator, "Driver {$suffix}");
    $driver->personnelCredentials()->create([
        'kind' => 'driver_license',
        'credential_number' => "DL-{$suffix}",
        'credential_type' => 'professional',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
        'status' => 'active',
    ]);
    $asset = OperationalAsset::query()->create([
        'code' => "TR-{$suffix}",
        'name' => "Truck {$suffix}",
        'kind' => 'truck',
        'status' => AssetStatus::ReadyForService,
    ]);
    clearDispatchAsset($asset);

    return ['driver' => $driver, 'asset' => $asset];
}

/** @return array{driver: User, asset: OperationalAsset} */
function assignActivationResources(DispatchJob $job, User $manager, string $suffix): array
{
    $resources = activationResources($suffix);
    $job->personnelAssignments()->create([
        'user_id' => $resources['driver']->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'active_from' => $job->scheduled_start,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $resources['asset']->id,
        'assignment_type' => 'truck',
        'assigned_by' => $manager->id,
        'active_from' => $job->scheduled_start,
    ]);

    return $resources;
}

function retiredApprovalRecord(DispatchJob $job, User $requester, string $kind, ApprovalStatus $status): ApprovalRequest
{
    return ApprovalRequest::query()->create([
        'subject_type' => (new DispatchJob)->getMorphClass(),
        'subject_id' => $job->id,
        'kind' => $kind,
        'requested_changes' => [],
        'status' => $status,
        'requested_by' => $requester->id,
    ]);
}

it('saves an assignment without requesting approval and then activates it', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Saving Manager');
    $job = activationJob($manager, 'CON-6001', DispatchPriority::Priority);
    $resources = activationResources('6001');

    $this->actingAs($manager)
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $resources['driver']->id, 'assignment_type' => 'driver']],
            'assets' => [['operational_asset_id' => $resources['asset']->id, 'assignment_type' => 'truck']],
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}");

    expect(ApprovalRequest::query()->count())->toBe(0);
    $version = $job->refresh()->version;

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('dispatch-detail')
            ->where('capabilities.activate', true)
            ->where('activation.ready', true)
            ->has('activation.blockers', 0)
            ->missing('activation.approval_required')
            ->missing('activation.approval_status')
            ->missing('activation.can_decide_approval')
        );

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $version])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Dispatch CON-6001 was activated.',
        ]);

    expect($job->refresh())
        ->status->toBe(DispatchStatus::Dispatched)
        ->version->toBe($version + 1)
        ->activated_by->toBe($manager->id)
        ->and(ApprovalRequest::query()->count())->toBe(0);

    $events = AuditEvent::query()
        ->where('subject_type', (new DispatchJob)->getMorphClass())
        ->where('subject_id', $job->id)
        ->whereIn('action', ['dispatch.activation_attempted', 'dispatch.activated'])
        ->orderBy('id')
        ->get();

    expect($events->pluck('action')->all())->toBe(['dispatch.activation_attempted', 'dispatch.activated'])
        ->and($events->first()->actor_id)->toBe($manager->id)
        ->and($events->last()->after)->toBe([
            'status' => DispatchStatus::Dispatched->value,
            'version' => $version + 1,
        ]);
});

it('activates every priority without an approval', function (string $priority, string $reference) {
    $manager = activationUser(RoleName::OperationsManager, "Manager {$reference}");
    $job = activationJob($manager, $reference, DispatchPriority::from($priority));
    assignActivationResources($job, $manager, $reference);

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasNoErrors();

    expect($job->refresh()->status)->toBe(DispatchStatus::Dispatched);
})->with([
    'routine' => [DispatchPriority::Routine->value, 'CON-6100'],
    'priority' => [DispatchPriority::Priority->value, 'CON-6101'],
    'emergency' => [DispatchPriority::Emergency->value, 'CON-6102'],
]);

it('ignores approval records left from before the approval step was retired', function (string $kind, ApprovalStatus $status) {
    $manager = activationUser(RoleName::OperationsManager, 'Legacy Manager');
    $job = activationJob($manager, 'CON-6150', DispatchPriority::Emergency);
    assignActivationResources($job, $manager, '6150');
    retiredApprovalRecord($job, $manager, $kind, $status);

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertInertia(fn (Assert $page) => $page
            ->where('activation.ready', true)
            ->has('activation.blockers', 0));

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertSessionHasNoErrors();

    expect($job->refresh()->status)->toBe(DispatchStatus::Dispatched);
})->with([
    'pending assignment request' => ['assignment_override', ApprovalStatus::Pending],
    'rejected assignment request' => ['assignment_override', ApprovalStatus::Rejected],
    'pending activation request' => ['dispatch_activation', ApprovalStatus::Pending],
]);

it('does not open an approval request when requirements change on a previously approved job', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Requirements Manager');
    $job = activationJob($manager, 'CON-6160');
    retiredApprovalRecord($job, $manager, 'dispatch_activation', ApprovalStatus::Approved);

    $this->actingAs($manager)
        ->patch("/operations/dispatch-jobs/{$job->id}/resource-requirements", [
            'version' => 1,
            'resource_requirements' => ['personnel' => ['driver' => 2], 'assets' => ['truck' => 1]],
        ])
        ->assertSessionHasNoErrors();

    expect($job->refresh()->version)->toBe(2)
        ->and(ApprovalRequest::query()->count())->toBe(1)
        ->and(ApprovalRequest::query()->where('status', ApprovalStatus::Pending->value)->count())->toBe(0);
});

it('prevents activation without both active personnel and asset assignments', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Assignment Manager');
    $resources = activationResources('6002');
    $personnelOnly = activationJob($manager, 'CON-6002');
    $personnelOnly->personnelAssignments()->create([
        'user_id' => $resources['driver']->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'active_from' => $personnelOnly->scheduled_start,
    ]);

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$personnelOnly->id}")
        ->post("/operations/dispatch-jobs/{$personnelOnly->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$personnelOnly->id}")
        ->assertSessionHasErrors('assets');

    $assetOnly = activationJob($manager, 'CON-6003');
    $assetOnly->assetAssignments()->create([
        'operational_asset_id' => $resources['asset']->id,
        'assignment_type' => 'truck',
        'assigned_by' => $manager->id,
        'active_from' => $assetOnly->scheduled_start,
    ]);

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$assetOnly->id}")
        ->post("/operations/dispatch-jobs/{$assetOnly->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$assetOnly->id}")
        ->assertSessionHasErrors('personnel');

    expect($personnelOnly->refresh()->status)->toBe(DispatchStatus::Draft)
        ->and($assetOnly->refresh()->status)->toBe(DispatchStatus::Draft)
        ->and(AuditEvent::query()->where('action', 'dispatch.activation_attempted')->count())->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.activated')->count())->toBe(0);
});

it('keeps blocking activation while assigned equipment has maintenance due before the work ends', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Maintenance Manager');
    $job = activationJob($manager, 'CON-6170');
    $resources = assignActivationResources($job, $manager, '6170');
    MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $resources['asset']->id,
        'status' => 'released',
        'defect' => 'Preventive maintenance service',
        'dispatch_blocking' => false,
        'released_at' => now()->subDay(),
        'next_due_at' => $job->scheduled_start->copy()->addHour(),
    ]);

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertInertia(fn (Assert $page) => $page->where('activation.ready', false));

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertSessionHasErrors('assets');

    expect(session('errors')->first('assets'))->toContain('TR-6170')
        ->and($job->refresh()->status)->toBe(DispatchStatus::Draft);
});

it('shows a missing workshop inspection as an activation blocker before the manager clicks activate', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Readiness Manager');
    $job = activationJob($manager, 'CON-6180');
    $resources = assignActivationResources($job, $manager, '6180');
    $resources['asset']->inspections()->delete();

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertInertia(fn (Assert $page) => $page
            ->where('activation.ready', false)
            ->where('activation.blockers.0', fn (string $blocker) => str_contains($blocker, 'TR-6180')
                && str_contains($blocker, 'workshop inspection')));

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertSessionHasErrors('assets');
});

it('forbids activation without dispatch permissions while auditing the attempt', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Authorized Manager');
    // A web user with no dispatch permissions; operators never reach these routes.
    $outsider = User::factory()->create(['name' => 'Unauthorized User']);
    $job = activationJob($manager, 'CON-6501', DispatchPriority::Priority);
    assignActivationResources($job, $manager, '6501');

    $this->actingAs($outsider)
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertForbidden();

    expect($job->refresh()->status)->toBe(DispatchStatus::Draft);

    $attempt = AuditEvent::query()->where('action', 'dispatch.activation_attempted')->sole();
    expect($attempt->actor_id)->toBe($outsider->id)
        ->and($attempt->after)->toBe(['requested_version' => 1]);
});

it('requires activation capability and dispatch visibility for activation', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Visibility Manager');
    $activator = User::factory()->create(['name' => 'Unscoped Activator']);
    $activator->givePermissionTo(PermissionName::DispatchActivate->value);
    $job = activationJob($manager, 'CON-6502');
    assignActivationResources($job, $manager, '6502');

    $this->actingAs($activator)
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertForbidden();

    expect($job->refresh()->status)->toBe(DispatchStatus::Draft);
});

it('rejects a stale activation version with a refresh and review error and audits the attempt', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Stale Manager');
    $job = activationJob($manager, 'CON-6601', DispatchPriority::Routine, version: 2);
    assignActivationResources($job, $manager, '6601');

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasErrors([
            'version' => 'This dispatch changed on another device. Refresh and review it again.',
        ]);

    expect($job->refresh())
        ->status->toBe(DispatchStatus::Draft)
        ->version->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.activation_attempted')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'dispatch.activated')->count())->toBe(0);
});

it('revalidates changed asset safety at activation time and audits the blocked attempt', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Safety Manager');
    $technician = activationUser(RoleName::OperationsManager, 'Safety Technician');
    $statusJob = activationJob($manager, 'CON-6701');
    $statusResources = assignActivationResources($statusJob, $manager, '6701');
    $statusResources['asset']->update(['status' => AssetStatus::UnderMaintenance]);

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$statusJob->id}")
        ->post("/operations/dispatch-jobs/{$statusJob->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$statusJob->id}")
        ->assertSessionHasErrors('assets');

    expect(session('errors')->first('assets'))->toContain('TR-6701')
        ->and($statusJob->refresh()->status)->toBe(DispatchStatus::Draft);

    $maintenanceJob = activationJob($manager, 'CON-6702');
    $maintenanceResources = assignActivationResources($maintenanceJob, $manager, '6702');
    $maintenanceResources['asset']->maintenanceWorkOrders()->create([
        'technician_id' => $technician->id,
        'status' => AssetStatus::UnderMaintenance->value,
        'defect' => 'Hydraulic leak discovered after assignment.',
        'dispatch_blocking' => true,
    ]);

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$maintenanceJob->id}")
        ->post("/operations/dispatch-jobs/{$maintenanceJob->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$maintenanceJob->id}")
        ->assertSessionHasErrors('assets');

    expect(session('errors')->first('assets'))->toContain('TR-6702')
        ->and($maintenanceJob->refresh()->status)->toBe(DispatchStatus::Draft)
        ->and(AuditEvent::query()->where('action', 'dispatch.activation_attempted')->count())->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.activated')->count())->toBe(0);
});

it('revalidates assigned personnel eligibility at activation time', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Personnel Safety Manager');
    $job = activationJob($manager, 'CON-6703');
    $resources = assignActivationResources($job, $manager, '6703');
    $resources['driver']->forceFill(['is_active' => false])->save();

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertInertia(fn (Assert $page) => $page
            ->where('activation.ready', false)
            ->where('activation.blockers.0', 'Driver 6703 is no longer eligible: Account is Inactive.'));

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasErrors('personnel');

    expect(session('errors')->first('personnel'))->toContain('Inactive')
        ->and($job->refresh()->status)->toBe(DispatchStatus::Draft)
        ->and(AuditEvent::query()->where('action', 'dispatch.activation_attempted')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'dispatch.activated')->count())->toBe(0);
});

it('leaves retired approval kinds out of the pending approval feed and badge', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Feed Manager');
    $job = activationJob($manager, 'CON-6801', DispatchPriority::Emergency);
    assignActivationResources($job, $manager, '6801');
    retiredApprovalRecord($job, $manager, 'assignment_override', ApprovalStatus::Pending);
    retiredApprovalRecord($job, $manager, 'dispatch_activation', ApprovalStatus::Pending);
    retiredApprovalRecord($job, $manager, 'reassignment_override', ApprovalStatus::Pending);

    $this->actingAs($manager)
        ->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('workspace')
            ->where('badges.pending_approvals', 1)
            ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
                ->has('approvals', 1)
                ->where('approvals.0.kind', 'reassignment_override')
                ->where('approvals.0.subject.reference', 'CON-6801')
            )
        );
});

it('does not expose pending reassignment approvals outside the reviewer visibility scope', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Scoped Approval Requester');
    $reviewer = User::factory()->create(['name' => 'Assignment Reviewer Without Dispatch Visibility']);
    $reviewer->givePermissionTo(PermissionName::AssignmentsApprove->value);
    $job = activationJob($manager, 'CON-6804', DispatchPriority::Priority);
    retiredApprovalRecord($job, $manager, 'reassignment_override', ApprovalStatus::Pending);

    $this->actingAs($reviewer)
        ->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section->has('approvals', 0)));
});

it('requires a reason for every approval decision', function (string $status) {
    $manager = activationUser(RoleName::OperationsManager, "Reason Manager {$status}");
    $job = activationJob($manager, "CON-63{$status}", DispatchPriority::Priority);
    $approval = retiredApprovalRecord($job, $manager, 'reassignment_override', ApprovalStatus::Pending);

    $this->actingAs($manager)
        ->from('/')
        ->post("/operations/approval-requests/{$approval->id}/decision", [
            'status' => $status,
            'reason' => '   ',
        ])
        ->assertRedirect('/')
        ->assertSessionHasErrors('reason');

    expect($approval->refresh()->status)->toBe(ApprovalStatus::Pending)
        ->and(AuditEvent::query()->where('action', 'approval.decided')->count())->toBe(0);
})->with([
    ApprovalStatus::Approved->value,
    ApprovalStatus::Rejected->value,
]);

it('forbids approval decisions by users without dispatch permissions', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Requesting Manager');
    $outsider = User::factory()->create(['name' => 'Unauthorized Decider']);
    $job = activationJob($manager, 'CON-6505', DispatchPriority::Priority);
    $approval = retiredApprovalRecord($job, $manager, 'reassignment_override', ApprovalStatus::Pending);

    $this->actingAs($outsider)
        ->post("/operations/approval-requests/{$approval->id}/decision", [
            'status' => ApprovalStatus::Rejected->value,
            'reason' => 'I should not be able to decide this.',
        ])
        ->assertForbidden();

    expect($approval->refresh()->status)->toBe(ApprovalStatus::Pending);
});

it('lets operations managers and administrators decide their own reassignment requests', function (RoleName $role) {
    $requester = activationUser($role, 'Self Decider');
    $job = activationJob($requester, 'CON-6503', DispatchPriority::Priority);
    $approval = retiredApprovalRecord($job, $requester, 'reassignment_override', ApprovalStatus::Pending);

    $this->actingAs($requester)
        ->post("/operations/approval-requests/{$approval->id}/decision", [
            'status' => ApprovalStatus::Rejected->value,
            'reason' => 'Withdrawn: the original crew can cover the shift.',
        ])
        ->assertRedirect('/')
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Approval request was rejected.',
        ]);

    expect($approval->refresh()->status)->toBe(ApprovalStatus::Rejected)
        ->and($approval->decided_by)->toBe($requester->id);
})->with([
    'operations manager' => [RoleName::OperationsManager],
    'system administrator' => [RoleName::SystemAdministrator],
]);

it('updates the linked execution attempt atomically on standard ActivateDispatchJob and auto-closes approvals on emergency abort', function () {
    $manager = activationUser(RoleName::OperationsManager, 'Atomic Standard Manager');
    $admin = activationUser(RoleName::SystemAdministrator, 'Abort Admin');
    $job = activationJob($manager, 'CON-ATOMIC-1', DispatchPriority::Routine);
    $job->update(['resource_requirements' => ['personnel' => ['driver' => 1], 'assets' => ['truck' => 1]]]);
    assignActivationResources($job, $manager, 'atomic1');

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'manual',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $manager->id,
        'compatibility_state' => 'v2_command',
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $job->id,
        'status' => DispatchAttemptStatus::Draft,
        'scheduled_start' => $job->scheduled_start,
        'scheduled_end' => $job->scheduled_end,
        'version' => 1,
        'created_by' => $manager->id,
    ]);

    $this->actingAs($manager)
        ->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->version])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasNoErrors();

    expect($job->fresh()->status)->toBe(DispatchStatus::Dispatched)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Dispatched)
        ->and($attempt->fresh()->activated_by)->toBe($manager->id)
        ->and($attempt->fresh()->version)->toBe(2);

    $pending = retiredApprovalRecord($job->fresh(), $manager, 'reassignment_override', ApprovalStatus::Pending);

    $this->actingAs($admin)
        ->postJson("/operations/admin/dispatch-jobs/{$job->id}/emergency-abort", [
            'reason' => 'Emergency weather halt',
        ])
        ->assertOk();

    expect($pending->fresh()->status)->toBe(ApprovalStatus::Rejected)
        ->and(AuditEvent::query()->where('action', 'approval.auto_closed')->where('subject_id', $pending->id)->exists())->toBeTrue();
});

it('makes an open AI suggestion stale when the dispatch is activated', function (): void {
    $manager = activationUser(RoleName::OperationsManager, 'Advice manager');
    $job = activationJob($manager, 'DSP-ADVICE');
    assignActivationResources($job, $manager, 'ADVICE');
    $advice = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'requested_by' => $manager->id,
        'purpose' => 'dispatch_assignment', 'context_hash' => 'hash', 'input_references' => [], 'recommendation' => [],
        'conflicts' => [], 'model' => 'gpt-6-luna', 'status' => 'pending_review',
        'generated_at' => now(), 'expires_at' => now()->addMinutes(15), 'purge_at' => now()->addDays(90),
    ]);

    $this->actingAs($manager)->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])->assertSessionHasNoErrors();

    expect($job->fresh()->status)->toBe(DispatchStatus::Dispatched)
        ->and($advice->fresh()->status->value)->toBe('stale');
});
