<?php

declare(strict_types=1);

use App\Modules\Dispatch\Models\TowerCraneShiftLog;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->operator = User::factory()->create(['name' => 'Tower Operator']);
    $this->operator->syncRoles([RoleName::CraneOperator->value]);
    $this->crane = OperationalAsset::query()->create([
        'code' => 'TWR-LIST', 'name' => 'Tower crane', 'kind' => 'tower_crane', 'status' => AssetStatus::Available,
    ]);
    foreach (range(1, 27) as $day) {
        TowerCraneShiftLog::query()->create([
            'operational_asset_id' => $this->crane->id, 'operator_id' => $this->operator->id,
            'shift_date' => now()->subDays($day)->toDateString(), 'shift_type' => 'day',
            'pre_climb_passed' => true, 'pre_climb_harness_inspected' => true, 'pre_climb_ladder_cleared' => true,
            'anemometer_verified' => true, 'operating_hours' => 8, 'lift_count' => $day, 'free_slew_engaged' => true,
        ]);
    }
    $this->url = "/operations/equipment/assets/{$this->crane->id}/tower-crane-shift-logs";
});

it('lists the shift logs newest first, 25 a page, for both office roles', function (RoleName $role): void {
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    $first = $this->actingAs($user)->getJson($this->url)->assertOk()
        ->assertJsonCount(25, 'data')
        ->assertJsonPath('total', 27)->assertJsonPath('last_page', 2)->assertJsonPath('per_page', 25)
        ->assertJsonPath('data.0.lift_count', 1)
        ->assertJsonPath('data.0.operator', ['id' => $this->operator->id, 'name' => 'Tower Operator']);
    $second = $this->getJson("{$this->url}?page=2")->assertOk()
        ->assertJsonCount(2, 'data')->assertJsonPath('data.1.lift_count', 27);

    expect(array_intersect($first->json('data.*.id'), $second->json('data.*.id')))->toBe([]);
})->with([RoleName::OperationsManager, RoleName::SystemAdministrator]);

it('refuses users who may not see the crane', function (): void {
    $this->getJson($this->url)->assertUnauthorized();
    $this->actingAs($this->operator)->getJson($this->url)->assertForbidden();
    $assignedOnly = User::factory()->create();
    $assignedOnly->givePermissionTo(PermissionName::EquipmentViewAssigned->value);
    $this->actingAs($assignedOnly)->getJson($this->url)->assertNotFound();
    $this->actingAs(User::factory()->create())->getJson($this->url)->assertForbidden();
});
