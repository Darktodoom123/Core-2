<?php

declare(strict_types=1);

use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\Support\AssignmentFixtures as Fix;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = Fix::manager();
    $this->actingAs($this->manager);
});

it('names the operator the hours are filtered by, even without any shift', function (): void {
    $operator = Fix::operator('Noel Castillo');

    $this->getJson("/operations/hos-shifts?operator_id={$operator->id}")->assertOk()
        ->assertJsonPath('meta.total', 0)
        ->assertJsonPath('meta.operator', ['id' => $operator->id, 'name' => 'Noel Castillo']);
    $this->getJson('/operations/hos-shifts')->assertOk()->assertJsonPath('meta.operator', null);
    $this->getJson("/operations/hos-shifts?operator_id={$this->manager->id}")->assertOk()->assertJsonPath('meta.operator', null);
});

it('refuses list and non-number values', function (string $query): void {
    $this->getJson("/operations/hos-shifts?{$query}")->assertUnprocessable();
})->with(['operator_id[]=1', 'operator_id=abc', 'operator_id=99999999999999999999999', 'days[]=7', 'days=week']);

it('searches the operator name literally', function (): void {
    foreach (['Percent 100% Person', 'Plain Person'] as $name) {
        OperatorShift::query()->create(['user_id' => Fix::operator($name)->id, 'status' => ShiftStatus::COMPLETED, 'started_at' => now()->subDay(), 'ended_at' => now()]);
    }

    $this->getJson('/operations/hos-shifts?search=%25')->assertOk()->assertJsonPath('data.*.operator.name', ['Percent 100% Person']);
});

it('sends the old hours tab on Assign to the hours report', function (string $from, string $to): void {
    $this->get($from)->assertRedirect($to);
})->with([
    ['/?view=assign&assign_tab=hours', '/?view=reports&report=hours'],
    ['/?assign_tab=hours&operator_id=7', '/?view=reports&report=hours&operator_id=7'],
    ['/?view=assign&assign_tab=hours&operator_id=7&flag=near_limit&days=30&search=Ana%20B', '/?view=reports&report=hours&operator_id=7&flag=near_limit&days=30&search=Ana%20B'],
    ['/?view=assign&assign_tab=hours&operator_id[]=7', '/?view=reports&report=hours'],
]);

it('keeps other Assign tabs, and stays put for someone without Reports', function (): void {
    $this->get('/?view=assign&assign_tab=coverage')->assertOk();
    $this->get('/?view=assign&assign_tab[]=hours')->assertOk();

    foreach ([PermissionName::ReportsViewAll, PermissionName::ReportsViewDispatch, PermissionName::FleetViewAll, PermissionName::EquipmentViewAll] as $permission) {
        Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo($permission->value);
    }
    $this->actingAs($this->manager->fresh())->get('/?view=assign&assign_tab=hours')->assertOk();
});
