<?php

declare(strict_types=1);

use App\Modules\Dvir\Enums\DvirInspectionType;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

const DEFECT_CAUSES_URL = '/operations/dvir-defect-causes';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

function causeUnit(string $code, string $kind = 'truck'): OperationalAsset
{
    return OperationalAsset::query()->create(['code' => $code, 'name' => $code, 'kind' => $kind, 'status' => AssetStatus::Available]);
}

/** @param list<array{0: string, 1: string}> $checks category and status */
function causeInspection(User $user, OperationalAsset $asset, array $checks, int $daysAgo = 1): DvirInspection
{
    $inspection = DvirInspection::query()->create([
        'user_id' => $user->id, 'operational_asset_id' => $asset->id, 'inspection_type' => DvirInspectionType::PRE_TRIP,
        'asset_code' => $asset->code, 'asset_name' => $asset->name, 'inspector_name' => 'Field Operator',
        'completed_at' => now()->subDays($daysAgo), 'has_defects' => true, 'critical_defects_count' => 0, 'signature_captured' => true,
    ]);
    foreach ($checks as [$category, $status]) {
        $inspection->checks()->create(['category' => $category, 'label' => 'Check', 'status' => $status]);
    }

    return $inspection;
}

it('counts reported defects by stored category, most frequent first', function (): void {
    $truck = causeUnit('TRK-CAUSE');
    $crane = causeUnit('CRN-CAUSE', 'mobile_crane');
    causeInspection($this->manager, $truck, [['hydraulics', 'attention'], ['hydraulics', 'critical'], ['fluids', 'good'], ['electrical', 'pending']]);
    causeInspection($this->manager, $crane, [['hydraulics', 'critical'], ['tires_tracks', 'attention']], daysAgo: 89);
    causeInspection($this->manager, $crane, [['mystery', 'attention'], ['cabin', 'critical']]);
    causeInspection($this->manager, $crane, [['structural', 'critical']], daysAgo: 92);

    $response = $this->actingAs($this->manager)->getJson(DEFECT_CAUSES_URL)->assertOk();

    expect($response->json('data'))->toBe([
        ['category' => 'hydraulics', 'label' => 'Hydraulics', 'defects_count' => 3, 'critical_count' => 2, 'assets_count' => 2],
        ['category' => 'tires_tracks', 'label' => 'Tires & tracks', 'defects_count' => 1, 'critical_count' => 0, 'assets_count' => 1],
        ['category' => 'other', 'label' => 'Other / not categorised', 'defects_count' => 2, 'critical_count' => 1, 'assets_count' => 1],
    ])->and($response->json('meta'))->toBe([
        'days' => 90, 'from' => now('Asia/Manila')->subDays(90)->startOfDay()->toIso8601String(), 'defects_count' => 6, 'inspections_count' => 3,
    ]);
});

it('tells no defects apart from no inspections', function (): void {
    $this->actingAs($this->manager)->getJson(DEFECT_CAUSES_URL)->assertOk()
        ->assertJsonPath('data', [])->assertJsonPath('meta.inspections_count', 0);

    causeInspection($this->manager, causeUnit('TRK-CLEAN'), [['fluids', 'good']]);

    $this->actingAs($this->manager)->getJson(DEFECT_CAUSES_URL)->assertOk()
        ->assertJsonPath('data', [])->assertJsonPath('meta.inspections_count', 1);
});

it('follows the asset filters of the history lists', function (): void {
    causeInspection($this->manager, causeUnit('TRK-FILTER'), [['fluids', 'critical']]);
    causeInspection($this->manager, causeUnit('CRN-FILTER', 'mobile_crane'), [['hydraulics', 'critical']]);
    $as = $this->actingAs($this->manager);

    $as->getJson(DEFECT_CAUSES_URL.'?scope=fleet')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.category', 'fluids');
    $as->getJson(DEFECT_CAUSES_URL.'?category=mobile_cranes')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.category', 'hydraulics');
    $as->getJson(DEFECT_CAUSES_URL.'?search=trk-filter')->assertOk()->assertJsonPath('meta.inspections_count', 1);
    $as->getJson(DEFECT_CAUSES_URL.'?scope=nope')->assertUnprocessable();
    $as->getJson(DEFECT_CAUSES_URL.'?search[]=a')->assertUnprocessable();
});

it('shows nothing of units the user may not see', function (): void {
    causeInspection($this->manager, causeUnit('TRK-PRIVATE'), [['fluids', 'critical']]);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $this->getJson(DEFECT_CAUSES_URL)->assertUnauthorized();
    $this->actingAs($operator)->getJson(DEFECT_CAUSES_URL)->assertForbidden();
    $this->actingAs(User::factory()->create())->getJson(DEFECT_CAUSES_URL)->assertOk()
        ->assertJsonPath('data', [])->assertJsonPath('meta.inspections_count', 0);
});

it('starts the 90 days at midnight in Manila, not in UTC', function (): void {
    $this->travelTo('2026-12-30 12:00:00');
    $truck = causeUnit('TRK-EDGE');
    // Oct 1, 01:00 in Manila is inside the window; Sep 30, 23:00 is not.
    causeInspection($this->manager, $truck, [['fluids', 'critical']])->update(['completed_at' => '2026-09-30 17:00:00']);
    causeInspection($this->manager, $truck, [['hydraulics', 'critical']])->update(['completed_at' => '2026-09-30 15:00:00']);

    $this->actingAs($this->manager)->getJson(DEFECT_CAUSES_URL)->assertOk()
        ->assertJsonPath('meta.from', '2026-10-01T00:00:00+08:00')
        ->assertJsonPath('meta.inspections_count', 1)
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.category', 'fluids');
});
