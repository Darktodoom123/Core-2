<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Http\Middleware\EnsureWebWorkspaceRole;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function fieldOperator(): User
{
    $operator = User::factory()->create(['username' => 'field.operator']);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    return $operator;
}

it('refuses web sign-in for operators with valid credentials', function (): void {
    fieldOperator();

    $this->post('/login', ['username' => 'field.operator', 'password' => 'password'])
        ->assertSessionHasErrors(['username' => EnsureWebWorkspaceRole::MESSAGE]);

    $this->assertGuest();
});

it('does not reveal the role when an operator password is wrong', function (): void {
    fieldOperator();

    $this->post('/login', ['username' => 'field.operator', 'password' => 'wrong-password'])
        ->assertSessionHasErrors(['username' => 'The provided credentials are invalid.']);
});

it('ends an existing operator web session on the next page load', function (): void {
    $this->actingAs(fieldOperator())
        ->get('/')
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors(['username' => EnsureWebWorkspaceRole::MESSAGE]);

    $this->assertGuest('web');
});

it('rejects operator web JSON requests with 403', function (): void {
    $this->actingAs(fieldOperator())
        ->getJson('/operations/fuel-requests')
        ->assertForbidden()
        ->assertJsonPath('error', 'web_access_denied');
});

it('refuses operator web form submissions with 403 and ends the session', function (): void {
    $this->actingAs(fieldOperator())
        ->post('/operations/fuel-requests/1/review', ['decision' => 'approved'])
        ->assertForbidden();

    $this->assertGuest('web');
});

it('keeps office roles on the web workspace', function (RoleName $role): void {
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    $this->actingAs($user)->get('/')->assertOk();
})->with([RoleName::OperationsManager, RoleName::SystemAdministrator]);

it('keeps the mobile API open to operators', function (): void {
    Sanctum::actingAs(fieldOperator(), ['*']);

    $this->getJson('/api/v1/fuel-requests')->assertOk();
});
