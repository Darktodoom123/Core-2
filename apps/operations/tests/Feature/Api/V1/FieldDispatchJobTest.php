<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('allows field workers to view only their active assigned jobs', function (): void {
    /** @var User $worker1 */
    $worker1 = User::factory()->create(['is_active' => true]);
    $worker1->syncRoles([RoleName::CraneOperator->value]);
    $token1 = $worker1->createToken('Mobile Token')->plainTextToken;

    /** @var User $worker2 */
    $worker2 = User::factory()->create(['is_active' => true]);
    $worker2->syncRoles([RoleName::CraneOperator->value]);

    /** @var DispatchJob $job1 */
    $job1 = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-001',
        'client' => 'Acme Corp',
        'title' => 'Site Transport 1',
        'site' => 'Site A',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker1->id,
    ]);

    /** @var DispatchJob $job2 */
    $job2 = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-002',
        'client' => 'Beta Logistics',
        'title' => 'Site Transport 2',
        'site' => 'Site B',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker2->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job1->id,
        'user_id' => $worker1->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker1->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job2->id,
        'user_id' => $worker2->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker2->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    $response = $this->withToken($token1)->getJson('/api/v1/dispatch-jobs');

    $response->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.reference', 'DISP-MOBILE-001');
});

it('returns detailed dispatch job information for active assigned worker', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var OperationalAsset $asset */
    $asset = OperationalAsset::query()->create([
        'code' => 'TRK-99',
        'name' => 'Heavy Truck 99',
        'kind' => 'truck',
        'status' => 'available',
    ]);

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-100',
        'client' => 'Global Logistics',
        'title' => 'Equipment Delivery',
        'site' => 'Zone 4',
        'site_notes' => 'Gate code #4411',
        'priority' => DispatchPriority::Emergency,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary',
        'assigned_by' => $worker->id,
        'created_at' => now(),
    ]);

    $response = $this->withToken($token)->getJson("/api/v1/dispatch-jobs/{$job->id}");

    $response->assertOk()
        ->assertJsonPath('data.reference', 'DISP-MOBILE-100')
        ->assertJsonPath('data.site_notes', 'Gate code #4411')
        ->assertJsonPath('data.my_assignment.id', $assignment->id)
        ->assertJsonPath('data.my_assignment.response_status', 'pending')
        ->assertJsonPath('data.capabilities.can_respond', true)
        ->assertJsonPath('data.capabilities.can_update_status', true);
});

it('does not expose co-worker personnel assignments through the mobile boundary', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var User $coWorker */
    $coWorker = User::factory()->create(['is_active' => true]);
    $coWorker->syncRoles([RoleName::CraneOperator->value]);

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-ISOLATED',
        'client' => 'Scoped Corp',
        'title' => 'Scoped Assignment',
        'site' => 'Site Scoped',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    foreach ([$worker, $coWorker] as $assignedUser) {
        DispatchPersonnelAssignment::query()->create([
            'dispatch_job_id' => $job->id,
            'user_id' => $assignedUser->id,
            'assignment_type' => 'driver',
            'assigned_by' => $worker->id,
            'response_status' => AssignmentResponse::Pending,
            'created_at' => now(),
        ]);
    }

    $this->withToken($token)
        ->getJson('/api/v1/dispatch-jobs')
        ->assertOk()
        ->assertJsonCount(1, 'data.0.personnel_assignments')
        ->assertJsonPath('data.0.personnel_assignments.0.user_id', $worker->id)
        ->assertJsonMissing(['user_id' => $coWorker->id, 'user_name' => $coWorker->name]);

    $this->withToken($token)
        ->getJson("/api/v1/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertJsonCount(1, 'data.personnel_assignments')
        ->assertJsonPath('data.personnel_assignments.0.user_id', $worker->id)
        ->assertJsonMissing(['user_id' => $coWorker->id, 'user_name' => $coWorker->name]);
});

