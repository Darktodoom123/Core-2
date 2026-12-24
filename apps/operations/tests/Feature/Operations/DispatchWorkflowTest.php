<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Actions\TransitionDispatchJob;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);
beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function operationsUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function workflowDispatchJob(
    User $creator,
    string $reference,
    DispatchPriority $priority = DispatchPriority::Routine,
): DispatchJob {
    return DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Core Test Client',
        'title' => 'Resource assignment test',
        'site' => 'Pasig City',
        'scheduled_start' => now()->addDays(2)->startOfHour(),
        'scheduled_end' => now()->addDays(2)->startOfHour()->addHours(4),
        'priority' => $priority,
        'status' => DispatchStatus::Draft,
        'created_by' => $creator->id,
    ]);
}

function addWorkflowCredential(User $user, string $kind): void
{
    $user->personnelCredentials()->create([
        'kind' => $kind,
        'credential_number' => strtoupper($kind).'-'.$user->id,
        'credential_type' => 'professional',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
        'status' => 'active',
    ]);
}

it('lets a dispatcher create and assign a routine dispatch while preserving assigned-only scope', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    $driver->personnelCredentials()->create(['kind' => 'driver_license', 'credential_number' => 'DL-1001', 'credential_type' => 'professional', 'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(), 'status' => 'active']);
    $other = operationsUser(RoleName::CraneOperator);
    $asset = OperationalAsset::query()->create(['code' => 'TR-01', 'name' => 'Truck 01', 'kind' => 'truck', 'status' => AssetStatus::Available]);
    clearDispatchAsset($asset);
    $this->actingAs($dispatcher)->post('/operations/dispatch-jobs', ['reference' => 'CON-1001', 'client' => 'Arcwell', 'title' => 'HVAC lift', 'site' => 'Quezon City', 'scheduled_start' => now()->addDay(), 'scheduled_end' => now()->addDay()->addHours(4), 'priority' => DispatchPriority::Routine->value, 'requirements' => []])->assertRedirect('/');
    $jobId = DispatchJob::query()->where('reference', 'CON-1001')->sole()->id;
    $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$jobId}")
        ->post("/operations/dispatch-jobs/{$jobId}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
            'assets' => [['operational_asset_id' => $asset->id, 'assignment_type' => 'truck']],
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$jobId}")
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Resources were assigned to CON-1001.',
        ]);
    // The assigned operator follows the job in the field app, never on the web.
    $this->actingAs($driver)->getJson("/operations/dispatch-jobs/{$jobId}")->assertForbidden();
    $this->actingAs($other)->getJson("/operations/dispatch-jobs/{$jobId}")->assertForbidden();
});

it('assigns every supported personnel and asset type atomically and records the audit event', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    $operator = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    addWorkflowCredential($operator, 'operator_certification');
    $job = workflowDispatchJob($dispatcher, 'CON-1101');
    $truck = OperationalAsset::query()->create(['code' => 'TR-1101', 'name' => 'Truck 1101', 'kind' => 'truck', 'status' => AssetStatus::Available]);
    $crane = OperationalAsset::query()->create(['code' => 'CR-1101', 'name' => 'Crane 1101', 'kind' => 'crane', 'status' => AssetStatus::ReadyForService]);
    $equipment = OperationalAsset::query()->create(['code' => 'EQ-1101', 'name' => 'Rigging Kit', 'kind' => 'equipment', 'status' => AssetStatus::Available]);
    clearDispatchAsset($truck);
    clearDispatchAsset($crane);
    clearDispatchAsset($equipment);

    $this->actingAs($dispatcher)
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [
                ['user_id' => $driver->id, 'assignment_type' => 'driver'],
                ['user_id' => $operator->id, 'assignment_type' => 'crane_operator'],
            ],
            'assets' => [
                ['operational_asset_id' => $truck->id, 'assignment_type' => 'truck'],
                ['operational_asset_id' => $crane->id, 'assignment_type' => 'crane'],
                ['operational_asset_id' => $equipment->id, 'assignment_type' => 'equipment'],
            ],
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}");

    expect($job->personnelAssignments()->pluck('assignment_type')->sort()->values()->all())
        ->toBe(['crane_operator', 'driver'])
        ->and($job->assetAssignments()->pluck('assignment_type')->sort()->values()->all())
        ->toBe(['crane', 'equipment', 'truck']);

    $audit = AuditEvent::query()
        ->where('subject_type', (new DispatchJob)->getMorphClass())
        ->where('subject_id', $job->id)
        ->where('action', 'dispatch.resources_assigned')
        ->sole();

    expect($audit->actor_id)->toBe($dispatcher->id)
        ->and($audit->after['personnel'])->toHaveCount(2)
        ->and($audit->after['assets'])->toHaveCount(3);
});

