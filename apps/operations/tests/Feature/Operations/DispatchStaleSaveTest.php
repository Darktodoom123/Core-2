<?php

declare(strict_types=1);

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('refuses a save from an out-of-date screen in plain words and saves nothing', function (string $path, array $extra) {
    $this->seed(RolePermissionSeeder::class);
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $job = DispatchJob::query()->create([
        'reference' => 'CON-9901',
        'client' => 'Arcwell',
        'title' => 'Two tabs',
        'site' => 'Quezon City',
        'scheduled_start' => now()->addDays(3)->startOfHour(),
        'scheduled_end' => now()->addDays(3)->startOfHour()->addHours(3),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
    ]);
    $job->forceFill(['version' => 2])->save();

    $this->actingAs($manager)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/dispatch-jobs/{$job->id}/{$path}", [
            'personnel' => [['user_id' => $operator->id, 'assignment_type' => 'crane_operator']],
            'assets' => [],
            'version' => 1,
            ...$extra,
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}")
        ->assertSessionHasErrors([
            'version' => 'Someone else changed this dispatch. Refresh to see the latest.',
        ]);

    expect(DispatchPersonnelAssignment::query()->count())->toBe(0)
        ->and($job->refresh()->version)->toBe(2);
})->with([
    'assign' => ['assignments', []],
    'reassign' => ['reassign', ['end_personnel_assignment_ids' => [], 'end_asset_assignment_ids' => []]],
]);
