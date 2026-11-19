<?php

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

/** @param array<string, mixed> $overrides */
function assetRegistrationPayload(array $overrides = []): array
{
    return array_merge([
        'code' => 'TRK-REG-001',
        'name' => 'Heavy hauler',
        'kind' => 'truck',
        'subtype' => 'Flatbed tractor',
        'registration_number' => null,
        'serial_number' => null,
        'manufacturer' => 'Volvo',
        'model' => 'FH16',
        'rated_capacity' => null,
        'capacity_unit' => null,
        'purchase_date' => null,
        'location' => 'Main yard',
    ], $overrides);
}

function operationsManagerForRegistration(): User
{
    $user = User::factory()->create();
    $user->syncRoles([RoleName::OperationsManager->value]);

    return $user;
}

dataset('invalid asset registrations', [
    'missing code' => [['code' => null], 'code'],
    'missing name' => [['name' => ''], 'name'],
    'unknown kind' => [['kind' => 'boat'], 'kind'],
    'future purchase date' => [['purchase_date' => now()->addDay()->toDateString()], 'purchase_date'],
    'purchase date in the wrong format' => [['purchase_date' => '15/03/2024'], 'purchase_date'],
    'non-positive rated capacity' => [['rated_capacity' => '-5', 'capacity_unit' => 't'], 'rated_capacity'],
    'rated capacity without a unit' => [['rated_capacity' => '40'], 'capacity_unit'],
]);

it('lets an operations manager register a truck with serial number and purchase date', function () {
    $user = operationsManagerForRegistration();

    $this->actingAs($user)->from('/')->post('/operations/assets', assetRegistrationPayload([
        'code' => 'TRK-REG-0100',
        'registration_number' => 'PLATE-100',
        'serial_number' => 'SN-TRK-0001',
        'purchase_date' => '2024-03-15',
    ]))->assertRedirect('/')->assertSessionHas('flash.tone', 'success');

    $this->assertDatabaseHas('operational_assets', [
        'code' => 'TRK-REG-0100',
        'kind' => 'truck',
        'serial_number' => 'SN-TRK-0001',
        'status' => AssetStatus::Available->value,
    ]);

    $asset = OperationalAsset::query()->where('code', 'TRK-REG-0100')->firstOrFail();
    expect($asset->purchase_date->toDateString())->toBe('2024-03-15');

    $this->assertDatabaseHas('audit_events', [
        'action' => 'asset.registered',
        'subject_id' => $asset->id,
        'actor_id' => $user->id,
    ]);
});

it('lets a system administrator register a tower crane over JSON', function () {
    $user = User::factory()->create();
    $user->syncRoles([RoleName::SystemAdministrator->value]);

    $this->actingAs($user)->postJson('/operations/assets', assetRegistrationPayload([
        'code' => 'CRN-TOWER-01',
        'name' => 'Tower crane 01',
        'kind' => 'tower_crane',
    ]))->assertCreated()->assertJsonPath('data.kind', 'tower_crane');
});

it('forbids a crane operator from registering assets', function () {
    $user = User::factory()->create();
    $user->syncRoles([RoleName::CraneOperator->value]);

    $this->actingAs($user)->post('/operations/assets', assetRegistrationPayload([
        'code' => 'CRN-DENIED-01',
        'kind' => 'crane',
    ]))->assertForbidden();

    expect(OperationalAsset::query()->count())->toBe(0);
    $this->assertDatabaseMissing('audit_events', ['action' => 'asset.registered']);
});

it('forbids registering a crane with only fleet permission but allows a truck', function () {
    $user = User::factory()->create();
    $user->givePermissionTo(['fleet.view_all', 'fleet.update_status']);

    $this->actingAs($user)->post('/operations/assets', assetRegistrationPayload([
        'code' => 'CRN-CROSS-01',
        'name' => 'Mobile crane',
        'kind' => 'mobile_crane',
    ]))->assertForbidden();

    $this->actingAs($user)->post('/operations/assets', assetRegistrationPayload([
        'code' => 'TRK-CROSS-01',
    ]))->assertRedirect();

    $this->assertDatabaseMissing('operational_assets', ['code' => 'CRN-CROSS-01']);
    $this->assertDatabaseHas('operational_assets', ['code' => 'TRK-CROSS-01', 'kind' => 'truck']);
});

it('redirects guests to login and creates nothing', function () {
    $this->post('/operations/assets', assetRegistrationPayload())
        ->assertRedirect(route('login'));

    expect(OperationalAsset::query()->count())->toBe(0);
});

it('rejects invalid input', function (array $overrides, string $field) {
    $this->actingAs(operationsManagerForRegistration())
        ->from('/')
        ->post('/operations/assets', assetRegistrationPayload($overrides))
        ->assertSessionHasErrors($field);

    expect(OperationalAsset::query()->count())->toBe(0);
})->with('invalid asset registrations');

it('rejects a duplicate serial number', function () {
    OperationalAsset::query()->create([
        'code' => 'TRK-SER-001',
        'name' => 'First truck',
        'kind' => 'truck',
        'serial_number' => 'SN-DUP-1',
        'status' => AssetStatus::Available,
    ]);

    $this->actingAs(operationsManagerForRegistration())
        ->from('/')
        ->post('/operations/assets', assetRegistrationPayload([
            'code' => 'TRK-SER-002',
            'serial_number' => 'SN-DUP-1',
        ]))
        ->assertSessionHasErrors('serial_number');

    expect(OperationalAsset::query()->where('serial_number', 'SN-DUP-1')->count())->toBe(1);
});

it('rejects a duplicate code', function () {
    OperationalAsset::query()->create([
        'code' => 'TRK-CODE-001',
        'name' => 'Existing truck',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);

    $this->actingAs(operationsManagerForRegistration())
        ->from('/')
        ->post('/operations/assets', assetRegistrationPayload(['code' => 'TRK-CODE-001']))
        ->assertSessionHasErrors('code');

    expect(OperationalAsset::query()->where('code', 'TRK-CODE-001')->count())->toBe(1);
});

it('allows many assets without a serial number', function () {
    $user = operationsManagerForRegistration();

    $this->actingAs($user)->from('/')->post('/operations/assets', assetRegistrationPayload([
        'code' => 'TRK-NOSER-001',
        'serial_number' => '',
    ]))->assertRedirect('/');

    $this->actingAs($user)->from('/')->post('/operations/assets', assetRegistrationPayload([
        'code' => 'TRK-NOSER-002',
        'serial_number' => '',
    ]))->assertRedirect('/');

    expect(OperationalAsset::query()->whereIn('code', ['TRK-NOSER-001', 'TRK-NOSER-002'])->whereNull('serial_number')->count())->toBe(2);
});

it('records the registration in the audit trail with the registered fields', function () {
    $user = operationsManagerForRegistration();

    $this->actingAs($user)->from('/')->post('/operations/assets', assetRegistrationPayload([
        'code' => 'EQP-AUD-001',
        'name' => 'Audit equipment',
        'kind' => 'equipment',
        'serial_number' => 'SN-AUD-1',
        'purchase_date' => '2023-01-02',
    ]))->assertRedirect('/');

    $event = AuditEvent::query()->where('action', 'asset.registered')->firstOrFail();

    expect($event->after)->toMatchArray([
        'code' => 'EQP-AUD-001',
        'serial_number' => 'SN-AUD-1',
        'purchase_date' => '2023-01-02',
        'status' => AssetStatus::Available->value,
    ]);
});
