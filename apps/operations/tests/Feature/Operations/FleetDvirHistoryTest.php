<?php

use App\Modules\Dvir\Enums\DvirInspectionType;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);

    $this->manager = User::factory()->create(['name' => 'Fleet Log Manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);

    $this->makeAsset = fn (string $code, string $kind, ?string $subtype = null): OperationalAsset => OperationalAsset::query()->create([
        'code' => $code,
        'name' => "{$code} unit",
        'kind' => $kind,
        'subtype' => $subtype,
        'status' => AssetStatus::Available,
    ]);

    $this->makeDvir = fn (OperationalAsset $asset, int $minutesAgo, array $overrides = []): DvirInspection => DvirInspection::query()->create([
        'user_id' => $this->manager->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => DvirInspectionType::PRE_TRIP,
        'asset_code' => $asset->code,
        'asset_name' => $asset->name,
        'inspector_name' => 'Field Operator',
        'completed_at' => now()->subMinutes($minutesAgo),
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => true,
        ...$overrides,
    ]);
});

it('lists dvirs across every asset newest first with the asset attached', function (): void {
    $crane = ($this->makeAsset)('CRN-LOG-01', 'mobile_crane');
    $truck = ($this->makeAsset)('TRK-LOG-01', 'truck');

    $older = ($this->makeDvir)($crane, 30);
    $newer = ($this->makeDvir)($truck, 5);

    $this->actingAs($this->manager)
        ->getJson('/operations/dvir-history')
        ->assertOk()
        ->assertJsonPath('meta.total', 2)
        ->assertJsonPath('data.0.id', $newer->id)
        ->assertJsonPath('data.0.asset.code', 'TRK-LOG-01')
        ->assertJsonPath('data.1.id', $older->id)
        ->assertJsonPath('data.1.asset.kind', 'mobile_crane');
});

it('narrows the fleet log by scope, category, search and status', function (): void {
    $tower = ($this->makeAsset)('TWR-LOG-01', 'tower_crane');
    $mobile = ($this->makeAsset)('CRN-LOG-02', 'mobile_crane');
    $truck = ($this->makeAsset)('TRK-LOG-02', 'truck');

    ($this->makeDvir)($tower, 10);
    ($this->makeDvir)($mobile, 20, ['has_defects' => true, 'critical_defects_count' => 1]);
    ($this->makeDvir)($truck, 30, ['inspection_type' => DvirInspectionType::POST_TRIP]);

    $as = $this->actingAs($this->manager);

    $as->getJson('/operations/dvir-history?scope=equipment')
        ->assertOk()->assertJsonPath('meta.total', 2);

    $as->getJson('/operations/dvir-history?scope=fleet')
        ->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.asset.code', 'TRK-LOG-02');

    $as->getJson('/operations/dvir-history?category=tower_cranes')
        ->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.asset.code', 'TWR-LOG-01');

    $as->getJson('/operations/dvir-history?search=crn-log')
        ->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.asset.code', 'CRN-LOG-02');

    $as->getJson('/operations/dvir-history?filter=needs_attention')
        ->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.status', 'critical_defect');

    $as->getJson('/operations/dvir-history?filter=post_trip')
        ->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.type', 'post_trip');
});

it('pages the fleet log with a stable cursor', function (): void {
    $crane = ($this->makeAsset)('CRN-LOG-03', 'mobile_crane');
    $truck = ($this->makeAsset)('TRK-LOG-03', 'truck');

    foreach (range(1, 5) as $index) {
        ($this->makeDvir)($index % 2 === 0 ? $crane : $truck, $index);
    }

    $first = $this->actingAs($this->manager)
        ->getJson('/operations/dvir-history?limit=3')
        ->assertOk()
        ->assertJsonPath('meta.has_more', true)
        ->assertJsonCount(3, 'data');

    $cursor = $first->json('meta.next');

    $second = $this->actingAs($this->manager)
        ->getJson('/operations/dvir-history?limit=3&before_id='.$cursor['before_id'].'&before_completed_at='.urlencode($cursor['before_completed_at']))
        ->assertOk()
        ->assertJsonPath('meta.has_more', false)
        ->assertJsonCount(2, 'data');

    expect(collect($second->json('data'))->pluck('id')->intersect(collect($first->json('data'))->pluck('id')))->toBeEmpty();
});

it('rejects unknown fleet log filters', function (string $query): void {
    $this->actingAs($this->manager)
        ->getJson("/operations/dvir-history?{$query}")
        ->assertStatus(422);
})->with([
    'scope' => 'scope=boats',
    'category' => 'category=submarines',
    'status filter' => 'filter=everything',
    'oversized search' => 'search='.str_repeat('a', 101),
]);

it('hides the fleet log from users without a web workspace', function (): void {
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    ($this->makeDvir)(($this->makeAsset)('CRN-LOG-HIDDEN', 'mobile_crane'), 5);

    $this->actingAs($operator)
        ->getJson('/operations/dvir-history')
        ->assertForbidden();
});

it('requires sign in for the fleet log', function (): void {
    $this->getJson('/operations/dvir-history')->assertUnauthorized();
});
