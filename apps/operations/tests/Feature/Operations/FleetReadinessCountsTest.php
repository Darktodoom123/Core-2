<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fleet\Models\AssetDocument;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\NonDispatchableAssetFilter;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\Queries\WorkspaceBadgesQuery;
use App\Platform\Workspace\Support\WorkspaceAssetData;
use App\Platform\Workspace\ViewModels\WorkspaceAssetsViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config(['fleet.block_missing_permits' => false]);
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

function readinessAsset(string $code, AssetStatus $status = AssetStatus::Available, bool $cleared = true, string $kind = 'truck'): OperationalAsset
{
    $asset = OperationalAsset::query()->create([
        'code' => $code, 'name' => $code, 'kind' => $kind, 'status' => $status,
    ]);
    if ($cleared) {
        readinessInspection($asset, 'passed', 10);
    }

    return $asset;
}

function readinessInspection(OperationalAsset $asset, string $result, int $daysAgo): void
{
    $asset->inspections()->create([
        'technician_id' => User::query()->value('id'), 'type' => 'safety', 'result' => $result,
        'checklist' => ['brakes' => true], 'completed_at' => now()->subDays($daysAgo),
    ]);
}

function readinessDvir(OperationalAsset $asset, bool $defects, int $daysAgo): void
{
    DvirInspection::query()->create([
        'user_id' => User::query()->value('id'), 'operational_asset_id' => $asset->id,
        'asset_code' => $asset->code, 'inspection_type' => 'pre_trip', 'has_defects' => $defects,
        'critical_defects_count' => 0, 'signature_captured' => true, 'completed_at' => now()->subDays($daysAgo),
    ]);
}

function readinessPermit(OperationalAsset $asset, string $category, int $expiresInDays, string $status = 'active'): void
{
    AssetDocument::query()->create([
        'operational_asset_id' => $asset->id, 'category' => $category, 'document_type' => $category,
        'title' => $category, 'document_number' => 'DOC-'.fake()->unique()->numerify('#####'),
        'issuing_authority' => 'Authority', 'status' => $status,
        'expires_at' => now('Asia/Manila')->addDays($expiresInDays)->toDateString(),
    ]);
}

function readinessOrder(OperationalAsset $asset, array $attributes): void
{
    $asset->maintenanceWorkOrders()->create(['defect' => 'Work', 'status' => 'open', 'dispatch_blocking' => false, ...$attributes]);
}

/** One asset per blocker plus healthy ones. */
function readinessFleet(): void
{
    readinessAsset('OK-PLAIN');
    readinessAsset('OK-READY', AssetStatus::ReadyForService);
    readinessAsset('BLK-STATUS', AssetStatus::Working);
    readinessOrder(readinessAsset('BLK-ORDER'), ['dispatch_blocking' => true]);
    readinessAsset('BLK-NOINSPECT', cleared: false);
    readinessInspection(readinessAsset('BLK-FAILED'), 'failed', 1);
    readinessDvir(readinessAsset('BLK-DVIR'), true, 2);
    $masked = readinessAsset('BLK-DVIR-THEN-CLEAN');
    readinessDvir($masked, true, 3);
    readinessDvir($masked, false, 1);
    readinessDvir(readinessAsset('OK-DVIR-BEFORE-PASS'), true, 20);
    readinessPermit(readinessAsset('BLK-EXPIRED'), 'insurance', -1);
    readinessPermit(readinessAsset('BLK-REVOKED'), 'insurance', 90, 'revoked');
    $renewed = readinessAsset('OK-RENEWED');
    readinessPermit($renewed, 'insurance', -30, 'superseded');
    readinessPermit($renewed, 'insurance', 300);
    readinessPermit(readinessAsset('OK-EXPIRING'), 'insurance', 10);
    readinessOrder(readinessAsset('BLK-PM'), [
        'status' => 'ready_for_service', 'released_at' => now()->subDays(40), 'next_due_at' => now()->subDay(),
    ]);
    $rescheduled = readinessAsset('OK-PM-RESCHEDULED');
    readinessOrder($rescheduled, ['status' => 'ready_for_service', 'released_at' => now()->subDays(40), 'next_due_at' => now()->subDays(5)]);
    readinessOrder($rescheduled, ['status' => 'ready_for_service', 'released_at' => now()->subDays(2), 'next_due_at' => now()->addDays(60)]);
}

/** @return list<string> */
function filteredCodes(callable $filter): array
{
    return $filter(OperationalAsset::query())->orderBy('code')->pluck('code')->all();
}

