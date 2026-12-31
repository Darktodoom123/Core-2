<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->travelTo('2026-12-15 09:00:00 +08:00');
});

function rosterViewer(RoleName $role = RoleName::SystemAdministrator, string $name = 'Zed Admin'): User
{
    $user = User::factory()->create(['name' => $name, 'email_verified_at' => now()]);
    $user->syncRoles([$role->value]);

    return $user;
}

/** @param array<string, mixed> $attributes */
function rosterCredential(User $user, array $attributes = []): void
{
    $user->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_type' => 'TESDA NC-II',
        'credential_number' => 'NC-'.$user->id.'-'.fake()->unique()->numberBetween(1, 999999),
        'issuing_authority' => 'TESDA',
        'status' => 'active',
        ...$attributes,
    ]);
}

it('keeps the roster from everyone who cannot manage users', function (RoleName $role): void {
    $this->actingAs(rosterViewer($role))->getJson('/operations/personnel-credentials')->assertForbidden();
})->with([
    'operations manager' => RoleName::OperationsManager,
    'operator' => RoleName::CraneOperator,
]);

it('refuses a signed-out visitor', function (): void {
    $this->getJson('/operations/personnel-credentials')->assertUnauthorized();
});

it('pages the whole directory 25 rows at a time, past the old 200-person stop', function (): void {
    $admin = rosterViewer();
    User::factory()->count(214)->sequence(fn ($sequence) => [
        'name' => sprintf('Person %03d', $sequence->index + 1),
        // Random names repeat now and then among this many people.
        'username' => sprintf('person.%03d', $sequence->index + 1),
        'email' => sprintf('person.%03d@example.com', $sequence->index + 1),
    ])->create();

    $this->actingAs($admin)->getJson('/operations/personnel-credentials?page=9')
        ->assertOk()
        ->assertJsonPath('meta.total', 215)
        ->assertJsonPath('meta.per_page', 25)
        ->assertJsonPath('meta.last_page', 9)
        ->assertJsonCount(15, 'data')
        ->assertJsonPath('overview.people', 215)
        ->assertJsonPath('overview.missing', 215)
        ->assertJsonCount(215, 'people');
});

it('finds a person beyond the first page by name, number or credential', function (string $search): void {
    $admin = rosterViewer();
    User::factory()->count(30)->sequence(fn ($sequence) => [
        'name' => sprintf('Person %03d', $sequence->index + 1),
        // Random names repeat now and then among this many people.
        'username' => sprintf('person.%03d', $sequence->index + 1),
        'email' => sprintf('person.%03d@example.com', $sequence->index + 1),
    ])->create();
    $target = User::factory()->create(['name' => 'Zz Ramon Cruz', 'email' => 'ramon@example.test']);
    $target->personnelProfile()->create(['employee_number' => 'EMP-7741', 'availability_status' => 'available']);
    rosterCredential($target, ['credential_number' => 'LIC-90210', 'credential_type' => 'Heavy lift']);

    $this->actingAs($admin)->getJson('/operations/personnel-credentials?search='.urlencode($search))
        ->assertOk()
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.user.name', 'Zz Ramon Cruz')
        ->assertJsonPath('data.0.user.credentials.0.credential_number', 'LIC-90210');
})->with(['ramon cruz', 'ramon@example', 'emp-7741', 'lic-90210', 'heavy lift']);

it('puts what needs attention first and counts every status over the searched rows', function (): void {
    $admin = rosterViewer();
    $valid = User::factory()->create(['name' => 'Ana Valid']);
    rosterCredential($valid, ['expires_at' => '2027-12-01']);
    rosterCredential($valid, ['expires_at' => '2027-01-02', 'credential_type' => 'Medical']);
    $expired = User::factory()->create(['name' => 'Ben Expired']);
    rosterCredential($expired, ['expires_at' => '2026-12-01']);

    $this->actingAs($admin)->getJson('/operations/personnel-credentials')
        ->assertOk()
        ->assertJsonPath('data.0.user.name', 'Ben Expired')
        ->assertJsonPath('data.1.user.name', 'Zed Admin')
        ->assertJsonPath('data.1.credential_id', null)
        ->assertJsonPath('counts', ['all' => 4, 'needs_attention' => 2, 'expiring_soon' => 1, 'valid' => 1])
        ->assertJsonPath('overview', ['people' => 3, 'credentials' => 3, 'expired' => 1, 'expiring_soon' => 1, 'missing' => 1]);

    $this->getJson('/operations/personnel-credentials?status=expiring_soon&search=ana')
        ->assertOk()
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.user.name', 'Ana Valid')
        // The other chips still say what the search holds.
        ->assertJsonPath('counts', ['all' => 2, 'needs_attention' => 0, 'expiring_soon' => 1, 'valid' => 1]);
});

it('shows the last page when the asked page has emptied', function (): void {
    $this->actingAs(rosterViewer())->getJson('/operations/personnel-credentials?page=7')
        ->assertOk()
        ->assertJsonPath('meta.current_page', 1)
        ->assertJsonCount(1, 'data');
});

it('rejects a status or page it does not know', function (string $query, string $field): void {
    $this->actingAs(rosterViewer())->getJson('/operations/personnel-credentials?'.$query)
        ->assertUnprocessable()
        ->assertJsonValidationErrors($field);
})->with([
    ['status=everything', 'status'],
    ['page=0', 'page'],
]);
