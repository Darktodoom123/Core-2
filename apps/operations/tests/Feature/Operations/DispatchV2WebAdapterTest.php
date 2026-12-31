<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\ApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchReadinessBlockerCode;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanApproval;
use App\Modules\Dispatch\Models\DispatchPlanRequirementSlot;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Queries\DispatchReadinessResourceEvaluator;
use App\Modules\Dispatch\Services\DispatchLeadCommandService;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    config([
        'dispatch.v2_commands_enabled' => true,
        'dispatch.phase3_commands_enabled' => true,
    ]);
    $this->seed(RolePermissionSeeder::class);
});

function createWebAdapterFixture(string $reference = 'WEB-JOB-001'): array
{
    /** @var User $dispatcher */
    $dispatcher = User::factory()->create(['name' => 'Web Dispatcher', 'is_active' => true]);
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);

    /** @var User $manager */
    $manager = User::factory()->create(['name' => 'Web Manager', 'is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    /** @var User $worker */
    $worker = User::factory()->create(['name' => 'Web Worker', 'is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);

    PersonnelCredential::query()->create([
        'user_id' => $worker->id,
        'kind' => 'driver_license',
        'credential_number' => 'WEB-DL-'.$worker->id,
        'credential_type' => 'professional',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    $job = DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Web Logistics',
        'title' => 'Web Interface Dispatch',
        'site' => 'Zone 1',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(2),
        'version' => 1,
        'created_by' => $dispatcher->id,
    ]);

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $dispatcher->id,
        'compatibility_state' => 'v2_command',
    ]);

    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $job->id,
        'status' => DispatchAttemptStatus::Draft,
        'scheduled_start' => $job->scheduled_start,
        'scheduled_end' => $job->scheduled_end,
        'version' => 1,
        'created_by' => $dispatcher->id,
    ]);

    $plan = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Approved,
        'snapshot' => ['mandatory_assignments' => [['slot' => 'driver', 'assignment_type' => 'driver']]],
        'content_hash' => hash('sha256', 'web-plan-'.$attempt->id),
        'submitted_by' => $dispatcher->id,
        'submitted_at' => now(),
        'created_by' => $dispatcher->id,
    ]);

    DispatchPlanApproval::query()->create([
        'plan_version_id' => $plan->id,
        'kind' => 'plan_version',
        'status' => DispatchPlanApprovalStatus::Approved,
        'requested_by' => $dispatcher->id,
        'decided_by' => $manager->id,
        'decided_at' => now(),
        'reason' => 'Approved for web adapter test',
    ]);

    $offer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $plan->id,
        'workspace_key' => 'operations',
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'offered_at' => now(),
        'accepted_at' => now(),
        'created_by' => $dispatcher->id,
    ]);

    $attempt->update([
        'designated_lead_offer_id' => $offer->id,
        'lead_designated_by' => $dispatcher->id,
        'lead_designated_at' => now(),
    ]);

    return compact('dispatcher', 'manager', 'worker', 'job', 'handoff', 'attempt', 'plan', 'offer');
}

it('routes web activate workflow through DispatchV2Commands::dispatch', function (): void {
    $fixture = createWebAdapterFixture();

    $response = $this->actingAs($fixture['dispatcher'])
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/activate", [
            'version' => 1,
        ]);

    $response->assertSessionDoesntHaveErrors();
    $response->assertRedirect();
    expect($fixture['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Dispatched)
        ->and($fixture['job']->fresh()->status)->toBe(DispatchStatus::Dispatched);
});

it('routes web cancel workflow through DispatchV2Commands::cancel', function (): void {
    $fixture = createWebAdapterFixture();

    $response = $this->actingAs($fixture['dispatcher'])
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/cancel", [
            'version' => 1,
            'reason' => 'Web cancellation reason',
        ]);

    $response->assertRedirect();
    expect($fixture['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Cancelled);
});