it('saves priority resource assignments without requesting approval', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    $job = workflowDispatchJob($dispatcher, 'CON-1151', DispatchPriority::Priority);

    $this->actingAs($dispatcher)
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}");

    expect($job->approvals()->exists())->toBeFalse()
        ->and($job->personnelAssignments()->where('user_id', $driver->id)->exists())->toBeTrue();
});

it('rolls back assignments when audit persistence fails', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    $job = workflowDispatchJob($dispatcher, 'CON-1152', DispatchPriority::Priority);

    DB::unprepared(<<<'SQL'
        CREATE TRIGGER fail_assignment_audit
        BEFORE INSERT ON audit_events
        WHEN NEW.action = 'dispatch.resources_assigned'
        BEGIN
            SELECT RAISE(ABORT, 'forced assignment audit failure');
        END
        SQL);

    $this->actingAs($dispatcher)
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
        ])
        ->assertServerError();

    expect($job->personnelAssignments()->count())->toBe(0)
        ->and($job->approvals()->count())->toBe(0)
        ->and(AuditEvent::query()->where('subject_id', $job->id)->count())->toBe(0);
});

it('forbids a user with assignment permission but without job visibility', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    $driver->givePermissionTo(PermissionName::AssignmentsCreate->value);
    addWorkflowCredential($driver, 'driver_license');
    $job = workflowDispatchJob($dispatcher, 'CON-1201');

    $this->actingAs($driver)
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
        ])
        ->assertForbidden();

    expect(DispatchPersonnelAssignment::query()->count())->toBe(0)
        ->and(AuditEvent::query()->where('action', 'dispatch.resources_assigned')->count())->toBe(0);
});

it('rejects drivers with an expired credential at the dispatch schedule', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    $driver->personnelCredentials()->create([
        'kind' => 'driver_license',
        'credential_number' => 'DL-EXPIRED',
        'credential_type' => 'professional',
        'issued_at' => now()->subYears(2),
        'expires_at' => now()->subDay(),
        'status' => 'active',
    ]);
    $job = workflowDispatchJob($dispatcher, 'CON-1301');

    $response = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
        ]);

    $response->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasErrors('personnel');
    expect(session('errors')->first('personnel'))->toContain('expired');
    expect(DispatchPersonnelAssignment::query()->count())->toBe(0);
});

it('rejects crane operators with a missing credential', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $operator = operationsUser(RoleName::CraneOperator);
    $job = workflowDispatchJob($dispatcher, 'CON-1302');

    $response = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $operator->id, 'assignment_type' => 'crane_operator']],
        ]);

    $response->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasErrors('personnel');
    expect(session('errors')->first('personnel'))->toContain('missing');
    expect(DispatchPersonnelAssignment::query()->count())->toBe(0);
});

it('rejects unavailable, suspended, and role-mismatched personnel', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $unavailableDriver = operationsUser(RoleName::CraneOperator);
    $unavailableDriver->personnelProfile()->create(['availability_status' => 'on_leave']);
    addWorkflowCredential($unavailableDriver, 'driver_license');
    $suspendedDriver = operationsUser(RoleName::CraneOperator);
    $suspendedDriver->forceFill(['suspended_at' => now()])->save();
    addWorkflowCredential($suspendedDriver, 'driver_license');
    $admin = operationsUser(RoleName::SystemAdministrator);
    addWorkflowCredential($admin, 'driver_license');
    $job = workflowDispatchJob($dispatcher, 'CON-1401');

    foreach ([
        [$unavailableDriver, 'driver', 'leave'],
        [$suspendedDriver, 'driver', 'suspended'],
        [$admin, 'driver', 'role'],
    ] as [$person, $assignmentType, $expectedConflict]) {
        $response = $this->actingAs($dispatcher)
            ->from("/operations/dispatch-jobs/{$job->id}")
            ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
                'personnel' => [['user_id' => $person->id, 'assignment_type' => $assignmentType]],
            ]);

        $response->assertSessionHasErrors('personnel');
        expect(strtolower(session('errors')->first('personnel')))->toContain($expectedConflict);
    }

    expect(DispatchPersonnelAssignment::query()->count())->toBe(0);
});

