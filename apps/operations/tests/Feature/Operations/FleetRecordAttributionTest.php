<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('shows who recorded inspections and who opened, released or overrode work orders', function (): void {
    $manager = User::factory()->create(['name' => 'Office Manager']);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $technician = User::factory()->create(['name' => 'Shop Technician']);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-ATTR-01',
        'name' => 'Attribution Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    Inspection::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $technician->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['brakes' => true],
        'completed_at' => now()->subHour(),
    ]);

    MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $technician->id,
        'status' => 'ready_for_service',
        'defect' => 'Beacon wire loose',
        'dispatch_blocking' => false,
        'released_at' => now()->subMinutes(10),
        'release_verified_by' => $manager->id,
        'release_override_reason' => 'Emergency mobilization approved.',
    ]);

    $this->actingAs($manager)
        ->get('/?view=assets')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->loadDeferredProps('workspace-assets', fn (AssertableInertia $section) => $section
            ->where('assets.0.code', 'CRN-ATTR-01')
            ->where('assets.0.inspections.0.technician_name', 'Shop Technician')
            ->where('assets.0.maintenance_work_orders.0.technician_name', 'Shop Technician')
            ->where('assets.0.maintenance_work_orders.0.release_verified_by_name', 'Office Manager')
            ->where('assets.0.maintenance_work_orders.0.release_override_reason', 'Emergency mobilization approved.')
            ->etc()));
});