it('agrees with the view model on every asset, with and without the missing-permit flag', function (bool $blockMissing): void {
    config(['fleet.block_missing_permits' => $blockMissing]);
    readinessFleet();

    $assets = app(WorkspaceAssetsQuery::class)->paginate($this->manager, ['per_page' => 100])->getCollection();
    $views = collect(WorkspaceAssetsViewModel::assets($assets, $this->manager));
    $blockedByView = $views->where('is_dispatchable', false)->pluck('code')->sort()->values()->all();
    $blockedBySql = filteredCodes(fn ($query) => NonDispatchableAssetFilter::apply($query));
    $freeBySql = filteredCodes(fn ($query) => NonDispatchableAssetFilter::exclude($query));

    expect($blockedBySql)->toBe($blockedByView)
        ->and($freeBySql)->toBe($views->where('is_dispatchable', true)->pluck('code')->sort()->values()->all());

    $expected = ['BLK-DVIR', 'BLK-DVIR-THEN-CLEAN', 'BLK-EXPIRED', 'BLK-FAILED', 'BLK-NOINSPECT', 'BLK-ORDER', 'BLK-PM', 'BLK-REVOKED', 'BLK-STATUS'];
    if ($blockMissing) {
        expect($blockedBySql)->toContain('OK-PLAIN', 'OK-RENEWED', ...$expected);
    } else {
        expect($blockedBySql)->toBe($expected);
    }
})->with([false, true]);

it('reports blocked permits when the caller did not load documents', function (): void {
    readinessPermit(readinessAsset('BLK-EXPIRED'), 'insurance', -1);

    $view = WorkspaceAssetsViewModel::assets(app(WorkspaceAssetData::class)->fetchAssets($this->manager), $this->manager)[0];

    expect($view['is_dispatchable'])->toBeFalse()
        ->and(array_column($view['dispatchability']['blockers'], 'code'))->toBe(['permit'])
        ->and($view['dispatchability']['blockers'][0]['reason'])->toBe('Insurance expired');
});

it('names a short reason per blocker and lists the status last', function (): void {
    readinessOrder(readinessAsset('BLK', AssetStatus::UnderMaintenance), ['dispatch_blocking' => true]);

    $assets = app(WorkspaceAssetsQuery::class)->paginate($this->manager)->getCollection();
    $blockers = WorkspaceAssetsViewModel::assets($assets, $this->manager)[0]['dispatchability']['blockers'];

    expect(array_column($blockers, 'reason'))->toBe(['1 open blocking work order', 'under maintenance']);
});

it('counts the whole list on the server, unpaginated, per facet', function (): void {
    readinessFleet();
    readinessAsset('OK-CRANE', kind: 'crane');

    $counts = app(WorkspaceAssetsQuery::class)->counts($this->manager, ['per_page' => 1]);
    $badges = app(WorkspaceBadgesQuery::class)->forUser($this->manager);

    expect($counts['total'])->toBe(16)
        ->and($counts['needs_attention'])->toBe(8)
        ->and($counts['register_total'])->toBe(16)
        ->and($counts['register_needs_attention'])->toBe($badges['blocking_assets'])
        ->and($counts['by_category']['available'])->toBe(7)
        ->and($counts['by_category']['transport'])->toBe(15)
        ->and($counts['by_category']['mobile_cranes'])->toBe(1)
        ->and($counts['scopes'])->toBe(['all' => 16, 'fleet' => 15, 'equipment' => 1])
        ->and($counts['exceptions']['blocking_orders'])->toBe(1)
        ->and($counts['exceptions']['lockouts'])->toBe(1)
        ->and($counts['exceptions']['dvir_defects'])->toBe(2)
        ->and($counts['exceptions']['permit_expired'])->toBe(2)
        ->and($counts['exceptions']['permit_expiring'])->toBe(0);
});

it('does not ask for attention when a unit is only out on a job', function (): void {
    readinessAsset('OUT-ASSIGNED', AssetStatus::Assigned);
    readinessAsset('OUT-WORKING', AssetStatus::Working);
    readinessPermit(readinessAsset('OUT-EXPIRED', AssetStatus::Working), 'insurance', -1);

    expect(filteredCodes(fn ($query) => NonDispatchableAssetFilter::needsAttention($query)))->toBe(['OUT-EXPIRED'])
        ->and(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['blocking_assets'])->toBe(1);
});