it('rejects blocking maintenance and mismatched asset kinds', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $job = workflowDispatchJob($dispatcher, 'CON-1501');
    $blockedCrane = OperationalAsset::query()->create(['code' => 'CR-1501', 'name' => 'Blocked crane', 'kind' => 'crane', 'status' => AssetStatus::Available]);
    $blockedCrane->maintenanceWorkOrders()->create([
        'technician_id' => operationsUser(RoleName::OperationsManager)->id,
        'status' => 'open',
        'defect' => 'Boom inspection required',
        'dispatch_blocking' => true,
    ]);
    $truck = OperationalAsset::query()->create(['code' => 'TR-1501', 'name' => 'Truck', 'kind' => 'truck', 'status' => AssetStatus::Available]);

    $maintenanceResponse = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'assets' => [['operational_asset_id' => $blockedCrane->id, 'assignment_type' => 'crane']],
        ]);
    $maintenanceResponse->assertSessionHasErrors('assets');
    expect(strtolower(session('errors')->first('assets')))->toContain('maintenance');

    $kindResponse = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'assets' => [['operational_asset_id' => $truck->id, 'assignment_type' => 'crane']],
        ]);
    $kindResponse->assertSessionHasErrors('assets');
    expect(strtolower(session('errors')->first('assets')))->toContain('kind');

    expect(DispatchAssetAssignment::query()->count())->toBe(0);
});

it('rejects overlapping personnel and asset schedules', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    $truck = OperationalAsset::query()->create(['code' => 'TR-1601', 'name' => 'Truck', 'kind' => 'truck', 'status' => AssetStatus::Available]);
    $existingJob = workflowDispatchJob($dispatcher, 'CON-1600');
    $targetJob = workflowDispatchJob($dispatcher, 'CON-1601');
    $existingJob->personnelAssignments()->create([
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => $existingJob->scheduled_start,
    ]);
    $existingJob->assetAssignments()->create([
        'operational_asset_id' => $truck->id,
        'assignment_type' => 'truck',
        'assigned_by' => $dispatcher->id,
        'active_from' => $existingJob->scheduled_start,
    ]);

    $personnelResponse = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$targetJob->id}")
        ->post("/operations/dispatch-jobs/{$targetJob->id}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
        ]);
    $personnelResponse->assertSessionHasErrors('personnel');
    expect(session('errors')->first('personnel'))->toContain('CON-1600');

    $assetResponse = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$targetJob->id}")
        ->post("/operations/dispatch-jobs/{$targetJob->id}/assignments", [
            'assets' => [['operational_asset_id' => $truck->id, 'assignment_type' => 'truck']],
        ]);
    $assetResponse->assertSessionHasErrors('assets');
    expect(session('errors')->first('assets'))->toContain('CON-1600');

    expect($targetJob->personnelAssignments()->count())->toBe(0)
        ->and($targetJob->assetAssignments()->count())->toBe(0);
});

it('rejects duplicate resources before entering the assignment transaction', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    $job = workflowDispatchJob($dispatcher, 'CON-1701');

    $this->actingAs($dispatcher)
        ->postJson("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [
                ['user_id' => $driver->id, 'assignment_type' => 'driver'],
                ['user_id' => $driver->id, 'assignment_type' => 'driver'],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('personnel.1.user_id');

    expect(DispatchPersonnelAssignment::query()->count())->toBe(0)
        ->and(AuditEvent::query()->where('action', 'dispatch.resources_assigned')->count())->toBe(0);
});

