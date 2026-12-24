<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Http\Middleware\EnsureWebWorkspaceRole;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('requires authentication and denies field operators on workspace search', function (): void {
    $this->getJson('/operations/search?q=CRN')->assertUnauthorized();

    $operator = User::factory()->create(['username' => 'search.operator']);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $this->actingAs($operator)
        ->getJson('/operations/search?q=CRN')
        ->assertForbidden()
        ->assertJsonPath('error', 'web_access_denied');
});

it('validates search query length and returns empty groups when under 2 characters', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($manager)
        ->getJson('/operations/search?q=')
        ->assertOk()
        ->assertExactJson([
            'dispatches' => [],
            'assets' => [],
            'people' => [],
        ]);

    $this->actingAs($manager)
        ->getJson('/operations/search?q=%20a%20')
        ->assertOk()
        ->assertExactJson([
            'dispatches' => [],
            'assets' => [],
            'people' => [],
        ]);

    $this->actingAs($manager)
        ->getJson('/operations/search?q='.str_repeat('x', 81))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['q']);
});

it('filters search results strictly by permissions and excludes sensitive PII', function (): void {
    $manager = User::factory()->create(['name' => 'Alpha Manager', 'email' => 'alpha.manager@example.com']);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $admin = User::factory()->create(['name' => 'Alpha Admin', 'email' => 'alpha.admin@example.com']);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $operator = User::factory()->create(['name' => 'Alpha Operator', 'is_active' => true, 'suspended_at' => null]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $inactiveOperator = User::factory()->create(['name' => 'Alpha Inactive Operator', 'is_active' => false]);
    $inactiveOperator->syncRoles([RoleName::CraneOperator->value]);

    $suspendedOperator = User::factory()->create(['name' => 'Alpha Suspended Operator', 'is_active' => true, 'suspended_at' => now()]);
    $suspendedOperator->syncRoles([RoleName::CraneOperator->value]);

    $fleetOnly = User::factory()->create(['name' => 'Fleet Viewer']);
    $fleetOnly->givePermissionTo(PermissionName::FleetViewAll->value);

    $equipmentOnly = User::factory()->create(['name' => 'Equipment Viewer']);
    $equipmentOnly->givePermissionTo(PermissionName::EquipmentViewAll->value);

    $dispatchOnly = User::factory()->create(['name' => 'Dispatch Viewer']);
    $dispatchOnly->givePermissionTo(PermissionName::DispatchViewAll->value);

    $restricted = User::factory()->create(['name' => 'Restricted User']);

    $activeJob = DispatchJob::query()->create([
        'reference' => 'DSP-ALPHA-01',
        'client' => 'Alpha Builders',
        'title' => 'Alpha Tower Lift',
        'site' => 'Makati Alpha Site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'created_by' => $manager->id,
    ]);

    $deletedJob = DispatchJob::query()->create([
        'reference' => 'DSP-ALPHA-DEL',
        'client' => 'Alpha Builders',
        'title' => 'Deleted Alpha Job',
        'site' => 'Makati Alpha Site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
    ]);
    $deletedJob->delete();

    $fleetAsset = OperationalAsset::query()->create([
        'code' => 'TRK-ALPHA-1',
        'name' => 'Alpha Prime Mover',
        'kind' => 'truck',
        'subtype' => 'prime_mover',
        'status' => AssetStatus::Available,
    ]);

    $equipmentAsset = OperationalAsset::query()->create([
        'code' => 'CRN-ALPHA-1',
        'name' => 'Alpha Mobile Crane',
        'kind' => 'mobile_crane',
        'subtype' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $deletedAsset = OperationalAsset::query()->create([
        'code' => 'CRN-ALPHA-DEL',
        'name' => 'Deleted Alpha Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $deletedAsset->delete();

    // OperationsManager sees dispatches, fleet+equipment assets, and active non-suspended operators only (linked to Assign, no PII)
    $managerResponse = $this->actingAs($manager)
        ->getJson('/operations/search?q=Alpha')
        ->assertOk();

    $managerResponse->assertJsonCount(1, 'dispatches')
        ->assertJsonPath('dispatches.0.id', $activeJob->id)
        ->assertJsonPath('dispatches.0.url', "/operations/dispatch-jobs/{$activeJob->id}")
        ->assertJsonCount(2, 'assets')
        ->assertJsonCount(1, 'people')
        ->assertJsonPath('people.0.id', $operator->id);

    $assetsByCode = collect($managerResponse->json('assets'))->keyBy('code');
    expect($assetsByCode[$fleetAsset->code]['scope'])->toBe('fleet')
        ->and($assetsByCode[$fleetAsset->code]['url'])->toBe('/operations?view=assets&asset_scope=fleet&asset_search=TRK-ALPHA-1')
        ->and($assetsByCode[$equipmentAsset->code]['scope'])->toBe('equipment')
        ->and($assetsByCode[$equipmentAsset->code]['url'])->toBe('/operations?view=assets&asset_scope=equipment&asset_search=CRN-ALPHA-1');

    $firstPerson = $managerResponse->json('people.0');
    expect(array_keys($firstPerson))->toBe(['id', 'name', 'role_label', 'url'])
        ->and($firstPerson['url'])->toBe('/operations?view=assign&operator_search='.urlencode($firstPerson['name']))
        ->and($firstPerson)->not->toHaveKeys(['email', 'username', 'phone', 'password']);

    // SystemAdministrator sees all matching people linked to Users & access with user_search
    $adminResponse = $this->actingAs($admin)
        ->getJson('/operations/search?q=Alpha')
        ->assertOk();
    $adminResponse->assertJsonCount(5, 'people');
    $adminFirstPerson = $adminResponse->json('people.0');
    expect($adminFirstPerson['url'])->toBe('/operations?view=users&user_search='.urlencode($adminFirstPerson['name']));

    // Fleet-only user sees ONLY fleet assets
    $this->actingAs($fleetOnly)
        ->getJson('/operations/search?q=Alpha')
        ->assertOk()
        ->assertJsonCount(0, 'dispatches')
        ->assertJsonCount(1, 'assets')
        ->assertJsonPath('assets.0.code', $fleetAsset->code)
        ->assertJsonCount(0, 'people');

    // Equipment-only user sees ONLY equipment assets
    $this->actingAs($equipmentOnly)
        ->getJson('/operations/search?q=Alpha')
        ->assertOk()
        ->assertJsonCount(0, 'dispatches')
        ->assertJsonCount(1, 'assets')
        ->assertJsonPath('assets.0.code', $equipmentAsset->code)
        ->assertJsonCount(0, 'people');

    // Dispatch-only user sees ONLY dispatches
    $this->actingAs($dispatchOnly)
        ->getJson('/operations/search?q=Alpha')
        ->assertOk()
        ->assertJsonCount(1, 'dispatches')
        ->assertJsonCount(0, 'assets')
        ->assertJsonCount(0, 'people');

    // Restricted user sees nothing
    $this->actingAs($restricted)
        ->getJson('/operations/search?q=Alpha')
        ->assertOk()
        ->assertExactJson([
            'dispatches' => [],
            'assets' => [],
            'people' => [],
        ]);
});

it('limits each search group to 6 results and escapes SQL LIKE wildcards', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    for ($i = 1; $i <= 8; $i++) {
        DispatchJob::query()->create([
            'reference' => "DSP-LIMIT-0{$i}",
            'client' => 'Limit Client',
            'title' => "Limit Job {$i}",
            'site' => 'Site A',
            'priority' => DispatchPriority::Routine,
            'status' => DispatchStatus::Scheduled,
            'created_by' => $admin->id,
        ]);

        OperationalAsset::query()->create([
            'code' => "CRN-LIM-0{$i}",
            'name' => "Limit Crane {$i}",
            'kind' => 'crane',
            'status' => AssetStatus::Available,
        ]);

        User::factory()->create(['name' => "Limit User {$i}"]);
    }

    $this->actingAs($admin)
        ->getJson('/operations/search?q=Limit')
        ->assertOk()
        ->assertJsonCount(6, 'dispatches')
        ->assertJsonCount(6, 'assets')
        ->assertJsonCount(6, 'people');

    // Wildcard injection like '%%' should not match unrelated records
    $this->actingAs($admin)
        ->getJson('/operations/search?q=%25%25')
        ->assertOk()
        ->assertExactJson([
            'dispatches' => [],
            'assets' => [],
            'people' => [],
        ]);
});

it('renders 403 inside authenticated workspace shell with navigation for office users only', function (): void {
    Route::middleware('web')->get('/__test/forbidden-page', static function (): never {
        abort(403, 'Forbidden test route');
    });

    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $noNavUser = User::factory()->create();

    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $originalEnv = app()->environment();
    app()->detectEnvironment(static fn (): string => 'production');

    try {
        // Authenticated OperationsManager -> Inertia error page with navigation
        $this->actingAs($manager)
            ->get('/__test/forbidden-page')
            ->assertForbidden()
            ->assertInertia(fn (Assert $page) => $page
                ->component('error')
                ->where('status', 403)
                ->where('navigation', OperationsWorkspaceViewModel::navigation($manager)));

        // Authenticated SystemAdministrator -> Inertia error page with admin navigation
        $this->actingAs($admin)
            ->get('/__test/forbidden-page')
            ->assertForbidden()
            ->assertInertia(fn (Assert $page) => $page
                ->component('error')
                ->where('status', 403)
                ->where('navigation', OperationsWorkspaceViewModel::navigation($admin)));

        // Authenticated user with empty navigation -> no navigation prop
        $this->actingAs($noNavUser)
            ->get('/__test/forbidden-page')
            ->assertForbidden()
            ->assertInertia(fn (Assert $page) => $page
                ->component('error')
                ->where('status', 403)
                ->missing('navigation'));

        // Unauthenticated 403 -> no navigation prop
        $this->post('/__test/forbidden-page')->assertStatus(405);
        auth()->logout();
        $this->get('/__test/forbidden-page')
            ->assertForbidden()
            ->assertInertia(fn (Assert $page) => $page
                ->component('error')
                ->where('status', 403)
                ->missing('navigation'));

        // Authenticated 404 -> no navigation prop (keeps 404 standalone)
        $this->actingAs($manager)
            ->get('/__test/nonexistent-workspace-page')
            ->assertNotFound()
            ->assertInertia(fn (Assert $page) => $page
                ->component('error')
                ->where('status', 404)
                ->missing('navigation'));

        // Operator GET is still redirected to login by EnsureWebWorkspaceRole
        $this->actingAs($operator)
            ->get('/__test/forbidden-page')
            ->assertRedirect(route('login'))
            ->assertSessionHasErrors(['username' => EnsureWebWorkspaceRole::MESSAGE]);
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }
});