it('keeps the scope tabs on register totals while a filter is on', function (): void {
    readinessFleet();

    $counts = app(WorkspaceAssetsQuery::class)->counts($this->manager, ['attention' => 'needs_attention']);

    expect($counts['scopes'])->toBe(['all' => 15, 'fleet' => 15, 'equipment' => 0])
        ->and($counts['listed'])->toBe(8);
});

it('counts an expiring permit only when every required permit is on file', function (): void {
    $asset = readinessAsset('SOON');
    readinessPermit($asset, 'insurance', 10);
    readinessPermit($asset, 'registrations', 200);
    readinessPermit($asset, 'emission_certs', 200);
    readinessPermit(readinessAsset('MISSING'), 'insurance', 10);

    $counts = app(WorkspaceAssetsQuery::class)->counts($this->manager, []);

    expect($counts['exceptions']['permit_expiring'])->toBe(1)
        ->and($counts['exceptions']['permit_missing'])->toBe(1);
});

it('leaves units out on a live job out of the available category', function (): void {
    $asset = readinessAsset('OUT');
    readinessAsset('FREE');
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-LIVE-1', 'title' => 'Live', 'client' => 'Client', 'site' => 'Yard', 'created_by' => $this->manager->id,
        'status' => DispatchStatus::Working, 'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHour(), 'scheduled_end' => now()->addHours(4),
    ]);
    $job->assetAssignments()->create([
        'assignment_type' => 'primary',
        'operational_asset_id' => $asset->id, 'assigned_by' => $this->manager->id, 'active_from' => now()->subHour(),
    ]);

    $page = app(WorkspaceAssetsQuery::class)->paginate($this->manager, ['category' => 'available']);

    expect($page->pluck('code')->all())->toBe(['FREE']);
});

it('filters the list by the validated attention value in the URL', function (): void {
    readinessFleet();

    expect(WorkspaceAssetsQuery::attention('needs_attention'))->toBe('needs_attention')
        ->and(WorkspaceAssetsQuery::attention('bogus'))->toBeNull()
        ->and(WorkspaceAssetsQuery::attention(['lockouts']))->toBeNull();

    foreach (['&asset_attention=needs_attention' => 8, '&asset_attention=blocking_orders' => 1, '&asset_attention=bogus' => 15] as $query => $expected) {
        $this->actingAs($this->manager)->get("/?view=assets{$query}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
                ->where('assets_total', $expected)
                ->has('assets', $expected)
                ->where('assets_pagination.counts.register_total', 15)
                ->where('assets_pagination.counts.register_needs_attention', 8)
                ->where('assets_pagination.counts.needs_attention', 8)));
    }
});

it('lists exactly the dispatchable units behind the available count', function (): void {
    readinessFleet();
    $query = app(WorkspaceAssetsQuery::class);

    $codes = $query->paginate($this->manager, ['category' => 'available', 'per_page' => 100])->pluck('code')->sort()->values()->all();

    expect($codes)->toBe(['OK-DVIR-BEFORE-PASS', 'OK-EXPIRING', 'OK-PLAIN', 'OK-PM-RESCHEDULED', 'OK-READY', 'OK-RENEWED'])
        ->and($query->counts($this->manager, [])['by_category']['available'])->toBe(count($codes));
});

it('stops counting a unit once it is repaired, verified and released', function (): void {
    $asset = readinessAsset('REPAIRED', AssetStatus::ReadyForService, cleared: false);
    readinessDvir($asset, true, 5);
    readinessOrder($asset, ['dispatch_blocking' => true, 'status' => 'ready_for_service', 'completed_at' => now()->subDays(3), 'released_at' => now()->subDay()]);
    $asset->inspections()->create([
        'technician_id' => $this->manager->id, 'type' => 'post_repair', 'result' => 'passed',
        'checklist' => ['brakes' => true], 'completed_at' => now()->subDays(2),
    ]);

    $counts = app(WorkspaceAssetsQuery::class)->counts($this->manager, []);

    expect($counts['needs_attention'])->toBe(0)
        ->and($counts['exceptions']['dvir_defects'])->toBe(0)
        ->and($counts['exceptions']['lockouts'])->toBe(0)
        ->and($counts['exceptions']['blocking_orders'])->toBe(0);
});

it('ignores list values in the Fleet filters instead of failing', function (string $parameter): void {
    readinessAsset('OK-PLAIN');

    $this->actingAs($this->manager)->get("/?view=assets&{$parameter}[]=x")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
            ->where('assets_total', 1)));
})->with(['asset_search', 'asset_category', 'asset_free_from', 'asset_free_until', 'asset_attention', 'search', 'category']);
