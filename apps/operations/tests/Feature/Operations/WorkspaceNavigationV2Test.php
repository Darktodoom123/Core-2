<?php

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

/** @return list<string> */
function navigationKeys(User $user): array
{
    return array_column(OperationsWorkspaceViewModel::navigation($user), 'key');
}

function blockedAsset(string $code, string $kind): OperationalAsset
{
    $asset = OperationalAsset::query()->create([
        'code' => $code,
        'name' => $code,
        'kind' => $kind,
        'status' => AssetStatus::Available,
    ]);
    $asset->maintenanceWorkOrders()->create([
        'defect' => 'Hydraulic leak',
        'status' => 'open',
        'dispatch_blocking' => true,
    ]);

    return $asset;
}

it('gives the operations manager the v2 sidebar with Assign and the split asset pages', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    expect(navigationKeys($manager))->toBe([
        'overview', 'dispatch', 'assign', 'fleet', 'equipment', 'fuel',
        'reports', 'asset-reports',
    ]);

    $items = collect(OperationsWorkspaceViewModel::navigation($manager))->keyBy('key');

    expect($items['assign'])->toMatchArray([
        'id' => 'assign',
        'label' => 'Assign',
        'group' => null,
        'params' => [],
    ])
        ->and($items['fleet'])->toMatchArray(['id' => 'assets', 'label' => 'Fleet', 'params' => ['asset_scope' => 'fleet']])
        ->and($items['equipment'])->toMatchArray(['id' => 'assets', 'label' => 'Cranes & equipment', 'params' => ['asset_scope' => 'equipment']])
        ->and($items['reports']['group'])->toBe('records')
        ->and($items['asset-reports'])->toMatchArray(['id' => 'reports', 'label' => 'Reports', 'group' => 'records', 'params' => ['report' => 'asset']]);
});

it('gives the system administrator no Assign item and the administration group', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    expect(navigationKeys($admin))->toBe([
        'overview', 'dispatch', 'fleet', 'equipment', 'fuel',
        'archive', 'users', 'gpt-recommendations', 'audit',
    ]);

    $items = collect(OperationsWorkspaceViewModel::navigation($admin))->keyBy('key');

    expect($items['archive']['group'])->toBe('records')
        ->and($items['users']['group'])->toBe('administration')
        ->and($items['gpt-recommendations']['label'])->toBe('AI advice')
        ->and($items['audit']['group'])->toBe('administration');
});

it('shows Fleet and Cranes & equipment separately by view permission', function (): void {
    $fleetOnly = User::factory()->create();
    $fleetOnly->givePermissionTo(PermissionName::FleetViewAll->value);

    $equipmentOnly = User::factory()->create();
    $equipmentOnly->givePermissionTo(PermissionName::EquipmentViewAll->value);

    expect(navigationKeys($fleetOnly))->toContain('fleet')->not->toContain('equipment')
        ->and(navigationKeys($equipmentOnly))->toContain('equipment')->not->toContain('fleet');
});

it('hides Assign from accounts that can assign but cannot view every dispatch', function (): void {
    $assigner = User::factory()->create();
    $assigner->givePermissionTo(PermissionName::AssignmentsCreate->value);

    expect(navigationKeys($assigner))->not->toContain('assign');
});

it('limits the assets section to the requested asset scope', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    foreach (['TRK-1' => 'truck', 'VEH-1' => 'vehicle', 'CRN-1' => 'crane', 'TWR-1' => 'tower_crane', 'EQP-1' => 'equipment'] as $code => $kind) {
        OperationalAsset::query()->create(['code' => $code, 'name' => $code, 'kind' => $kind, 'status' => AssetStatus::Available]);
    }

    foreach ([
        '&asset_scope=fleet' => ['TRK-1', 'VEH-1'],
        '&asset_scope=equipment' => ['CRN-1', 'EQP-1', 'TWR-1'],
        '' => ['CRN-1', 'EQP-1', 'TRK-1', 'TWR-1', 'VEH-1'],
        '&asset_scope=bogus' => ['CRN-1', 'EQP-1', 'TRK-1', 'TWR-1', 'VEH-1'],
    ] as $query => $expected) {
        $this->actingAs($manager)->get("/?view=assets{$query}")
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'assets')
            ->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
                ->where('assets_total', count($expected))
                ->where('assets', fn ($assets): bool => collect($assets)->pluck('code')->sort()->values()->all() === $expected)));
    }
});

it('validates the asset scope value', function (): void {
    expect(WorkspaceAssetsQuery::scope('fleet'))->toBe('fleet')
        ->and(WorkspaceAssetsQuery::scope('equipment'))->toBe('equipment')
        ->and(WorkspaceAssetsQuery::scope('cranes'))->toBeNull()
        ->and(WorkspaceAssetsQuery::scope(['fleet']))->toBeNull()
        ->and(WorkspaceAssetsQuery::scope(null))->toBeNull();
});

it('counts blocked assets per sidebar page', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    blockedAsset('TRK-B', 'truck');
    blockedAsset('CRN-B', 'crane');
    blockedAsset('TWR-B', 'tower_crane');

    $this->actingAs($manager)->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('badges.blocking_assets', 3)
            ->where('badges.blocking_assets_by_scope.fleet', 1)
            ->where('badges.blocking_assets_by_scope.equipment', 2));
});

it('loads Assign with people, assets, dispatches and coverage plans', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($manager)->get('/?view=assign')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'assign')
            ->loadDeferredProps('workspace-assign', fn (Assert $section) => $section
                ->has('jobs')
                ->has('assets')
                ->has('dispatchResourceUsers')
                ->has('projectPlanning')));
});

it('keeps administrators out of Assign', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $this->actingAs($admin)->get('/?view=assign')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('initial_section', 'overview'));
});