it('routes web reopen workflow through DispatchV2Commands::reopen', function (): void {
    $fixture = createWebAdapterFixture();
    $commands = app(DispatchV2Commands::class);
    $commands->cancel($fixture['dispatcher'], $fixture['attempt'], DispatchV2Mutation::forVersion(1, reason: 'Web cancel'));
    // The cancel endpoint moves the job with the attempt; mirror it here.
    $fixture['job']->transitionTo(DispatchStatus::Cancelled);
    $fixture['attempt']->refresh();

    $response = $this->actingAs($fixture['manager'])
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/reopen", [
            // The page sends the dispatch job's version, not the execution attempt's.
            'version' => $fixture['job']->fresh()->version,
            'reason' => 'Web reopen reason',
        ]);

    $response->assertRedirect();
    expect(DispatchExecutionAttempt::query()->where('handoff_id', $fixture['handoff']->id)->count())->toBe(2);
    expect($fixture['job']->fresh()->version)->toBe($fixture['job']->version + 1);
});

it('routes web archive workflow through DispatchV2Commands::archive', function (): void {
    $fixture = createWebAdapterFixture();
    $commands = app(DispatchV2Commands::class);
    $commands->cancel($fixture['dispatcher'], $fixture['attempt'], DispatchV2Mutation::forVersion(1, reason: 'Web cancel'));
    $fixture['attempt']->refresh();

    /** @var User $admin */
    $admin = User::factory()->create(['name' => 'Web Admin', 'is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $response = $this->actingAs($admin)
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/archive", [
            'version' => $fixture['attempt']->version,
            'reason' => 'Web archive reason',
        ]);

    $response->assertRedirect();
    expect($fixture['attempt']->fresh()->archived_at)->not->toBeNull();
    expect($fixture['job']->fresh()?->trashed())->toBeTrue();
});

it('rolls back the V2 web archive when the dispatch job cannot be soft-deleted', function (): void {
    $fixture = createWebAdapterFixture();
    $commands = app(DispatchV2Commands::class);
    $commands->cancel($fixture['dispatcher'], $fixture['attempt'], DispatchV2Mutation::forVersion(1, reason: 'Web cancel'));
    $fixture['attempt']->refresh();

    /** @var User $admin */
    $admin = User::factory()->create(['name' => 'Web Admin', 'is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    DispatchJob::deleting(function (): void {
        throw new RuntimeException('soft delete failed');
    });

    $this->withoutExceptionHandling();
    expect(fn () => $this->actingAs($admin)
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/archive", [
            'version' => $fixture['attempt']->version,
            'reason' => 'Web archive reason',
        ]))->toThrow(RuntimeException::class, 'soft delete failed');

    expect($fixture['attempt']->fresh()->archived_at)->toBeNull();
    expect($fixture['job']->fresh()?->trashed())->toBeFalse();
});

it('decides a web approval request without touching the V2 plan', function (): void {
    $fixture = createWebAdapterFixture();
    $fixture['plan']->update(['status' => DispatchPlanVersionStatus::Submitted]);

    $approvalRequest = ApprovalRequest::query()->create([
        'subject_type' => DispatchJob::class,
        'subject_id' => $fixture['job']->id,
        'kind' => 'plan_version',
        'status' => ApprovalStatus::Pending,
        'requested_by' => $fixture['dispatcher']->id,
    ]);

    $planApproval = DispatchPlanApproval::query()->create([
        'plan_version_id' => $fixture['plan']->id,
        'approval_request_id' => $approvalRequest->id,
        'kind' => 'plan_version',
        'status' => DispatchPlanApprovalStatus::Pending,
        'requested_by' => $fixture['dispatcher']->id,
    ]);

    $response = $this->actingAs($fixture['manager'])
        ->post("/operations/approval-requests/{$approvalRequest->id}/decision", [
            'status' => 'approved',
            'reason' => 'Approved via web UI',
        ]);

    $response->assertRedirect();
    expect($approvalRequest->fresh()->status)->toBe(ApprovalStatus::Approved)
        ->and($fixture['plan']->fresh()->status)->toBe(DispatchPlanVersionStatus::Submitted)
        ->and($planApproval->fresh()->status)->toBe(DispatchPlanApprovalStatus::Pending);
});