it('revalidates a stale eligible resource snapshot and rolls back the whole assignment batch', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    $operator = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    addWorkflowCredential($operator, 'operator_certification');
    $targetJob = workflowDispatchJob($dispatcher, 'CON-1801');
    $conflictingJob = workflowDispatchJob($dispatcher, 'CON-1800');
    $truck = OperationalAsset::query()->create(['code' => 'TR-1801', 'name' => 'Truck', 'kind' => 'truck', 'status' => AssetStatus::Available]);

    $this->actingAs($dispatcher)
        ->get("/operations/dispatch-jobs/{$targetJob->id}")
        ->assertOk();

    $conflictingJob->personnelAssignments()->create([
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => $conflictingJob->scheduled_start,
    ]);

    $response = $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$targetJob->id}")
        ->post("/operations/dispatch-jobs/{$targetJob->id}/assignments", [
            'personnel' => [
                ['user_id' => $operator->id, 'assignment_type' => 'crane_operator'],
                ['user_id' => $driver->id, 'assignment_type' => 'driver'],
            ],
            'assets' => [['operational_asset_id' => $truck->id, 'assignment_type' => 'truck']],
        ]);

    $response->assertSessionHasErrors('personnel');
    expect(session('errors')->first('personnel'))->toContain('CON-1800')
        ->and($targetJob->personnelAssignments()->count())->toBe(0)
        ->and($targetJob->assetAssignments()->count())->toBe(0)
        ->and(AuditEvent::query()->where('subject_id', $targetJob->id)->where('action', 'dispatch.resources_assigned')->count())->toBe(0);
});

it('activates a priority dispatch without a manager approval', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');
    $job = DispatchJob::query()->create(['reference' => 'CON-2001', 'client' => 'Northline', 'title' => 'Priority lift', 'site' => 'Marikina', 'scheduled_start' => now()->addDay(), 'scheduled_end' => now()->addDay()->addHours(2), 'priority' => DispatchPriority::Priority, 'status' => DispatchStatus::Draft, 'created_by' => $dispatcher->id]);
    $asset = OperationalAsset::query()->create(['code' => 'TR-2001', 'name' => 'Truck 2001', 'kind' => 'truck', 'status' => AssetStatus::Available]);
    clearDispatchAsset($asset);
    $job->personnelAssignments()->create(['user_id' => $driver->id, 'assignment_type' => 'driver', 'assigned_by' => $dispatcher->id, 'active_from' => $job->scheduled_start]);
    $job->assetAssignments()->create(['operational_asset_id' => $asset->id, 'assignment_type' => 'truck', 'assigned_by' => $dispatcher->id, 'active_from' => $job->scheduled_start]);
    $this->actingAs($dispatcher)->from("/operations/dispatch-jobs/{$job->id}")->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => 1])->assertRedirect("/operations/dispatch-jobs/{$job->id}")->assertSessionHasNoErrors();
    expect($job->refresh()->status)->toBe(DispatchStatus::Dispatched);
});

it('blocks unsafe assets from assignment', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create(['reference' => 'CON-3001', 'client' => 'Apex', 'title' => 'Lift', 'site' => 'Pasig', 'scheduled_start' => now()->addDay(), 'scheduled_end' => now()->addDay()->addHours(2), 'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Draft, 'created_by' => $dispatcher->id]);
    $asset = OperationalAsset::query()->create(['code' => 'CR-01', 'name' => 'Crane 01', 'kind' => 'crane', 'status' => AssetStatus::UnderMaintenance]);
    $this->actingAs($dispatcher)->postJson("/operations/dispatch-jobs/{$job->id}/assignments", ['assets' => [['operational_asset_id' => $asset->id, 'assignment_type' => 'crane']]])->assertUnprocessable();
});

it('updates project site coordinates with canonical workspace flash', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $job = workflowDispatchJob($dispatcher, 'CON-3002');

    $this->actingAs($dispatcher)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->patch("/operations/dispatch-jobs/{$job->id}/site-coordinates", [
            'version' => $job->fresh()->version,
            'site_latitude' => 14.5764,
            'site_longitude' => 121.0851,
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Project site coordinates updated successfully.',
        ]);

    expect((float) $job->fresh()->site_latitude)->toEqualWithDelta(14.5764, 0.0001)
        ->and((float) $job->fresh()->site_longitude)->toEqualWithDelta(121.0851, 0.0001)
        ->and($job->fresh()->version)->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.site_coordinates_updated')->where('subject_id', $job->id)->exists())->toBeTrue();
});

