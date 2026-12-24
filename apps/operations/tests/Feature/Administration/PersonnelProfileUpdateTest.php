<?php

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);

    $this->admin = User::factory()->create();
    $this->admin->syncRoles([RoleName::SystemAdministrator->value]);

    $this->operator = User::factory()->create(['name' => 'Leave Test Operator']);
    $this->operator->syncRoles([RoleName::CraneOperator->value]);
    $this->operator->personnelProfile()->create(['availability_status' => 'available']);
});

it('puts a person on leave from the web and audits the before and after values', function (): void {
    $this->actingAs($this->admin)
        ->withHeader('X-Inertia', 'true')
        ->from('/operations?view=personnel')
        ->patch("/operations/users/{$this->operator->id}/personnel-profile", [
            'availability_status' => 'on_leave',
            'employee_number' => 'EMP-0042',
            'emergency_contact_name' => 'Maria Santos',
            'emergency_contact_phone' => '+639171234567',
        ])
        ->assertRedirect('/operations?view=personnel')
        ->assertSessionHas('flash', ['tone' => 'success', 'message' => 'Personnel profile updated.']);

    expect($this->operator->personnelProfile()->first())
        ->availability_status->toBe('on_leave')
        ->employee_number->toBe('EMP-0042');

    $event = AuditEvent::query()->where('action', 'personnel.profile_updated')->latest('id')->firstOrFail();

    expect($event->before['availability_status'])->toBe('available')
        ->and($event->after['availability_status'])->toBe('on_leave')
        ->and($event->actor_id)->toBe($this->admin->id);
});

it('still answers JSON clients', function (): void {
    $this->actingAs($this->admin)
        ->patchJson("/operations/users/{$this->operator->id}/personnel-profile", [
            'availability_status' => 'unavailable',
        ])
        ->assertOk()
        ->assertJsonPath('data.availability_status', 'unavailable');
});

it('rejects unknown availability values', function (): void {
    $this->actingAs($this->admin)
        ->patchJson("/operations/users/{$this->operator->id}/personnel-profile", [
            'availability_status' => 'vacation',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('availability_status');
});

it('refuses users who cannot manage personnel', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($manager)
        ->patchJson("/operations/users/{$this->operator->id}/personnel-profile", [
            'availability_status' => 'on_leave',
        ])
        ->assertForbidden();

    expect($this->operator->personnelProfile()->first()->availability_status)->toBe('available');
});
