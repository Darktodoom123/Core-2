<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

test('operations manager can update planned crane slots for a dispatch job', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-SLOTS-001',
        'client' => 'Parklinks Ayala Land',
        'title' => 'Erection Lift Package',
        'site' => 'Parklinks Pasig Complex',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'site_latitude' => null,
        'site_longitude' => null,
        'planned_crane_slots' => null,
        'version' => 1,
    ]);

    $response = $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => $job->version,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC-1',
                'name' => 'North Core Tower Crane',
                'required_type' => 'tower_crane',
                'jib_radius_meters' => 75,
                'site_latitude' => 14.57682,
                'site_longitude' => 121.08520,
            ],
            [
                'slot_key' => 'TC-2',
                'name' => 'South Podium Tower Crane',
                'required_type' => 'tower_crane',
                'jib_radius_meters' => 60,
                'site_latitude' => 14.57500,
                'site_longitude' => 121.08520,
            ],
        ],
    ]);

    $response->assertRedirect();
    $response->assertSessionHas('flash.tone', 'success')
        ->assertSessionHas('flash.message');

    $job->refresh();

    expect($job->planned_crane_slots)->toHaveCount(2)
        ->and($job->planned_crane_slots[0]['slot_key'])->toBe('TC-1')
        ->and($job->planned_crane_slots[0]['jib_radius_meters'])->toBe(75)
        ->and($job->planned_crane_slots[1]['slot_key'])->toBe('TC-2')
        ->and($job->planned_crane_slots[1]['jib_radius_meters'])->toBe(60)
        ->and((float) $job->site_latitude)->toEqualWithDelta(14.57682, 0.0001)
        ->and((float) $job->site_longitude)->toEqualWithDelta(121.08520, 0.0001);
});

test('validates planned crane slots input', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-SLOTS-002',
        'client' => 'Parklinks Ayala Land',
        'title' => 'Erection Lift Package',
        'site' => 'Parklinks Pasig Complex',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $response = $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => $job->version,
        'planned_crane_slots' => [
            [
                'slot_key' => '',
                'name' => '',
                'jib_radius_meters' => 5, // below min 10
                'site_latitude' => 999, // invalid latitude
                'site_longitude' => 999, // invalid longitude
            ],
        ],
    ]);

    $response->assertSessionHasErrors([
        'planned_crane_slots.0.slot_key',
        'planned_crane_slots.0.name',
        'planned_crane_slots.0.jib_radius_meters',
        'planned_crane_slots.0.site_latitude',
        'planned_crane_slots.0.site_longitude',
    ]);
});

test('rejects unsafe characters and XSS payloads in planned crane slot_key', function (string $invalidSlotKey): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-SLOTS-003',
        'client' => 'Parklinks Ayala Land',
        'title' => 'Erection Lift Package',
        'site' => 'Parklinks Pasig Complex',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $response = $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => $job->version,
        'planned_crane_slots' => [
            [
                'slot_key' => $invalidSlotKey,
                'name' => 'North Core Tower Crane',
                'jib_radius_meters' => 60,
                'site_latitude' => 14.57682,
                'site_longitude' => 121.08520,
            ],
        ],
    ]);

    $response->assertSessionHasErrors(['planned_crane_slots.0.slot_key']);
})->with([
    'html tag' => ['<img src=x onerror=alert(1)>'],
    'script tag' => ['<script>alert(1)</script>'],
    'space' => ['TC 1'],
    'slash' => ['TC/1'],
    'dot' => ['TC.1'],
    'semicolon' => ['TC;1'],
]);

test('accepts alphanumeric, hyphen, and underscore values in planned crane slot_key', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-SLOTS-004',
        'client' => 'Parklinks Ayala Land',
        'title' => 'Erection Lift Package',
        'site' => 'Parklinks Pasig Complex',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $response = $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => $job->version,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC_Slot-01',
                'name' => 'North Core Tower Crane',
                'jib_radius_meters' => 60,
                'site_latitude' => 14.57682,
                'site_longitude' => 121.08520,
            ],
        ],
    ]);

    $response->assertRedirect();
    $response->assertSessionHasNoErrors();
    expect($job->fresh()->planned_crane_slots[0]['slot_key'])->toBe('TC_Slot-01');
});