it('reschedules a draft dispatch via web route, syncs V2 attempt and plan snapshot, and surfaces reschedule capability', function () {
    $dispatcher = operationsUser(RoleName::OperationsManager);
    $job = workflowDispatchJob($dispatcher, 'CON-RESCHED-01');

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'manual',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $dispatcher->id,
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
        'created_by' => $dispatcher->id,
    ]);
    $plan = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Draft,
        'snapshot' => [
            'scheduled_start' => $job->scheduled_start->toIso8601String(),
            'scheduled_end' => $job->scheduled_end->toIso8601String(),
        ],
        'content_hash' => hash('sha256', 'resched-plan'),
        'scheduled_start' => $job->scheduled_start,
        'scheduled_end' => $job->scheduled_end,
        'created_by' => $dispatcher->id,
    ]);

    $this->actingAs($dispatcher)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('capabilities.reschedule', true));

    $newStart = now()->addDays(5)->startOfHour();
    $newEnd = $newStart->copy()->addHours(4);

    $this->actingAs($dispatcher)
        ->patch("/operations/dispatch-jobs/{$job->id}/reschedule", [
            'scheduled_start' => $newStart->toIso8601String(),
            'scheduled_end' => $newEnd->toIso8601String(),
            'reason' => 'Client site access shifted',
            'version' => $job->fresh()->version,
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHas('flash.tone', 'success');

    expect($job->fresh()->version)->toBe(2)
        ->and($job->fresh()->scheduled_start->equalTo($newStart))->toBeTrue()
        ->and($job->fresh()->scheduled_end->equalTo($newEnd))->toBeTrue()
        ->and($attempt->fresh()->version)->toBe(2)
        ->and($attempt->fresh()->scheduled_start->equalTo($newStart))->toBeTrue()
        ->and($plan->fresh()->scheduled_start->equalTo($newStart))->toBeTrue()
        ->and($plan->fresh()->snapshot['scheduled_start'])->toBe($newStart->toIso8601String());
});

it('serializes full legacy GPT recommendation and exposes decide/retry capabilities on dispatch detail', function () {
    config(['services.openai.blocker_resolution_enabled' => false]);
    $manager = operationsUser(RoleName::OperationsManager);
    $job = workflowDispatchJob($manager, 'CON-GPT-LEGACY');

    $rec = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => hash('sha256', 'legacy-gpt-ctx'),
        'status' => GptRecommendationStatus::PendingReview,
        'prompt_summary' => 'Assign crew',
        'response_summary' => 'Suggested crew pair',
        'input_references' => [],
        'model' => 'gpt-5-mini',
        'recommendation' => ['proposed_personnel' => [], 'proposed_assets' => []],
        'requested_by' => $manager->id,
        'expires_at' => now()->addHour(),
    ]);

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('capabilities.request_gpt_assistance', true)
            ->where('capabilities.decide_gpt_recommendation', true)
            ->where('capabilities.retry_gpt_recommendation', true)
            ->where('latest_gpt_recommendation.id', $rec->id)
            ->where('latest_gpt_recommendation.requested_by.id', $manager->id)
            ->where('latest_gpt_recommendation.is_advisory', true)
            ->where('latest_gpt_recommendation.retry_url', "/operations/gpt-recommendations/{$rec->id}/retry"));
});

it('blocks TransitionDispatchJob progress on EnRoute, Arrived, and Working when assigned asset is locked out', function (AssetStatus $lockedStatus) {
    $manager = operationsUser(RoleName::OperationsManager);
    $driver = operationsUser(RoleName::CraneOperator);
    addWorkflowCredential($driver, 'driver_license');

    $asset = OperationalAsset::query()->create([
        'code' => 'LCK-'.uniqid(),
        'name' => 'Lockout Truck',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);
    clearDispatchAsset($asset);

    $job = DispatchJob::query()->create([
        'reference' => 'CON-LCK-'.uniqid(),
        'client' => 'Apex',
        'title' => 'Lockout test',
        'site' => 'Pasig',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::EnRoute,
        'created_by' => $manager->id,
        'version' => 1,
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Accepted,
        'active_from' => now()->subHour(),
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'truck',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);

    $asset->update(['status' => $lockedStatus]);

    expect(fn () => app(TransitionDispatchJob::class)->handle(
        $driver,
        $job,
        DispatchStatus::Arrived,
        $job->version,
    ))->toThrow(ValidationException::class);

    $job->update(['status' => DispatchStatus::Working]);
    expect(app(TransitionDispatchJob::class)->handle(
        $driver,
        $job->fresh(),
        DispatchStatus::Completed,
        $job->fresh()->version,
    )->status)->toBe(DispatchStatus::Completed);
})->with([
    'under maintenance' => [AssetStatus::UnderMaintenance],
    'unavailable' => [AssetStatus::Unavailable],
    'awaiting parts' => [AssetStatus::AwaitingParts],
]);
