<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Data\LatestLocationDto;
use App\Platform\Tracking\Data\LocationSampleDto;
use App\Platform\Tracking\Exceptions\TrackingServiceUnavailableException;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Platform\Tracking\Testing\FakeTrackingClient;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Broadcasting\Broadcasters\NullBroadcaster;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('allows field workers with tracking permission to share location', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-001',
        'client' => 'Track Corp',
        'title' => 'Location Job',
        'site' => 'Site L',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::EnRoute,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'created_at' => now(),
    ]);

    $commandId = (string) Str::uuid();

    $response = $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/locations', [
            'dispatch_job_id' => $job->id,
            'latitude' => 37.7749,
            'longitude' => -122.4194,
            'accuracy_metres' => 10.5,
            'sharing_enabled' => true,
            'captured_at' => now()->toIso8601String(),
        ]);

    $response->assertStatus(201)
        ->assertJsonPath('data.latitude', 37.7749)
        ->assertJsonPath('data.longitude', -122.4194)
        ->assertJsonPath('data.dispatch_job_id', $job->id);

    $this->assertDatabaseHas('location_updates', [
        'user_id' => $worker->id,
        'dispatch_job_id' => $job->id,
        'source' => 'field-mobile',
    ]);
});

it('denies location sharing if user lacks tracking permission', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    // Assign role without tracking.share_own permission
    $worker->revokePermissionTo(PermissionName::TrackingShareOwn->value);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    $response = $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson('/api/v1/locations', [
            'latitude' => 37.7749,
            'longitude' => -122.4194,
            'sharing_enabled' => true,
            'captured_at' => now()->toIso8601String(),
        ]);

    $response->assertStatus(403);
});

it('accepts a ping resent under the same command id once tracking is back up', function (): void {
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;
    $tracking = new class extends FakeTrackingClient
    {
        public bool $down = true;

        public function ingestLocation(LocationSampleDto $sample): LatestLocationDto
        {
            if ($this->down) {
                throw new TrackingServiceUnavailableException;
            }

            return parent::ingestLocation($sample);
        }
    };
    app()->instance(TrackingClientInterface::class, $tracking);
    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-RETRY',
        'client' => 'Track Corp',
        'title' => 'Location Job',
        'site' => 'Site L',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::EnRoute,
        'version' => 1,
        'created_by' => $worker->id,
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
    ]);
    $commandId = (string) Str::uuid();
    $ping = [
        'dispatch_job_id' => $job->id,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'sharing_enabled' => true,
        'captured_at' => now()->toIso8601String(),
    ];

    $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson('/api/v1/locations', $ping)
        ->assertStatus(503);

    $tracking->down = false;

    // A "try again" answer is not kept, so the retry runs instead of replaying it.
    $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson('/api/v1/locations', $ping)
        ->assertStatus(201);

    // Once accepted, the same command id is answered from the record.
    $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson('/api/v1/locations', $ping)
        ->assertStatus(201);

    expect(LocationUpdate::query()->where('user_id', $worker->id)->count())->toBe(1);
});

it('keeps an accepted ping when the live dashboard update cannot be sent', function (): void {
    Broadcast::extend('failing', fn () => new class extends NullBroadcaster
    {
        public function broadcast(array $channels, $event, array $payload = []): void
        {
            throw new BroadcastException('Reverb is down.');
        }
    });
    config([
        'broadcasting.default' => 'failing',
        'broadcasting.connections.failing' => ['driver' => 'failing'],
    ]);
    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-NOWS',
        'client' => 'Track Corp',
        'title' => 'Location Job',
        'site' => 'Site L',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::EnRoute,
        'version' => 1,
        'created_by' => $worker->id,
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
    ]);

    $this->withToken($worker->createToken('Mobile Token')->plainTextToken)
        ->withHeader('X-Command-Id', (string) Str::uuid())
        ->postJson('/api/v1/locations', [
            'dispatch_job_id' => $job->id,
            'latitude' => 14.5995,
            'longitude' => 120.9842,
            'sharing_enabled' => true,
            'captured_at' => now()->toIso8601String(),
        ])
        ->assertStatus(201);

    expect(LocationUpdate::query()->where('user_id', $worker->id)->count())->toBe(1);
});

