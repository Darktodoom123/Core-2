<?php

use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanApproval;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function confirmSubmittedPlansMigration(): Migration
{
    return require database_path('migrations/2026_10_07_120000_confirm_submitted_dispatch_plans.php');
}

function submittedPlanFixture(User $creator, DispatchPlanVersionStatus $status): DispatchPlanVersion
{
    $job = DispatchJob::query()->create([
        'reference' => 'PLAN-MIG-'.uniqid(),
        'client' => 'Migration client',
        'title' => 'Migration lift',
        'site' => 'Migration site',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'priority' => 'routine',
        'status' => 'draft',
        'version' => 1,
        'created_by' => $creator->id,
    ]);
    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $creator->id,
        'compatibility_state' => 'v2_command',
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'attempt_number' => 1,
        'status' => DispatchAttemptStatus::Draft,
        'scheduled_start' => $job->scheduled_start,
        'scheduled_end' => $job->scheduled_end,
        'version' => 3,
        'created_by' => $creator->id,
    ]);

    return DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => $status,
        'snapshot' => ['mandatory_assignments' => ['lead']],
        'content_hash' => hash('sha256', 'migration-plan-'.$attempt->id),
        'scheduled_start' => $job->scheduled_start,
        'scheduled_end' => $job->scheduled_end,
        'created_by' => $creator->id,
        'submitted_by' => $creator->id,
        'submitted_at' => now()->subHour(),
        'sealed_at' => now()->subHour(),
    ]);
}

it('confirms plans waiting at submitted, retires their pending approvals, and audits each one', function (): void {
    $creator = User::factory()->create();
    $waiting = submittedPlanFixture($creator, DispatchPlanVersionStatus::Submitted);
    $pending = DispatchPlanApproval::query()->create([
        'plan_version_id' => $waiting->id,
        'kind' => 'plan_approval',
        'status' => DispatchPlanApprovalStatus::Pending,
        'requested_by' => $creator->id,
    ]);
    $draft = submittedPlanFixture($creator, DispatchPlanVersionStatus::Draft);
    $rejected = submittedPlanFixture($creator, DispatchPlanVersionStatus::Rejected);
    $attemptVersion = $waiting->attempt->version;

    confirmSubmittedPlansMigration()->up();

    $event = AuditEvent::query()->where('action', 'dispatch.v2.plan.confirmed_on_retirement')->sole();

    expect($waiting->fresh()->status)->toBe(DispatchPlanVersionStatus::Approved)
        ->and($pending->fresh()->status)->toBe(DispatchPlanApprovalStatus::Superseded)
        ->and($draft->fresh()->status)->toBe(DispatchPlanVersionStatus::Draft)
        ->and($rejected->fresh()->status)->toBe(DispatchPlanVersionStatus::Rejected)
        ->and($waiting->attempt->fresh()->version)->toBe($attemptVersion)
        ->and((string) $event->subject_id)->toBe((string) $waiting->id)
        ->and($event->before)->toBe(['status' => 'submitted'])
        ->and($event->after)->toBe(['status' => 'approved', 'superseded_pending_approvals' => 1])
        ->and($event->actor_id)->toBeNull();
});

it('does nothing on a second run', function (): void {
    $creator = User::factory()->create();
    submittedPlanFixture($creator, DispatchPlanVersionStatus::Submitted);

    confirmSubmittedPlansMigration()->up();
    confirmSubmittedPlansMigration()->up();

    expect(AuditEvent::query()->where('action', 'dispatch.v2.plan.confirmed_on_retirement')->count())->toBe(1);
});
