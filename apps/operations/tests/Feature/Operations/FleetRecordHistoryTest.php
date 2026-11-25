<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);

    $this->manager = User::factory()->create(['name' => 'Fleet Manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);

    $this->crane = OperationalAsset::query()->create(['code' => 'CRN-REC-01', 'name' => 'Record Crane', 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    $this->truck = OperationalAsset::query()->create(['code' => 'TRK-REC-01', 'name' => 'Record Truck', 'kind' => 'truck', 'status' => AssetStatus::Available]);
});

function recordInspection(OperationalAsset $asset, User $tech, string $result, int $hoursAgo, string $type = 'safety'): Inspection
{
    return Inspection::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $tech->id,
        'type' => $type,
        'result' => $result,
        'checklist' => ['brakes' => $result === 'passed'],
        'findings' => $result === 'passed' ? null : 'Brake pressure low',
        'completed_at' => now()->subHours($hoursAgo),
    ]);
}

function recordWorkOrder(OperationalAsset $asset, User $tech, int $hoursAgo, array $overrides = []): MaintenanceWorkOrder
{
    $order = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $tech->id,
        'status' => 'pending',
        'defect' => "Defect on {$asset->code}",
        'dispatch_blocking' => false,
        ...$overrides,
    ]);
    $order->forceFill(['created_at' => now()->subHours($hoursAgo)])->save();

    return $order;
}

it('lists workshop inspections across the fleet with asset and technician', function (): void {
    recordInspection($this->crane, $this->manager, 'failed', 5);
    recordInspection($this->truck, $this->manager, 'passed', 1, 'post_repair');

    $as = $this->actingAs($this->manager);

    $as->getJson('/operations/inspection-history')
        ->assertOk()
        ->assertJsonPath('meta.total', 2)
        ->assertJsonPath('data.0.asset.code', 'TRK-REC-01')
        ->assertJsonPath('data.0.technician_name', 'Fleet Manager')
        ->assertJsonPath('data.1.result', 'failed');

    $as->getJson('/operations/inspection-history?result=failed')
        ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.asset.code', 'CRN-REC-01');
    $as->getJson('/operations/inspection-history?type=post_repair')
        ->assertOk()->assertJsonPath('meta.total', 1);
    $as->getJson('/operations/inspection-history?scope=equipment')
        ->assertOk()->assertJsonPath('meta.total', 1);
    $as->getJson('/operations/inspection-history?search=trk-rec')
        ->assertOk()->assertJsonPath('meta.total', 1);
});

it('lists maintenance work orders across the fleet by state', function (): void {
    recordWorkOrder($this->crane, $this->manager, 10, ['dispatch_blocking' => true]);
    recordWorkOrder($this->crane, $this->manager, 8);
    recordWorkOrder($this->truck, $this->manager, 2, [
        'status' => 'ready_for_service',
        'released_at' => now()->subHour(),
        'release_verified_by' => $this->manager->id,
        'release_override_reason' => 'Emergency mobilization approved.',
    ]);

    $as = $this->actingAs($this->manager);

    $as->getJson('/operations/maintenance-history')
        ->assertOk()
        ->assertJsonPath('meta.total', 3)
        ->assertJsonPath('data.0.asset.code', 'TRK-REC-01')
        ->assertJsonPath('data.0.release_verified_by_name', 'Fleet Manager')
        ->assertJsonPath('data.0.release_override_reason', 'Emergency mobilization approved.');

    $as->getJson('/operations/maintenance-history?state=open')->assertOk()->assertJsonPath('meta.total', 2);
    $as->getJson('/operations/maintenance-history?state=blocking')->assertOk()->assertJsonPath('meta.total', 1);
    $as->getJson('/operations/maintenance-history?state=released')->assertOk()->assertJsonPath('meta.total', 1);
    $as->getJson('/operations/maintenance-history?state=override')->assertOk()->assertJsonPath('meta.total', 1);
    $as->getJson('/operations/maintenance-history?scope=fleet')->assertOk()->assertJsonPath('meta.total', 1);
});

it('pages maintenance history with a created_at cursor', function (): void {
    foreach (range(1, 5) as $hoursAgo) {
        recordWorkOrder($this->crane, $this->manager, $hoursAgo);
    }

    $first = $this->actingAs($this->manager)
        ->getJson('/operations/maintenance-history?limit=3')
        ->assertOk()
        ->assertJsonPath('meta.has_more', true);
    $cursor = $first->json('meta.next');

    expect($cursor)->toHaveKeys(['before_id', 'before_created_at']);

    $this->actingAs($this->manager)
        ->getJson('/operations/maintenance-history?limit=3&before_id='.$cursor['before_id'].'&before_created_at='.urlencode($cursor['before_created_at']))
        ->assertOk()
        ->assertJsonPath('meta.has_more', false)
        ->assertJsonCount(2, 'data');
});

it('rejects unknown record filters', function (string $url): void {
    $this->actingAs($this->manager)->getJson($url)->assertStatus(422);
})->with([
    'inspection result' => '/operations/inspection-history?result=meh',
    'inspection type' => '/operations/inspection-history?type=vibes',
    'maintenance state' => '/operations/maintenance-history?state=done-ish',
    'asset scope' => '/operations/maintenance-history?scope=boats',
]);

it('hides fleet record history from operators', function (): void {
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $this->actingAs($operator)->getJson('/operations/inspection-history')->assertForbidden();
    $this->actingAs($operator)->getJson('/operations/maintenance-history')->assertForbidden();
});
