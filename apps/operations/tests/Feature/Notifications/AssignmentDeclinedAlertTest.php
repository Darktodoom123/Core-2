<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification as AppNotification;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function declinedAlertsFor(User $user): Collection
{
    return AppNotification::query()->where('notifiable_id', $user->id)->get()
        ->filter(fn (AppNotification $n): bool => ($n->data['event'] ?? null) === 'dispatch.assignment_declined')
        ->values();
}

it('alerts dispatchers with the reason when an operator declines an assignment', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $worker = User::factory()->create(['is_active' => true, 'name' => 'Carlo Operator']);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    $job = DispatchJob::query()->create([
        'reference' => 'DISP-DECLINE-1',
        'client' => 'Omega Heavy',
        'title' => 'Crane Move',
        'site' => 'Port South',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $manager->id,
    ]);

    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'rejected',
            'reason' => 'Medical appointment that morning',
            'version' => 1,
        ])
        ->assertOk();

    $alerts = declinedAlertsFor($manager);

    expect($alerts)->toHaveCount(1)
        ->and($alerts->first()->data['dispatch_job_id'])->toBe($job->id)
        ->and($alerts->first()->data['message'])->toContain('Carlo Operator declined DISP-DECLINE-1')
        ->and($alerts->first()->data['message'])->toContain('Medical appointment that morning')
        ->and(declinedAlertsFor($worker))->toBeEmpty();
});

it('does not alert anyone when an operator accepts', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);
    $token = $worker->createToken('Mobile Token')->plainTextToken;

    $job = DispatchJob::query()->create([
        'reference' => 'DISP-ACCEPT-1',
        'client' => 'Omega Heavy',
        'title' => 'Crane Move',
        'site' => 'Port South',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $manager->id,
    ]);

    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'accepted',
            'version' => 1,
        ])
        ->assertOk();

    expect(declinedAlertsFor($manager))->toBeEmpty();
});