it('allows early-start location sharing 45m before active_from including asset assignment and job inference', function (): void {
    config(['hours_of_service.shift_early_start_minutes' => 180]);
    $this->freezeTime();

    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-EARLY-LOC',
        'name' => 'Early Drive Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-EARLY-45',
        'client' => 'Track Corp',
        'title' => 'Early Drive Job',
        'site' => 'Site E',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Accepted,
        'scheduled_start' => now()->addMinutes(45),
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    $activeFrom = now()->addMinutes(45);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Accepted,
        'active_from' => $activeFrom,
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $crane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $worker->id,
        'active_from' => $activeFrom,
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson('/api/v1/locations', [
            'operational_asset_id' => $crane->id,
            'latitude' => 14.5995,
            'longitude' => 120.9842,
            'sharing_enabled' => true,
            'captured_at' => now()->toIso8601String(),
        ])
        ->assertStatus(201)
        ->assertJsonPath('data.dispatch_job_id', $job->id)
        ->assertJsonPath('data.operational_asset_id', $crane->id);

    expect(LocationUpdate::query()->where('user_id', $worker->id)->count())->toBe(1);
});

it('enforces the 180m early-start boundary and rejects samples at 181m before active_from', function (): void {
    config(['hours_of_service.shift_early_start_minutes' => 180]);
    $this->freezeTime();

    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-EARLY-BOUND',
        'name' => 'Boundary Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    /** @var DispatchJob $allowedJob */
    $allowedJob = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-BOUND-180',
        'client' => 'Track Corp',
        'title' => 'Boundary 180m Job',
        'site' => 'Site B1',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Accepted,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $allowedJob->id,
        'user_id' => $worker->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Accepted,
        'active_from' => now()->addMinutes(180),
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $allowedJob->id,
        'operational_asset_id' => $crane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $worker->id,
        'active_from' => now()->addMinutes(180),
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson('/api/v1/locations', [
            'dispatch_job_id' => $allowedJob->id,
            'operational_asset_id' => $crane->id,
            'latitude' => 14.5995,
            'longitude' => 120.9842,
            'sharing_enabled' => true,
            'captured_at' => now()->toIso8601String(),
        ])
        ->assertStatus(201);

    /** @var DispatchJob $tooEarlyJob */
    $tooEarlyJob = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-BOUND-181',
        'client' => 'Track Corp',
        'title' => 'Boundary 181m Job',
        'site' => 'Site B2',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Accepted,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $tooEarlyJob->id,
        'user_id' => $worker->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Accepted,
        'active_from' => now()->addMinutes(181),
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson('/api/v1/locations', [
            'dispatch_job_id' => $tooEarlyJob->id,
            'latitude' => 14.5995,
            'longitude' => 120.9842,
            'sharing_enabled' => true,
            'captured_at' => now()->toIso8601String(),
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['dispatch_job_id']);
});

it('rejects location sharing against rejected personnel assignments', function (): void {
    config(['hours_of_service.shift_early_start_minutes' => 180]);
    $this->freezeTime();

    /** @var User $worker */
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DISP-LOC-REJECTED',
        'client' => 'Track Corp',
        'title' => 'Rejected Assignment Job',
        'site' => 'Site R',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Rejected,
        'responded_at' => now(),
        'response_reason' => 'schedule_conflict',
        'active_from' => now()->subMinutes(10),
        'active_until' => null,
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson('/api/v1/locations', [
            'dispatch_job_id' => $job->id,
            'latitude' => 14.5995,
            'longitude' => 120.9842,
            'sharing_enabled' => true,
            'captured_at' => now()->subMinute()->toIso8601String(),
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['dispatch_job_id']);
});
