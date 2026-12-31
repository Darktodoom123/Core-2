<?php

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosIncident;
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

it('gives the operations manager the Penpot sidebar with Operations group, unified Fleet & Reports, and Records -> SOS incidents', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    expect(navigationKeys($manager))->toBe([
        'overview', 'dispatch', 'assign', 'fleet', 'fuel',
        'reports', 'sos',
    ]);

    $items = collect(OperationsWorkspaceViewModel::navigation($manager))->keyBy('key');

    expect($items['overview'])->toMatchArray([
        'id' => 'overview',
        'label' => 'Today',
        'group' => null,
        'params' => [],
    ])
        ->and($items['dispatch'])->toMatchArray(['id' => 'dispatch', 'label' => 'Dispatch', 'group' => 'operations', 'params' => []])
        ->and($items['assign'])->toMatchArray(['id' => 'assign', 'label' => 'Assign', 'group' => 'operations', 'params' => []])
        ->and($items['fleet'])->toMatchArray(['id' => 'assets', 'label' => 'Fleet', 'group' => 'operations', 'params' => []])
        ->and($items['fuel'])->toMatchArray(['id' => 'fuel', 'label' => 'Fuel', 'group' => 'operations', 'params' => []])
        ->and($items['reports'])->toMatchArray(['id' => 'reports', 'label' => 'Reports', 'group' => 'records', 'params' => []])
        ->and($items['sos'])->toMatchArray(['id' => 'sos', 'label' => 'SOS incidents', 'group' => 'records', 'params' => []]);
});

it('gives the system administrator no Assign item, Records -> SOS incidents, and the administration group', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    expect(navigationKeys($admin))->toBe([
        'overview', 'dispatch', 'fleet', 'fuel',
        'archive', 'sos', 'users', 'gpt-recommendations', 'audit',
    ]);

    $items = collect(OperationsWorkspaceViewModel::navigation($admin))->keyBy('key');

    expect($items['archive']['group'])->toBe('records')
        ->and($items['sos'])->toMatchArray(['id' => 'sos', 'label' => 'SOS incidents', 'group' => 'records', 'params' => []])
        ->and($items['users']['group'])->toBe('administration')
        ->and($items['gpt-recommendations']['label'])->toBe('AI advice')
        ->and($items['audit']['group'])->toBe('administration');
});

it('shows unified Fleet for accounts with either fleet or equipment view permission', function (): void {
    $fleetOnly = User::factory()->create();
    $fleetOnly->givePermissionTo(PermissionName::FleetViewAll->value);

    $equipmentOnly = User::factory()->create();
    $equipmentOnly->givePermissionTo(PermissionName::EquipmentViewAll->value);

    $noAssetView = User::factory()->create();
    $noAssetView->givePermissionTo(PermissionName::FuelViewAll->value);

    expect(navigationKeys($fleetOnly))->toContain('fleet')
        ->and(navigationKeys($equipmentOnly))->toContain('fleet')
        ->and(navigationKeys($noAssetView))->not->toContain('fleet');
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
                ->has('operators')
                ->missing('dispatchResourceUsers')
                ->has('projectPlanning')));
});

it('keeps administrators out of Assign', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $this->actingAs($admin)->get('/?view=assign')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('initial_section', 'overview'));
});

it('hides SOS incidents navigation and sosHistory when an account lacks sos.view', function (): void {
    $fleetOnly = User::factory()->create();
    $fleetOnly->givePermissionTo(PermissionName::FleetViewAll->value);

    SosIncident::factory()->create([
        'status' => SosIncidentStatus::Resolved,
        'resolved_at' => now(),
        'resolution_code' => SosResolutionCode::WorkerSafe->value,
        'resolution_notes' => 'Operator cleared site safely.',
    ]);

    expect(navigationKeys($fleetOnly))->toBe(['overview', 'fleet', 'reports']);

    $this->actingAs($fleetOnly)->get('/?view=sos')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'overview')
            ->missing('sosHistory'));
});