it('closes assignments and emits audit and notification on V2 cancel, and keeps assignments open on V2 complete', function (): void {
    Queue::fake();
    $fixture = createWebAdapterFixture();
    $asset = OperationalAsset::query()->create([
        'code' => 'V2-PARITY-1',
        'name' => 'V2 Parity Crane',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);
    $pAssign = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $fixture['job']->id,
        'user_id' => $fixture['worker']->id,
        'assignment_type' => 'driver',
        'assigned_by' => $fixture['dispatcher']->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);
    $aAssign = DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $fixture['job']->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'truck',
        'assigned_by' => $fixture['dispatcher']->id,
    ]);
    $unitLink = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $fixture['worker']->id,
        'dispatch_job_id' => $fixture['job']->id,
        'linked_at' => now(),
    ]);
    $handover = EquipmentHandover::query()->create([
        'dispatch_job_id' => $fixture['job']->id,
        'outgoing_user_id' => $fixture['worker']->id,
        'asset_code' => $asset->code,
        'handover_token_hash' => hash('sha256', 'tok-v2-cancel'),
        'pin_hash' => hash('sha256', 'pin-v2-cancel'),
        'wrong_pin_attempts' => 0,
        'payload' => ['asset_code' => $asset->code],
        'expires_at' => now()->addMinutes(15),
    ]);

    $this->actingAs($fixture['dispatcher'])
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/cancel", [
            'version' => $fixture['job']->version,
            'reason' => 'Parity cancel check',
        ])
        ->assertRedirect();

    $cancelledJob = $fixture['job']->fresh();
    expect($cancelledJob->status)->toBe(DispatchStatus::Cancelled)
        ->and($pAssign->fresh()->active_until?->toIso8601String())->toBe($cancelledJob->cancelled_at?->toIso8601String())
        ->and($aAssign->fresh()->active_until?->toIso8601String())->toBe($cancelledJob->cancelled_at?->toIso8601String())
        ->and($unitLink->fresh()->release_reason)->toBe(UnitLinkReleaseReason::DispatchCancelled)
        ->and($handover->fresh()->cancelled_at)->not->toBeNull()
        ->and(AuditEvent::query()->where('action', 'dispatch.cancelled')->where('subject_id', $cancelledJob->id)->exists())->toBeTrue();

    Queue::assertPushed(SendQueuedNotificationJob::class);

    // Optional-reason V2 reopen succeeds and records dispatch.reopened on DispatchJob.
    $this->actingAs($fixture['manager'])
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/reopen", [
            'version' => $cancelledJob->version,
            'reason' => null,
        ])
        ->assertRedirect();

    expect($fixture['job']->fresh()->status)->toBe(DispatchStatus::Draft)
        ->and(AuditEvent::query()->where('action', 'dispatch.reopened')->where('subject_id', $cancelledJob->id)->exists())->toBeTrue();

    // V2 completion keeps active_until NULL while releasing UnitLink & cancelling pending handovers.
    $fixture2 = createWebAdapterFixture('WEB-JOB-002');
    $fixture2['job']->update(['status' => DispatchStatus::Working]);
    $fixture2['attempt']->update(['status' => DispatchAttemptStatus::Working]);
    $pAssign2 = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $fixture2['job']->id,
        'user_id' => $fixture2['worker']->id,
        'assignment_type' => 'driver',
        'assigned_by' => $fixture2['dispatcher']->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);
    $aAssign2 = DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $fixture2['job']->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'truck',
        'assigned_by' => $fixture2['dispatcher']->id,
    ]);
    $unitLink2 = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $fixture2['worker']->id,
        'dispatch_job_id' => $fixture2['job']->id,
        'linked_at' => now(),
    ]);
    $handover2 = EquipmentHandover::query()->create([
        'dispatch_job_id' => $fixture2['job']->id,
        'outgoing_user_id' => $fixture2['worker']->id,
        'asset_code' => $asset->code,
        'handover_token_hash' => hash('sha256', 'tok-v2-complete'),
        'pin_hash' => hash('sha256', 'pin-v2-complete'),
        'wrong_pin_attempts' => 0,
        'payload' => ['asset_code' => $asset->code],
        'expires_at' => now()->addMinutes(15),
    ]);

    app(DispatchV2Commands::class)->progress(
        $fixture2['worker'],
        $fixture2['attempt'],
        DispatchAttemptStatus::Completed,
        DispatchV2Mutation::forVersion($fixture2['attempt']->version),
    );
    $fixture2['job']->transitionTo(DispatchStatus::Completed);

    expect($pAssign2->fresh()->active_until)->toBeNull()
        ->and($aAssign2->fresh()->active_until)->toBeNull()
        ->and($unitLink2->fresh()->release_reason)->toBe(UnitLinkReleaseReason::DispatchCompleted)
        ->and($handover2->fresh()->cancelled_at)->not->toBeNull();

    // Terminal jobs are excluded from DispatchAssetUsageConflictChecker & EloquentDispatchScheduleReader.
    $assessment = app(OperationalAssetAvailability::class)->assess(new AssetUsageRequest(
        assetId: $asset->id,
        usageType: AssetUsageType::DispatchAssign,
        windowStart: $fixture2['job']->scheduled_start->toImmutable(),
        windowEnd: $fixture2['job']->scheduled_end->toImmutable(),
    ));
    expect(collect($assessment->conflicts)->pluck('code')->all())->not->toContain('dispatch.assignment_overlap');
});

