<?php

use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchEmergencyOverrideStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Models\DispatchEmergencyOverride;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function expireProposedOverridesMigration(): Migration
{
    return require database_path('migrations/2026_10_07_130000_expire_proposed_emergency_overrides.php');
}

function emergencyOverrideFixture(User $creator, DispatchEmergencyOverrideStatus $status): DispatchEmergencyOverride
{
    $job = DispatchJob::query()->create([
        'reference' => 'OVR-MIG-'.uniqid(),
        'client' => 'Override client',
        'title' => 'Override lift',
        'site' => 'Override site',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'priority' => 'emergency',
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
        'version' => 2,
        'created_by' => $creator->id,
    ]);
    $plan = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Approved,
        'snapshot' => [],
        'content_hash' => hash('sha256', 'override-plan-'.$attempt->id),
        'created_by' => $creator->id,
    ]);

    return DispatchEmergencyOverride::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $plan->id,
        'workspace_key' => 'operations',
        'kind' => 'readiness_exception',
        'scope' => ['blocker_codes' => ['pending_mandatory_acceptance']],
        'status' => $status,
        'requested_by' => $creator->id,
        'request_reason' => 'Storm response',
        'expires_at' => now()->addHours(6),
    ]);
}

it('expires overrides still waiting at proposed and audits each one', function (): void {
    $creator = User::factory()->create();
    $proposed = emergencyOverrideFixture($creator, DispatchEmergencyOverrideStatus::Proposed);
    $approved = emergencyOverrideFixture($creator, DispatchEmergencyOverrideStatus::Approved);
    $attemptVersion = $proposed->attempt->version;

    expireProposedOverridesMigration()->up();

    $event = AuditEvent::query()->where('action', 'dispatch.v2.emergency_override.expired_on_retirement')->sole();

    expect($proposed->fresh()->status)->toBe(DispatchEmergencyOverrideStatus::Expired)
        ->and($approved->fresh()->status)->toBe(DispatchEmergencyOverrideStatus::Approved)
        ->and($proposed->attempt->fresh()->version)->toBe($attemptVersion)
        ->and((string) $event->subject_id)->toBe((string) $proposed->id)
        ->and($event->before)->toBe(['status' => 'proposed'])
        ->and($event->after)->toBe(['status' => 'expired'])
        ->and($event->actor_id)->toBeNull();
});

it('does nothing on a second run', function (): void {
    emergencyOverrideFixture(User::factory()->create(), DispatchEmergencyOverrideStatus::Proposed);

    expireProposedOverridesMigration()->up();
    expireProposedOverridesMigration()->up();

    expect(AuditEvent::query()->where('action', 'dispatch.v2.emergency_override.expired_on_retirement')->count())->toBe(1);
});