test('rejects overlapping crane slots, duplicate keys, unpaired coordinates, and stale versions', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-SLOTS-005',
        'client' => 'Parklinks Ayala Land',
        'title' => 'Erection Lift Package',
        'site' => 'Parklinks Pasig Complex',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'version' => 2,
    ]);

    // Overlapping jib radii (~81.2m apart vs 135m combined radius)
    $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => 2,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC-1',
                'name' => 'North Crane',
                'jib_radius_meters' => 75,
                'site_latitude' => 14.57682,
                'site_longitude' => 121.08520,
            ],
            [
                'slot_key' => 'TC-2',
                'name' => 'South Crane',
                'jib_radius_meters' => 60,
                'site_latitude' => 14.57615,
                'site_longitude' => 121.08490,
            ],
        ],
    ])->assertSessionHasErrors('planned_crane_slots');

    // Duplicate slot keys
    $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => 2,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC-1',
                'name' => 'Crane A',
                'jib_radius_meters' => 40,
            ],
            [
                'slot_key' => 'TC-1',
                'name' => 'Crane B',
                'jib_radius_meters' => 40,
            ],
        ],
    ])->assertSessionHasErrors('planned_crane_slots.0.slot_key');

    // Unpaired latitude without longitude
    $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => 2,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC-1',
                'name' => 'Crane A',
                'jib_radius_meters' => 40,
                'site_latitude' => 14.57682,
                'site_longitude' => null,
            ],
        ],
    ])->assertSessionHasErrors('planned_crane_slots.0.site_longitude');

    // Stale version returns 409
    $this->actingAs($manager)->patchJson("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => 1,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC-1',
                'name' => 'Crane A',
                'jib_radius_meters' => 40,
            ],
        ],
    ])->assertStatus(409)->assertJsonPath('error', 'stale_version');

    // Audit emitted on valid update
    $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/crane-slots", [
        'version' => 2,
        'planned_crane_slots' => [
            [
                'slot_key' => 'TC-1',
                'name' => 'Crane A',
                'jib_radius_meters' => 40,
            ],
        ],
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect($job->fresh()->version)->toBe(3)
        ->and(AuditEvent::query()->where('action', 'dispatch.crane_slots_updated')->where('subject_id', $job->id)->exists())->toBeTrue();
});

test('asset site coordinates require active assignment, matching version, and emit audit', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'TC-COORD-1',
        'name' => 'Tower Crane 1',
        'kind' => 'tower_crane',
        'status' => AssetStatus::Available,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-ASSET-COORD-001',
        'client' => 'Parklinks Ayala Land',
        'title' => 'Erection Lift Package',
        'site' => 'Parklinks Pasig Complex',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $assignment = $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'tower_crane',
        'assigned_by' => $manager->id,
        'active_from' => $job->scheduled_start,
    ]);

    $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/assets/{$assignment->id}/site-coordinates", [
        'version' => 1,
        'site_latitude' => 14.57682,
        'site_longitude' => 121.08520,
    ])->assertRedirect()->assertSessionHas('flash', [
        'tone' => 'success',
        'message' => 'Asset crane anchor coordinates updated successfully.',
    ]);

    expect($job->fresh()->version)->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.asset_site_coordinates_updated')->where('subject_id', $job->id)->exists())->toBeTrue();

    $assignment->update(['active_until' => now()]);
    $this->actingAs($manager)->patch("/operations/dispatch-jobs/{$job->id}/assets/{$assignment->id}/site-coordinates", [
        'version' => 2,
        'site_latitude' => 14.57700,
        'site_longitude' => 121.08530,
    ])->assertSessionHasErrors('asset_assignment');
});