it('handles assignment accept and reject with version control and idempotency', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-200',
        'client' => 'Omega Heavy',
        'title' => 'Crane Move',
        'site' => 'Port South',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    $commandId = (string) Str::uuid();

    // Rejection without reason fails
    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'rejected',
            'version' => 1,
            'command_id' => $commandId,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['reason']);

    // Acceptance with idempotency key succeeds
    $response = $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'accepted',
            'version' => 1,
        ]);

    $response->assertOk()
        ->assertJsonPath('data.my_assignment.response_status', 'accepted')
        ->assertJsonPath('data.version', 2);

    // Replaying exact same request with same Idempotency-Key returns identical response
    $replayResponse = $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'accepted',
            'version' => 1,
        ]);

    $replayResponse->assertOk()
        ->assertJsonPath('data.my_assignment.response_status', 'accepted')
        ->assertJsonPath('data.version', 2);

    /** @var DispatchJob $otherJob */
    $otherJob = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-200B',
        'client' => 'Omega Heavy',
        'title' => 'Second Crane Move',
        'site' => 'Port North',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    $otherAssignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $otherJob->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson("/api/v1/dispatch-jobs/{$otherJob->id}/assignments/{$otherAssignment->id}/response", [
            'response' => 'accepted',
            'version' => 1,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['command_id']);

    expect($otherJob->refresh()->version)->toBe(1)
        ->and($otherAssignment->refresh()->response_status)->toBe(AssignmentResponse::Pending);
});

it('returns 409 conflict when responding with an outdated version', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-300',
        'client' => 'Alpha Heavy',
        'title' => 'Haul Job',
        'site' => 'Site 9',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 5, // Server is at version 5
        'created_by' => $worker->id,
    ]);

    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    $response = $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'accepted',
            'version' => 4, // Outdated version submitted
        ]);

    $response->assertStatus(409)
        ->assertJson([
            'error' => 'stale_version',
            'current_version' => 5,
        ])
        ->assertJsonPath('data.id', $job->id)
        ->assertJsonPath('data.version', 5);
});

it('enforces forward-only status progression using API command contract', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-400',
        'client' => 'Forward Corp',
        'title' => 'Staged Progression',
        'site' => 'Site Alpha',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Accepted,
        'created_at' => now(),
    ]);

    // Invalid skip from dispatched to working fails with 422
    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'working',
            'version' => 1,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['status']);

    // Accepted is no longer a job step: the job goes straight to en route
    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'en_route',
            'version' => 1,
        ])
        ->assertOk()
        ->assertJsonPath('data.status.value', 'en_route')
        ->assertJsonPath('data.version', 2);

    // Going backwards is refused
    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'accepted',
            'version' => 2,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['status']);
});

it('blocks route start until the crew member has accepted their assignment', function (): void {
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-PENDING', 'client' => 'Client', 'title' => 'Lift', 'site' => 'Site',
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Dispatched,
        'version' => 1, 'created_by' => $worker->id,
    ]);
    $assignment = $job->personnelAssignments()->create([
        'user_id' => $worker->id, 'assignment_type' => 'driver',
        'assigned_by' => $worker->id, 'response_status' => AssignmentResponse::Pending,
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", ['status' => 'en_route', 'version' => 1])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['assignment']);

    expect($job->refresh()->status)->toBe(DispatchStatus::Dispatched)
        ->and($job->version)->toBe(1)
        ->and($assignment->refresh()->response_status)->toBe(AssignmentResponse::Pending);
});

it('treats a legacy accepted status as accepting the caller assignment without changing the job status', function (): void {
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-LEGACY-ACCEPT', 'client' => 'Client', 'title' => 'Lift', 'site' => 'Site',
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Dispatched,
        'version' => 1, 'created_by' => $worker->id,
    ]);
    $assignment = $job->personnelAssignments()->create([
        'user_id' => $worker->id, 'assignment_type' => 'driver',
        'assigned_by' => $worker->id, 'response_status' => AssignmentResponse::Pending,
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", ['status' => 'accepted', 'version' => 1])
        ->assertOk()
        ->assertJsonPath('data.status.value', 'dispatched')
        ->assertJsonPath('data.version', 2)
        ->assertJsonPath('data.my_assignment.response_status', 'accepted');

    expect($assignment->refresh()->response_status)->toBe(AssignmentResponse::Accepted);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", ['status' => 'en_route', 'version' => 2])
        ->assertOk()
        ->assertJsonPath('data.status.value', 'en_route');
});