it('archives a V2 draft dispatch, bumps version, records dispatch.archived, and exposes Proposed -> Offered API', function (): void {
    $fixture = createWebAdapterFixture();
    $fixture['offer']->update(['status' => DispatchAssignmentOfferStatus::Proposed, 'offered_at' => null]);
    $fixture['attempt']->update(['designated_lead_offer_id' => null]);

    app('auth')->forgetGuards();
    $this->withToken($fixture['dispatcher']->createToken('disp-offer', ['api-token'])->plainTextToken)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/offers/{$fixture['offer']->id}/offer", [
            'version' => $fixture['attempt']->version,
        ])
        ->assertOk()
        ->assertJsonPath('data.offer.status', 'offered');
    app('auth')->forgetGuards();

    expect($fixture['offer']->fresh()->status)->toBe(DispatchAssignmentOfferStatus::Offered)
        ->and($fixture['offer']->fresh()->offered_at)->not->toBeNull();

    $admin = User::factory()->create(['name' => 'Draft Admin', 'is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $this->actingAs($admin)
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/archive", [
            'reason' => 'Draft no longer needed',
        ])
        ->assertRedirect('/');

    $archivedJob = DispatchJob::withTrashed()->findOrFail($fixture['job']->id);
    expect($archivedJob->trashed())->toBeTrue()
        ->and($archivedJob->version)->toBe(2)
        ->and($fixture['attempt']->fresh()->archived_at)->not->toBeNull()
        ->and($fixture['offer']->fresh()->status)->toBe(DispatchAssignmentOfferStatus::Withdrawn)
        ->and(AuditEvent::query()->where('action', 'dispatch.archived')->where('subject_id', $archivedJob->id)->exists())->toBeTrue();
});

