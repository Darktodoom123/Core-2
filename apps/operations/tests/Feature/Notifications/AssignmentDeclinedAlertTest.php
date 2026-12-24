<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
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

it('closes active_until, clears designated lead, emits alert, and skips stale terminal offers on V2 rejection', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $worker = User::factory()->create(['is_active' => true, 'name' => 'Elena Operator']);
    $worker->syncRoles([RoleName::CraneOperator->value]);

    $job = DispatchJob::query()->create([
        'reference' => 'DISP-V2-DECLINE',
        'client' => 'Omega Heavy',
        'title' => 'V2 Decline Move',
        'site' => 'Port North',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $manager->id,
    ]);
    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $manager->id,
        'compatibility_state' => 'v2_command',
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $job->id,
        'status' => DispatchAttemptStatus::Dispatched,
        'version' => 1,
        'created_by' => $manager->id,
    ]);
    $plan = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Approved,
        'snapshot' => [],
        'content_hash' => hash('sha256', 'decline-plan'),
        'created_by' => $manager->id,
    ]);
    // Stale terminal offer must be skipped during V1 fallback lookup.
    DispatchAssignmentOffer::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $plan->id,
        'workspace_key' => 'operations',
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Withdrawn,
        'withdrawn_at' => now()->subMinute(),
        'created_by' => $manager->id,
    ]);
    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Pending,
    ]);
    $offer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $plan->id,
        'workspace_key' => 'operations',
        'user_id' => $worker->id,
        'legacy_assignment_id' => $assignment->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Offered,
        'offered_at' => now(),
        'created_by' => $manager->id,
    ]);
    $attempt->update(['designated_lead_offer_id' => $offer->id]);

    $this->withToken($worker->createToken('Mobile V2 Decline')->plainTextToken)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/assignments/{$assignment->id}/response", [
            'response' => 'rejected',
            'reason' => 'Sick leave',
            'version' => 1,
        ])
        ->assertOk();

    expect($offer->fresh()->status)->toBe(DispatchAssignmentOfferStatus::Rejected)
        ->and($assignment->fresh()->active_until)->not->toBeNull()
        ->and($attempt->fresh()->designated_lead_offer_id)->toBeNull()
        ->and(declinedAlertsFor($manager))->toHaveCount(1);
});