it('blocks route start until each assigned asset has a signed job-specific pre-trip DVIR', function (): void {
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-FIELD-DVIR', 'name' => 'Field crane', 'kind' => 'crane', 'status' => 'available',
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-PRETRIP-001', 'client' => 'Client', 'title' => 'Lift', 'site' => 'Site',
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Dispatched,
        'version' => 2, 'created_by' => $worker->id,
    ]);
    $job->update(['status' => DispatchStatus::Accepted]);
    $job->personnelAssignments()->create([
        'user_id' => $worker->id, 'assignment_type' => 'crane_operator',
        'assigned_by' => $worker->id, 'response_status' => AssignmentResponse::Accepted,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id, 'assignment_type' => 'crane', 'assigned_by' => $worker->id,
    ]);
    DvirInspection::query()->create([
        'user_id' => $worker->id,
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'pre_trip',
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => true,
        'completed_at' => $job->activated_at->subMinute(),
        'created_at' => $job->activated_at->subMinute(),
    ]);
    $advance = fn () => $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'en_route', 'version' => 2,
        ]);

    $advance()->assertUnprocessable()->assertJsonValidationErrors(['dvir']);
    $this->withToken($token)->postJson('/api/v1/dvir/inspections', [
        'inspection_type' => 'pre_trip', 'operational_asset_id' => $asset->id,
        'dispatch_job_id' => $job->id, 'has_defects' => false,
        'signature_captured' => false, 'checks' => [],
    ])->assertCreated();
    $advance()->assertUnprocessable()->assertJsonValidationErrors(['dvir']);
    $this->withToken($token)->postJson('/api/v1/dvir/inspections', [
        'inspection_type' => 'pre_trip', 'operational_asset_id' => $asset->id,
        'dispatch_job_id' => $job->id, 'has_defects' => false,
        'signature_captured' => true, 'checks' => [],
    ])->assertCreated();
    $advance()->assertOk()->assertJsonPath('data.status.value', 'en_route');
});

it('denies status transitions for unassigned workers', function (): void {
    /** @var User $worker1 */
    $worker1 = User::factory()->create(['is_active' => true]);
    $worker1->syncRoles([RoleName::CraneOperator->value]);

    /** @var User $worker2 */
    $worker2 = User::factory()->create(['is_active' => true]);
    $worker2->syncRoles([RoleName::CraneOperator->value]);
    $token2 = $worker2->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-500',
        'client' => 'Private Corp',
        'title' => 'Assigned Only',
        'site' => 'Site X',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker1->id,
    ]);

    // Assigned worker is worker1
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker1->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker1->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    // Unassigned worker2 attempts transition -> rejected with 404 (scoped view)
    $this->withToken($token2)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'accepted',
            'version' => 1,
        ])
        ->assertNotFound();
});

it('excludes assignments after their active window from the mobile boundary', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-WINDOW',
        'client' => 'Window Corp',
        'title' => 'Ended Assignment',
        'site' => 'Site Ended',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'active_from' => now()->subHour(),
        'active_until' => now()->subMinute(),
        'response_status' => AssignmentResponse::Pending,
    ]);

    $this->withToken($token)
        ->getJson('/api/v1/dispatch-jobs')
        ->assertOk()
        ->assertJsonCount(0, 'data');

    $this->withToken($token)
        ->getJson("/api/v1/dispatch-jobs/{$job->id}")
        ->assertNotFound();
});

it('requires an idempotency key for mobile commands', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-COMMAND',
        'client' => 'Command Corp',
        'title' => 'Command Contract',
        'site' => 'Site Command',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);

    $this->withToken($token)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'accepted',
            'version' => 1,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['command_id']);

    expect($job->refresh()->version)->toBe(1);
});

it('keeps malformed mobile versions as validation errors instead of conflicts', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-MOBILE-VERSION',
        'client' => 'Version Corp',
        'title' => 'Version Contract',
        'site' => 'Site Version',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/status", [
            'status' => 'accepted',
            'version' => 0,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['version']);
});
