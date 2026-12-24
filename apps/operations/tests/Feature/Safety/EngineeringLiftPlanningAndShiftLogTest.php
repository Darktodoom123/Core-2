<?php

use App\Modules\Dispatch\Actions\RecordTowerCraneShiftLog;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\TowerCraneShiftLog;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('rejects rigger as a dispatch crew assignment type', function (): void {
    $dispatcher = User::factory()->create(['name' => 'Lead Dispatcher']);
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['name' => 'Signalman Bob', 'is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-RIGGER-02',
        'client' => 'Prime Builders',
        'title' => 'Tower Crane Jib Assembly',
        'site' => 'Makati Site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'created_by' => $dispatcher->id,
    ]);

    $this->actingAs($dispatcher)
        ->postJson("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [
                [
                    'user_id' => $operator->id,
                    'assignment_type' => 'rigger',
                ],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['personnel.0.assignment_type']);

    expect($job->personnelAssignments()->count())->toBe(0);
});

it('records tower crane shift logs with pre-climb inspection and free-slew verification', function (): void {
    $operator = User::factory()->create(['name' => 'Tower Crane Operator John', 'is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $towerCrane = OperationalAsset::query()->create([
        'code' => 'TWR-POTAIN-01',
        'name' => 'Potain Topless Tower Crane',
        'kind' => 'equipment',
        'subtype' => 'Topless Tower Crane',
        'status' => AssetStatus::ReadyForService->value,
    ]);

    $action = app(RecordTowerCraneShiftLog::class);

    $shiftLog = $action->handle($operator, [
        'operational_asset_id' => $towerCrane->id,
        'shift_type' => 'day',
        'pre_climb_harness_inspected' => true,
        'pre_climb_ladder_cleared' => true,
        'anemometer_verified' => true,
        'operating_hours' => 7.5,
        'lift_count' => 42,
        'free_slew_engaged' => true,
        'notes' => 'Normal operations. Free-slew brake released at 17:00 shift end.',
    ]);

    expect($shiftLog->pre_climb_passed)->toBeTrue()
        ->and($shiftLog->operating_hours)->toBe(7.5)
        ->and($shiftLog->lift_count)->toBe(42)
        ->and($shiftLog->free_slew_engaged)->toBeTrue()
        ->and(TowerCraneShiftLog::query()->count())->toBe(1);
});

it('rejects recording tower crane shift logs for mobile transit assets', function (): void {
    $operator = User::factory()->create(['name' => 'Operator John', 'is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-01',
        'name' => 'Prime Mover Truck',
        'kind' => 'truck',
        'status' => AssetStatus::ReadyForService->value,
    ]);

    $action = app(RecordTowerCraneShiftLog::class);

    expect(fn () => $action->handle($operator, [
        'operational_asset_id' => $truck->id,
        'shift_type' => 'day',
        'pre_climb_harness_inspected' => true,
    ]))->toThrow(ValidationException::class);
});

it('audits tower crane shift logs and enforces policy and idempotency on API and web read routes', function (): void {
    $manager = User::factory()->create(['name' => 'Ops Manager', 'is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $assignedOp = User::factory()->create(['name' => 'Assigned Tower Op', 'is_active' => true]);
    $assignedOp->syncRoles([RoleName::CraneOperator->value]);
    $unassignedOp = User::factory()->create(['name' => 'Unassigned Tower Op', 'is_active' => true]);
    $unassignedOp->syncRoles([RoleName::CraneOperator->value]);

    $towerCrane = OperationalAsset::query()->create([
        'code' => 'TWR-API-01',
        'name' => 'Potain MDT Tower Crane',
        'kind' => 'tower_crane',
        'status' => AssetStatus::ReadyForService->value,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $towerCrane->id,
        'user_id' => $assignedOp->id,
        'linked_at' => now(),
    ]);

    $payload = [
        'operational_asset_id' => $towerCrane->id,
        'shift_date' => now()->toDateString(),
        'shift_type' => 'day',
        'pre_climb_harness_inspected' => true,
        'pre_climb_ladder_cleared' => true,
        'anemometer_verified' => true,
        'operating_hours' => 8.0,
        'lift_count' => 25,
        'free_slew_engaged' => true,
        'notes' => 'Normal shift via API.',
    ];

    // Unassigned operator forbidden (pass header per-request so it does not leak to subsequent requests)
    $this->withToken($unassignedOp->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/tower-crane-shift-logs', $payload, [
            'X-Command-Id' => (string) Str::uuid(),
        ])
        ->assertForbidden();

    // Reset cached Sanctum guard between different bearer tokens in the same test
    auth()->forgetGuards();

    // Missing UUID command id rejected
    $assignedToken = $assignedOp->createToken('Mobile')->plainTextToken;
    $this->withToken($assignedToken)
        ->postJson('/api/v1/tower-crane-shift-logs', $payload)
        ->assertStatus(422);

    // Assigned operator creates idempotently
    $commandId = (string) Str::uuid();
    $first = $this->withToken($assignedToken)
        ->postJson('/api/v1/tower-crane-shift-logs', $payload, ['X-Command-Id' => $commandId])
        ->assertCreated()
        ->assertJsonPath('data.pre_climb_passed', true);

    $this->withToken($assignedToken)
        ->postJson('/api/v1/tower-crane-shift-logs', $payload, ['X-Command-Id' => $commandId])
        ->assertCreated()
        ->assertJsonPath('data.id', $first->json('data.id'));

    expect(TowerCraneShiftLog::query()->count())->toBe(1);
    $this->assertDatabaseHas('audit_events', [
        'action' => 'tower_crane.shift_logged',
        'subject_id' => (string) $first->json('data.id'),
        'actor_id' => $assignedOp->id,
    ]);

    auth()->forgetGuards();

    // API list and web read route work
    $this->withToken($manager->createToken('Web')->plainTextToken)
        ->getJson("/api/v1/tower-crane-shift-logs?operational_asset_id={$towerCrane->id}")
        ->assertOk()
        ->assertJsonCount(1, 'data');

    $this->actingAs($manager)
        ->getJson("/operations/equipment/assets/{$towerCrane->id}/tower-crane-shift-logs")
        ->assertOk()
        ->assertJsonCount(1, 'data');
});