it('loads activeSosIncidents and closed sosHistory for view=sos while leaving sosHistory absent on overview', function (): void {
    $manager = User::factory()->create(['name' => 'Manager Elena']);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $worker = User::factory()->create(['name' => 'Operator Carlos']);
    $worker->syncRoles([RoleName::CraneOperator->value]);

    $active = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'category' => SosIncidentCategory::SiteAccident,
        'status' => SosIncidentStatus::Active,
        'received_at' => now()->subMinute(),
    ]);

    $resolved = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'category' => SosIncidentCategory::VehicularAccident,
        'status' => SosIncidentStatus::Resolved,
        'received_at' => now()->subHours(2),
        'acknowledged_by' => $manager->id,
        'acknowledged_at' => now()->subHours(2)->addMinute(),
        'resolved_by' => $manager->id,
        'resolved_at' => now()->subHour(),
        'resolution_code' => SosResolutionCode::WorkerSafe->value,
        'resolution_notes' => 'Ambulance cleared driver.',
    ]);

    $cancelled = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'category' => SosIncidentCategory::Unclassified,
        'status' => SosIncidentStatus::Cancelled,
        'received_at' => now()->subDays(31),
        'cancelled_by' => $manager->id,
        'cancelled_at' => now()->subDays(31)->addMinute(),
        'cancellation_reason' => 'Accidental button hold.',
        'location_pruned_at' => now()->subDay(),
    ]);

    $this->actingAs($manager)->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'overview')
            ->has('activeSosIncidents', 1)
            ->missing('sosHistory'));

    $this->actingAs($manager)->get('/?view=sos')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'sos')
            ->has('activeSosIncidents', 1)
            ->where('activeSosIncidents.0.id', (string) $active->id)
            ->has('sosHistory', 2)
            ->where('sosHistory.0.id', (string) $resolved->id)
            ->where('sosHistory.0.resolved_by.name', 'Manager Elena')
            ->where('sosHistory.0.resolution_code', 'worker_safe')
            ->where('sosHistory.0.resolution_code_label', 'Worker safe')
            ->where('sosHistory.0.resolution_notes', 'Ambulance cleared driver.')
            ->where('sosHistory.0.can_acknowledge', false)
            ->where('sosHistory.0.can_resolve', false)
            ->where('sosHistory.0.can_cancel', false)
            ->where('sosHistory.1.id', (string) $cancelled->id)
            ->where('sosHistory.1.cancelled_by.name', 'Manager Elena')
            ->where('sosHistory.1.cancellation_reason', 'Accidental button hold.')
            ->where('sosHistory.1.location_pruned_at', fn (?string $ts): bool => is_string($ts) && $ts !== ''));

    $activeIds = collect($this->actingAs($manager)->getJson('/operations/sos-incidents')->assertOk()->json('data'))->pluck('id')->all();
    $historyIds = collect($this->actingAs($manager)->getJson('/operations/sos-incidents?scope=history')->assertOk()->json('data'))->pluck('id')->all();

    expect($activeIds)->toBe([(string) $active->id])
        ->and($historyIds)->toBe([(string) $resolved->id, (string) $cancelled->id]);
});

it('exposes release_unit_link and cancel_rental capabilities and loads fuel reportExports on the fuel section', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    ReportExport::query()->create([
        'user_id' => $admin->id,
        'export_type' => ReportExportType::FuelLogs,
        'format' => 'csv',
        'status' => 'completed',
    ]);
    ReportExport::query()->create([
        'user_id' => $admin->id,
        'export_type' => ReportExportType::SystemAudit,
        'format' => 'csv',
        'status' => 'completed',
    ]);

    $this->actingAs($admin)->get('/?view=fuel')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'fuel')
            ->where('capabilities.release_unit_link', true)
            ->where('capabilities.cancel_rental', $admin->can(PermissionName::RentalCancel->value))
            ->loadDeferredProps('workspace-fuel', fn (Assert $section) => $section
                ->has('reportExports', 1)
                ->where('reportExports.0.export_type.value', 'fuel_logs')));
});