it('activates V2 web dispatch atomically using independent job and attempt versions and records dispatch.activated', function (): void {
    $fixture = createWebAdapterFixture('WEB-V2-VER-1');
    $fixture['job']->update(['version' => 4]);
    $fixture['attempt']->update(['version' => 2]);

    $this->actingAs($fixture['dispatcher'])
        ->post("/operations/dispatch-jobs/{$fixture['job']->id}/activate", [
            'version' => 4,
        ])
        ->assertSessionDoesntHaveErrors()
        ->assertRedirect();

    expect($fixture['job']->fresh()->status)->toBe(DispatchStatus::Dispatched)
        ->and($fixture['job']->fresh()->version)->toBe(5)
        ->and($fixture['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Dispatched)
        ->and($fixture['attempt']->fresh()->version)->toBe(3)
        ->and(AuditEvent::query()->where('action', 'dispatch.activated')->where('subject_id', $fixture['job']->id)->exists())->toBeTrue();
});

it('auto-closes pending reassignment approvals on V2 cancel, complete, and archive', function (): void {
    $cancelFix = createWebAdapterFixture('WEB-AUTOCLOSE-C');
    $cancelApproval = ApprovalRequest::query()->create([
        'subject_type' => $cancelFix['job']->getMorphClass(),
        'subject_id' => $cancelFix['job']->id,
        'kind' => 'reassignment_override',
        'status' => ApprovalStatus::Pending,
        'requested_by' => $cancelFix['dispatcher']->id,
    ]);
    $this->actingAs($cancelFix['dispatcher'])
        ->post("/operations/dispatch-jobs/{$cancelFix['job']->id}/cancel", [
            'version' => $cancelFix['job']->version,
            'reason' => 'Close pending approval',
        ])
        ->assertRedirect();
    expect($cancelApproval->fresh()->status)->toBe(ApprovalStatus::Rejected)
        ->and(AuditEvent::query()->where('action', 'approval.auto_closed')->where('subject_id', $cancelApproval->id)->exists())->toBeTrue();

    $completeFix = createWebAdapterFixture('WEB-AUTOCLOSE-DONE');
    $completeFix['job']->update(['status' => DispatchStatus::Working]);
    $completeFix['attempt']->update(['status' => DispatchAttemptStatus::Working]);
    $completeApproval = ApprovalRequest::query()->create([
        'subject_type' => $completeFix['job']->getMorphClass(),
        'subject_id' => $completeFix['job']->id,
        'kind' => 'reassignment_override',
        'status' => ApprovalStatus::Pending,
        'requested_by' => $completeFix['dispatcher']->id,
    ]);
    app(DispatchV2Commands::class)->progress(
        $completeFix['worker'],
        $completeFix['attempt'],
        DispatchAttemptStatus::Completed,
        DispatchV2Mutation::forVersion($completeFix['attempt']->version),
    );
    expect($completeApproval->fresh()->status)->toBe(ApprovalStatus::Rejected);

    $archiveFix = createWebAdapterFixture('WEB-AUTOCLOSE-ARCH');
    $archiveApproval = ApprovalRequest::query()->create([
        'subject_type' => $archiveFix['job']->getMorphClass(),
        'subject_id' => $archiveFix['job']->id,
        'kind' => 'reassignment_override',
        'status' => ApprovalStatus::Pending,
        'requested_by' => $archiveFix['dispatcher']->id,
    ]);
    $admin = User::factory()->create(['name' => 'Archive Admin', 'is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    $this->actingAs($admin)
        ->post("/operations/dispatch-jobs/{$archiveFix['job']->id}/archive", ['reason' => 'Closing out'])
        ->assertRedirect();
    expect($archiveApproval->fresh()->status)->toBe(ApprovalStatus::Rejected);
});

it('blocks V2 progress on locked out asset before operational override bypass', function (): void {
    $fixture = createWebAdapterFixture('WEB-V2-LOCKOUT');
    $asset = OperationalAsset::query()->create([
        'code' => 'V2-LCK-1',
        'name' => 'Locked Crane',
        'kind' => 'crane',
        'status' => AssetStatus::AwaitingParts,
    ]);
    $fixture['job']->update(['status' => DispatchStatus::EnRoute]);
    $fixture['attempt']->update(['status' => DispatchAttemptStatus::EnRoute]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $fixture['job']->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $fixture['dispatcher']->id,
    ]);

    expect(fn () => app(DispatchV2Commands::class)->progress(
        $fixture['manager'],
        $fixture['attempt'],
        DispatchAttemptStatus::Arrived,
        DispatchV2Mutation::forVersion($fixture['attempt']->version, reason: 'Try override', payload: ['operational_override' => true]),
    ))->toThrow(DispatchV2CommandException::class, 'V2-LCK-1');
});

it('enforces operator_certification for V2 lead, operator, foreman, and field_foreman offers and allowlists types', function (string $type): void {
    $fixture = createWebAdapterFixture('WEB-CRED-'.$type);
    $noCert = User::factory()->create(['name' => 'No Cert Worker', 'is_active' => true]);
    $noCert->syncRoles([RoleName::CraneOperator->value]);

    // Propose rejects unknown assignment_type
    app('auth')->forgetGuards();
    $token = $fixture['dispatcher']->createToken('disp-types', ['api-token'])->plainTextToken;
    $this->withToken($token)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/offers", [
            'user_id' => $noCert->id,
            'assignment_type' => 'invalid_role',
            'version' => $fixture['attempt']->version,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('assignment_type');

    // Propose accepts valid V2 role
    $this->withToken($token)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/offers", [
            'user_id' => $noCert->id,
            'assignment_type' => $type,
            'is_mandatory' => true,
            'version' => $fixture['attempt']->version,
        ])
        ->assertOk();
    app('auth')->forgetGuards();

    $offer = $fixture['attempt']->offers()->where('user_id', $noCert->id)->sole();
    $offer->update(['status' => DispatchAssignmentOfferStatus::Accepted, 'accepted_at' => now()]);

    $blockers = app(DispatchReadinessResourceEvaluator::class)->evaluate(
        $fixture['attempt']->fresh(),
        $fixture['plan'],
        $fixture['attempt']->offers()->get(),
    );
    expect(collect($blockers)->contains(fn ($b) => $b->code === DispatchReadinessBlockerCode::PersonnelCredentialMissing))->toBeTrue();

    // Designating uncertified worker as lead fails
    $fixture['attempt']->update(['designated_lead_offer_id' => null]);
    expect(fn () => app(DispatchLeadCommandService::class)->designate(
        $fixture['dispatcher'],
        $fixture['attempt']->fresh(),
        DispatchV2Mutation::forVersion($fixture['attempt']->fresh()->version, reason: 'Try uncertified lead', payload: ['offer_id' => $offer->id]),
    ))->toThrow(DispatchV2CommandException::class);

    // Granting operator_certification clears eligibility
    PersonnelCredential::query()->create([
        'user_id' => $noCert->id,
        'kind' => 'operator_certification',
        'credential_number' => 'OC-'.$type.'-'.$noCert->id,
        'credential_type' => 'TESDA',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);
    $check = app(DispatchResourceEligibility::class)->personnel($noCert->fresh(), $type, $fixture['job']);
    expect($check['eligible'])->toBeTrue()
        ->and($check['credential']['kind'])->toBe('operator_certification');
})->with(['operator', 'lead', 'foreman', 'field_foreman']);

/**
 * A V2 job whose crew and crane live only in its execution plan.
 *
 * @return array<string, mixed>
 */
function createV2CraneTypeFixture(): array
{
    $fixture = createWebAdapterFixture('WEB-CRANE-TYPE');
    $fixture['worker']->personnelCredentials()->create([
        'kind' => 'operator_certification', 'credential_number' => 'WEB-OP', 'credential_type' => 'Tower crane', 'status' => 'active',
        'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(),
    ]);
    $fixture['plan']->update(['snapshot' => ['mandatory_assignments' => [['slot' => 'crane_operator', 'assignment_type' => 'crane_operator']]]]);
    $fixture['offer']->update(['assignment_type' => 'crane_operator']);
    $crane = OperationalAsset::query()->create(['code' => 'WEB-MC', 'name' => 'Mobile crane', 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    clearDispatchAsset($crane);
    DispatchPlanRequirementSlot::query()->create([
        'attempt_id' => $fixture['attempt']->id, 'plan_version_id' => $fixture['plan']->id, 'workspace_key' => 'operations', 'kind' => 'asset',
        'slot_key' => 'asset_'.$crane->id, 'assignment_type' => 'mobile_crane', 'is_mandatory' => true, 'operational_asset_id' => $crane->id, 'created_by' => $fixture['dispatcher']->id,
    ]);

    return $fixture;
}

it('asks for the crane type tick when it activates through V2, and undoes everything without it', function (): void {
    $fixture = createV2CraneTypeFixture();
    $url = "/operations/dispatch-jobs/{$fixture['job']->id}/activate";
    $key = "crane_type_confirmations.{$fixture['worker']->id}.mobile_cranes";

    $this->actingAs($fixture['dispatcher'])->post($url, ['version' => 1])->assertSessionHasErrors($key);
    expect($fixture['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Draft)
        ->and($fixture['attempt']->fresh()->version)->toBe(1)
        ->and($fixture['job']->fresh()->status)->toBe(DispatchStatus::Draft);

    $this->post($url, ['version' => 1, 'crane_type_confirmations' => [['user_id' => $fixture['worker']->id, 'crane_type' => 'mobile_cranes']]])->assertSessionHasNoErrors();
    expect($fixture['job']->fresh()->status)->toBe(DispatchStatus::Dispatched)
        ->and(AuditEvent::query()->where('action', 'dispatch.crane_type_confirmed')->sole()->after)->toMatchArray(['path' => 'activate', 'asset_codes' => ['WEB-MC'], 'version' => 2]);
});

it('dispatches through the v2 API without asking and records that nobody confirmed', function (): void {
    $fixture = createV2CraneTypeFixture();

    $response = $this->withToken($fixture['dispatcher']->createToken('api', ['api-token'])->plainTextToken)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/dispatch", ['version' => 1])->assertOk();

    expect($response->getContent())->not->toContain('crane_type')
        ->and(AuditEvent::query()->where('action', 'dispatch.crane_type_unconfirmed')->sole()->after)
        ->toMatchArray(['user_id' => $fixture['worker']->id, 'path' => 'api_v2_dispatch', 'job_crane_types' => ['mobile_cranes']]);
});

it('records a mismatch of every crane operating type when the v2 API sends the job', function (string $type): void {
    $fixture = createV2CraneTypeFixture();
    $fixture['plan']->update(['snapshot' => ['mandatory_assignments' => [['slot' => $type, 'assignment_type' => $type]]]]);
    $fixture['offer']->update(['assignment_type' => $type]);

    $this->withToken($fixture['dispatcher']->createToken('api', ['api-token'])->plainTextToken)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/dispatch", ['version' => 1])->assertOk();

    expect(AuditEvent::query()->where('action', 'dispatch.crane_type_unconfirmed')->sole()->after)
        ->toMatchArray(['user_id' => $fixture['worker']->id, 'path' => 'api_v2_dispatch']);
})->with(['operator', 'lead', 'foreman', 'field_foreman']);

it('records an unconfirmed mismatch when an offer is accepted on a sent job, once and never before it is sent', function (string $certificate, bool $isSent, int $events): void {
    $fixture = createV2CraneTypeFixture();
    $fixture['worker']->personnelCredentials()->where('kind', 'operator_certification')->update(['credential_type' => 'Mobile crane']);
    if ($isSent) {
        $this->withToken($fixture['dispatcher']->createToken('api', ['api-token'])->plainTextToken)
            ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/dispatch", ['version' => 1])->assertOk();
        app('auth')->forgetGuards();
    }
    $late = User::factory()->create(['name' => 'Late Lina']);
    $late->syncRoles([RoleName::CraneOperator->value]);
    $late->personnelCredentials()->create(['kind' => 'operator_certification', 'credential_number' => 'LATE-OP', 'credential_type' => $certificate, 'status' => 'active', 'expires_at' => now()->addYear()]);
    $offer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $fixture['attempt']->id, 'plan_version_id' => $fixture['plan']->id, 'workspace_key' => 'operations', 'user_id' => $late->id,
        'assignment_type' => 'foreman', 'is_mandatory' => false, 'status' => DispatchAssignmentOfferStatus::Offered, 'offered_at' => now(), 'created_by' => $fixture['dispatcher']->id,
    ]);

    $response = $this->withToken($late->createToken('late', ['api-token'])->plainTextToken)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/offers/{$offer->id}/accept", ['version' => $fixture['attempt']->fresh()->version])->assertOk();

    $audit = AuditEvent::query()->where('action', 'dispatch.crane_type_unconfirmed')->get();
    expect($response->getContent())->not->toContain('crane_type')->and($audit)->toHaveCount($events);
    if ($events === 1) {
        expect((int) $audit[0]->subject_id)->toBe($fixture['job']->id)
            ->and($audit[0]->after)->toMatchArray(['user_id' => $late->id, 'path' => 'offer_accept', 'job_crane_types' => ['mobile_cranes'], 'asset_codes' => ['WEB-MC']]);
    }
})->with([['Tower crane', true, 1], ['Mobile crane', true, 0], ['TESDA', true, 0], ['Tower crane', false, 0]]);

it('does not repeat on acceptance what was recorded when the job was sent', function (): void {
    $fixture = createV2CraneTypeFixture();
    $offer = $fixture['offer'];
    $offer->update(['status' => DispatchAssignmentOfferStatus::Offered, 'accepted_at' => null]);
    $fixture['attempt']->update(['status' => DispatchAttemptStatus::Dispatched]);
    $fixture['job']->update(['status' => DispatchStatus::Dispatched]);
    app(CraneTypeConfirmations::class)->recordUnconfirmed($fixture['dispatcher'], $fixture['job'], app(CraneTypeConfirmations::class)->current($fixture['job'], $fixture['attempt']), 'api_v2_dispatch');

    $this->withToken($fixture['worker']->createToken('w', ['api-token'])->plainTextToken)
        ->postJson("/api/v2/dispatch-jobs/{$fixture['job']->id}/offers/{$offer->id}/accept", ['version' => 1])->assertOk();

    expect(AuditEvent::query()->where('action', 'dispatch.crane_type_unconfirmed')->sole()->after['path'])->toBe('api_v2_dispatch');
});
