<?php

use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchAuditLineage;
use App\Modules\Dispatch\Models\DispatchEmergencyOverride;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanApproval;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Services\DispatchEmergencyOverrideCommandService;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    config(['dispatch.v2_commands_enabled' => true, 'dispatch.phase3_commands_enabled' => true]);
    $this->seed(RolePermissionSeeder::class);
});

function phase3User(RoleName $role, string $name): User
{
    /** @var User $user */
    $user = User::factory()->create(['name' => $name, 'is_active' => true]);
    $user->syncRoles([$role->value]);

    return $user;
}

/** @return array{attempt: DispatchExecutionAttempt, plan: DispatchPlanVersion, dispatcher: User, manager: User, worker: User} */
function phase3Aggregate(bool $approved = false): array
{
    $dispatcher = phase3User(RoleName::OperationsManager, 'Phase 3 Dispatcher');
    $manager = phase3User(RoleName::OperationsManager, 'Phase 3 Manager');
    $worker = phase3User(RoleName::CraneOperator, 'Phase 3 Worker');
    PersonnelCredential::query()->create([
        'user_id' => $worker->id,
        'kind' => 'driver_license',
        'credential_number' => 'P3-DL-'.$worker->id,
        'credential_type' => 'professional',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'P3-'.uniqid(),
        'client' => 'Phase 3 Client',
        'title' => 'Phase 3 dispatch',
        'site' => 'Phase 3 site',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(2),
        'priority' => 'routine',
        'status' => 'draft',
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
        'status' => $approved ? DispatchPlanVersionStatus::Approved : DispatchPlanVersionStatus::Draft,
        'snapshot' => ['mandatory_assignments' => [['slot' => 'driver', 'assignment_type' => 'driver']]],
        'content_hash' => hash('sha256', 'phase3-'.$attempt->id),
        'scheduled_start' => $job->scheduled_start,
        'scheduled_end' => $job->scheduled_end,
        'created_by' => $dispatcher->id,
        'submitted_by' => $dispatcher->id,
        'submitted_at' => now(),
        'sealed_at' => now(),
    ]);
    if ($approved) {
        DispatchPlanApproval::query()->create([
            'plan_version_id' => $plan->id,
            'kind' => 'plan_approval',
            'status' => $approved ? DispatchPlanApprovalStatus::Approved : DispatchPlanApprovalStatus::Pending,
            'requested_by' => $dispatcher->id,
            'request_reason' => 'Phase 3 plan request',
            'decided_by' => $approved ? $manager->id : null,
            'reason' => $approved ? 'Phase 3 plan decision' : null,
            'decided_at' => now(),
        ]);
    }

    return compact('attempt', 'plan', 'dispatcher', 'manager', 'worker');
}

function phase3Mutation(int $version, ?string $key = null, ?string $reason = null, array $payload = []): DispatchV2Mutation
{
    return new DispatchV2Mutation($version, $key, 'operations', $reason, $payload);
}

it('enforces the typed offer lifecycle, actor scope, expected version, replay ownership, and non-cancellation', function (): void {
    $aggregate = phase3Aggregate(true);
    $commands = app(DispatchV2Commands::class);

    $offer = $commands->proposeOffer($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(1, 'offer-create', 'Need a driver', [
        'user_id' => $aggregate['worker']->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
    ]));
    expect($offer->status)->toBe(DispatchAssignmentOfferStatus::Proposed);

    $offer = $commands->offer($aggregate['dispatcher'], $offer, phase3Mutation(2, 'offer-send', 'Offer sent'));
    expect($offer->status)->toBe(DispatchAssignmentOfferStatus::Offered);

    $otherWorker = phase3User(RoleName::CraneOperator, 'Other Worker');
    expect(fn (): DispatchAssignmentOffer => $commands->acceptOffer($otherWorker, $offer, phase3Mutation(3, 'offer-accept-wrong', 'Accept')))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::Forbidden);

    $accepted = $commands->acceptOffer($aggregate['worker'], $offer, phase3Mutation(3, 'offer-accept', 'I accept'));
    $replay = $commands->acceptOffer($aggregate['worker'], $offer, phase3Mutation(3, 'offer-accept', 'I accept'));
    expect($accepted->status)->toBe(DispatchAssignmentOfferStatus::Accepted)
        ->and($replay->id)->toBe($accepted->id)
        ->and($aggregate['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Draft);

    expect(fn (): DispatchAssignmentOffer => $commands->acceptOffer($aggregate['worker'], $offer, phase3Mutation(4, 'offer-accept', 'Different payload')))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::IdempotencyPayloadMismatch);

    $ended = $commands->endOffer($aggregate['manager'], $accepted, phase3Mutation(4, 'offer-end', 'Assignment history closed'));
    expect($ended->status)->toBe(DispatchAssignmentOfferStatus::Ended)
        ->and($aggregate['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Draft)
        ->and(AuditEvent::query()->where('action', 'dispatch.v2.assignment_offer.accepted')->exists())->toBeTrue()
        ->and(DispatchAuditLineage::query()->where('offer_id', $offer->id)->count())->toBeGreaterThanOrEqual(1);

    expect(fn (): DispatchAssignmentOffer => $commands->endOffer($aggregate['manager'], $accepted, phase3Mutation(4, 'offer-end-stale', 'Stale end attempt')))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::StaleVersion);
});

it('requires an explicit accepted lead, serializes designation and replacement, and protects progression from non-leads', function (): void {
    $aggregate = phase3Aggregate(true);
    $commands = app(DispatchV2Commands::class);
    $leadOffer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => $aggregate['worker']->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'accepted_at' => now(),
        'created_by' => $aggregate['dispatcher']->id,
    ]);

    expect(fn (): DispatchExecutionAttempt => $commands->dispatch($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(1)))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::NotReady);

    $designated = $commands->designateLead($aggregate['manager'], $aggregate['attempt'], phase3Mutation(1, 'lead-designate', 'Designating the qualified lead', [
        'offer_id' => $leadOffer->id,
    ]));
    expect($designated->designated_lead_offer_id)->toBe($leadOffer->id);

    $dispatched = $commands->dispatch($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(2));
    expect($dispatched->status)->toBe(DispatchAttemptStatus::Dispatched);

    $nonLead = phase3User(RoleName::CraneOperator, 'Non Lead');
    expect(fn (): DispatchExecutionAttempt => $commands->progress($nonLead, $dispatched, DispatchAttemptStatus::EnRoute, phase3Mutation(3, null, 'I am not the lead')))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::Forbidden);

    expect(fn (): DispatchExecutionAttempt => $commands->progress($aggregate['manager'], $dispatched, DispatchAttemptStatus::EnRoute, phase3Mutation(3, null, 'Missing explicit override')))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::Forbidden);
    $overridden = $commands->progress($aggregate['manager'], $dispatched, DispatchAttemptStatus::EnRoute, phase3Mutation(3, null, 'Operational incident override', [
        'operational_override' => true,
    ]));
    expect($overridden->status)->toBe(DispatchAttemptStatus::EnRoute);
});

it('keeps optional declines non-blocking while reporting authoritative personnel and asset safety blockers', function (): void {
    $aggregate = phase3Aggregate(true);
    $worker = $aggregate['worker'];
    $worker->forceFill(['suspended_at' => now()])->save();
    $mandatory = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'accepted_at' => now(),
    ]);
    DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => phase3User(RoleName::CraneOperator, 'Optional Decline')->id,
        'assignment_type' => 'driver',
        'is_mandatory' => false,
        'status' => DispatchAssignmentOfferStatus::Rejected,
        'rejected_at' => now(),
    ]);
    $asset = OperationalAsset::query()->create(['code' => 'P3-UNSAFE', 'name' => 'Unsafe asset', 'kind' => 'truck', 'status' => AssetStatus::UnderMaintenance]);
    MaintenanceWorkOrder::query()->create(['operational_asset_id' => $asset->id, 'status' => 'open', 'defect' => 'Brake defect', 'dispatch_blocking' => true]);
    Inspection::query()->create(['operational_asset_id' => $asset->id, 'technician_id' => $aggregate['dispatcher']->id, 'type' => 'safety', 'result' => 'failed', 'checklist' => [], 'findings' => 'Brake failure']);
    $aggregate['plan']->update(['snapshot' => [
        'mandatory_assignments' => [['slot' => 'driver', 'assignment_type' => 'driver', 'user_id' => $worker->id]],
        'assets' => [['asset_id' => $asset->id, 'is_mandatory' => true]],
    ]]);

    $projection = app(DispatchV2Commands::class)->readiness($aggregate['dispatcher'], $aggregate['attempt']);
    $codes = collect($projection->blockers)->map(fn ($blocker): string => $blocker->code->value)->all();
    expect($codes)->toContain('personnel_suspended')->toContain('asset_unsafe')
        ->and($mandatory->fresh()->status)->toBe(DispatchAssignmentOfferStatus::Accepted)
        ->and($projection->ready)->toBeFalse();
});

it('does not let an optional unsafe asset block a dispatch with a valid designated lead', function (): void {
    $aggregate = phase3Aggregate(true);
    $commands = app(DispatchV2Commands::class);
    $leadOffer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => $aggregate['worker']->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'accepted_at' => now(),
    ]);
    $optionalAsset = OperationalAsset::query()->create([
        'code' => 'P3-OPTIONAL-UNSAFE',
        'name' => 'Optional unsafe asset',
        'kind' => 'truck',
        'status' => AssetStatus::UnderMaintenance,
    ]);
    $aggregate['plan']->update(['snapshot' => [
        'mandatory_assignments' => [['slot' => 'driver', 'assignment_type' => 'driver']],
        'assets' => [['asset_id' => $optionalAsset->id, 'is_mandatory' => false]],
    ]]);

    $commands->designateLead($aggregate['manager'], $aggregate['attempt'], phase3Mutation(1, 'optional-asset-lead', 'Designated lead', [
        'offer_id' => $leadOffer->id,
    ]));
    $dispatched = $commands->dispatch($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(2, 'optional-asset-dispatch', 'Dispatch without optional asset'));

    expect($dispatched->status)->toBe(DispatchAttemptStatus::Dispatched);
});

it('confirms a plan on submit and supersedes it on a material revision with no approval records', function (): void {
    $aggregate = phase3Aggregate(false);
    $aggregate['dispatcher']->roles()->detach();
    $aggregate['dispatcher']->givePermissionTo([PermissionName::DispatchCreate->value, PermissionName::DispatchApproveChange->value]);
    $commands = app(DispatchV2Commands::class);
    $submitted = $commands->submitPlan($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(1, null, 'Requester reason', [
        'snapshot' => ['mandatory_assignments' => [['slot' => 'driver', 'assignment_type' => 'driver']], 'assets' => []],
    ]));
    expect($submitted->status)->toBe(DispatchPlanVersionStatus::Approved)
        ->and($submitted->submitted_by)->toBe($aggregate['dispatcher']->id)
        ->and($submitted->approvals()->count())->toBe(0);

    $next = $commands->submitPlan($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(2, null, 'Material revision', [
        'snapshot' => ['mandatory_assignments' => [['slot' => 'crane_operator', 'assignment_type' => 'crane_operator']], 'assets' => []],
    ]));
    expect($next->version)->toBe(2)
        ->and($next->status)->toBe(DispatchPlanVersionStatus::Approved)
        ->and($aggregate['plan']->fresh()->status)->toBe(DispatchPlanVersionStatus::Superseded)
        ->and(DispatchPlanApproval::query()->count())->toBe(0);
});

it('grants a scoped emergency override in one call that still cannot waive the lead requirement', function (): void {
    $aggregate = phase3Aggregate(true);
    $commands = app(DispatchV2Commands::class);
    $granted = $commands->grantEmergencyOverride($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(1, 'override-grant', 'Storm response', [
        'plan_version_id' => $aggregate['plan']->id,
        'blocker_codes' => ['pending_mandatory_acceptance'],
        'expires_at' => now()->addHour()->toIso8601String(),
    ]));

    expect($granted->status->value)->toBe('approved')
        ->and($granted->requested_by)->toBe($aggregate['dispatcher']->id)
        ->and($granted->decided_by)->toBe($aggregate['dispatcher']->id)
        ->and($granted->decided_at)->not->toBeNull()
        ->and($granted->request_reason)->toBe('Storm response')
        ->and($granted->decision_reason)->toBe('Storm response')
        ->and($aggregate['attempt']->fresh()->version)->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.v2.emergency_override.granted')->count())->toBe(1);

    expect(fn (): DispatchExecutionAttempt => $commands->dispatch($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(2)))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::NotReady);
    expect($granted->fresh()->status->value)->toBe('approved');
});

it('refuses an emergency override that would waive lead, personnel, asset, plan, or safety blockers', function (string $code): void {
    $aggregate = phase3Aggregate(true);

    expect(fn () => app(DispatchV2Commands::class)->grantEmergencyOverride($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(1, null, 'Waive it', [
        'blocker_codes' => [$code],
        'expires_at' => now()->addHour()->toIso8601String(),
    ])))->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::InvalidCommand);
    expect(DispatchEmergencyOverride::query()->count())->toBe(0);
})->with(['no_designated_lead', 'lead_not_accepted', 'asset_unsafe', 'asset_unavailable', 'plan_not_submitted', 'personnel_credential_missing']);

it('requires a reason and an expiry within 24 hours for an emergency override', function (?string $reason, ?string $expiresAt): void {
    $aggregate = phase3Aggregate(true);

    expect(fn () => app(DispatchV2Commands::class)->grantEmergencyOverride($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(1, null, $reason, array_filter([
        'blocker_codes' => ['pending_mandatory_acceptance'],
        'expires_at' => $expiresAt,
    ], static fn (mixed $value): bool => $value !== null))))->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::InvalidCommand);
    expect(DispatchEmergencyOverride::query()->count())->toBe(0);
})->with([
    'no reason' => [null, now()->addHour()->toIso8601String()],
    'blank reason' => ['   ', now()->addHour()->toIso8601String()],
    'no expiry' => ['Storm response', null],
    'past expiry' => ['Storm response', now()->subMinute()->toIso8601String()],
    'beyond 24 hours' => ['Storm response', now()->addHours(25)->toIso8601String()],
]);

it('lets only users who held both the old propose and decide permissions grant an emergency override', function (array $permissions): void {
    $aggregate = phase3Aggregate(true);
    /** @var User $actor */
    $actor = User::factory()->create(['name' => 'Partial Override User', 'is_active' => true]);
    $actor->givePermissionTo([PermissionName::DispatchViewAll->value, ...$permissions]);

    expect(fn () => app(DispatchV2Commands::class)->grantEmergencyOverride($actor, $aggregate['attempt'], phase3Mutation(1, null, 'Storm response', [
        'blocker_codes' => ['pending_mandatory_acceptance'],
        'expires_at' => now()->addHour()->toIso8601String(),
    ])))->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::Forbidden);
    expect(DispatchEmergencyOverride::query()->count())->toBe(0);
})->with([
    'propose only' => [[PermissionName::AssignmentsOverride->value, PermissionName::AssignmentsCreate->value, PermissionName::DispatchActivate->value]],
    'decide only' => [[PermissionName::AssignmentsApprove->value]],
]);

it('no longer offers separate emergency override propose and decide commands', function (): void {
    expect(method_exists(DispatchV2Commands::class, 'proposeEmergencyOverride'))->toBeFalse()
        ->and(method_exists(DispatchV2Commands::class, 'approveEmergencyOverride'))->toBeFalse()
        ->and(method_exists(DispatchV2Commands::class, 'rejectEmergencyOverride'))->toBeFalse();
});

it('consumes an approved emergency waiver only when it waives the matching soft blocker', function (): void {
    $aggregate = phase3Aggregate(true);
    $commands = app(DispatchV2Commands::class);
    $leadOffer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => $aggregate['worker']->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'accepted_at' => now(),
    ]);
    $unaccepted = phase3User(RoleName::CraneOperator, 'Pending Emergency Worker');
    $pendingOffer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => $unaccepted->id,
        'assignment_type' => 'crane_operator',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Offered,
        'offered_at' => now(),
    ]);
    $aggregate['plan']->update(['snapshot' => ['mandatory_assignments' => [
        ['slot' => 'driver', 'assignment_type' => 'driver'],
        ['slot' => 'crane_operator', 'assignment_type' => 'crane_operator'],
    ]]]);
    $designated = $commands->designateLead($aggregate['manager'], $aggregate['attempt'], phase3Mutation(1, 'consume-lead', 'Designated lead', ['offer_id' => $leadOffer->id]));
    $granted = $commands->grantEmergencyOverride($aggregate['dispatcher'], $designated, phase3Mutation(2, 'consume-grant', 'Critical staffing exception', [
        'plan_version_id' => $aggregate['plan']->id,
        'blocker_codes' => ['pending_mandatory_acceptance'],
        'expires_at' => now()->addHour()->toIso8601String(),
    ]));
    $dispatched = $commands->dispatch($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(3, 'consume-dispatch', 'Dispatch under granted scope'));

    expect($dispatched->status)->toBe(DispatchAttemptStatus::Dispatched)
        ->and($granted->fresh()->status->value)->toBe('consumed')
        ->and($granted->fresh()->consumed_at)->not->toBeNull()
        ->and($pendingOffer->fresh()->status)->toBe(DispatchAssignmentOfferStatus::Offered)
        ->and(app(DispatchEmergencyOverrideCommandService::class)
            ->usableFor($aggregate['attempt']->fresh(), $aggregate['plan']->id, []))->toBeNull();
});

it('refuses an emergency override once it has expired', function (): void {
    $aggregate = phase3Aggregate(true);
    $commands = app(DispatchV2Commands::class);
    $leadOffer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => $aggregate['worker']->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'accepted_at' => now(),
    ]);
    DispatchAssignmentOffer::query()->create([
        'attempt_id' => $aggregate['attempt']->id,
        'plan_version_id' => $aggregate['plan']->id,
        'workspace_key' => 'operations',
        'user_id' => phase3User(RoleName::CraneOperator, 'Late Emergency Worker')->id,
        'assignment_type' => 'crane_operator',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Offered,
        'offered_at' => now(),
    ]);
    $aggregate['plan']->update(['snapshot' => ['mandatory_assignments' => [
        ['slot' => 'driver', 'assignment_type' => 'driver'],
        ['slot' => 'crane_operator', 'assignment_type' => 'crane_operator'],
    ]]]);
    $designated = $commands->designateLead($aggregate['manager'], $aggregate['attempt'], phase3Mutation(1, null, 'Designated lead', ['offer_id' => $leadOffer->id]));
    $granted = $commands->grantEmergencyOverride($aggregate['dispatcher'], $designated, phase3Mutation(2, null, 'Short window', [
        'blocker_codes' => ['pending_mandatory_acceptance'],
        'expires_at' => now()->addHour()->toIso8601String(),
    ]));

    $this->travel(2)->hours();

    expect(fn (): DispatchExecutionAttempt => $commands->dispatch($aggregate['dispatcher'], $aggregate['attempt'], phase3Mutation(3)))
        ->toThrow(fn (DispatchV2CommandException $exception): bool => $exception->getErrorCode() === DispatchV2CommandCode::NotReady);
    expect($aggregate['attempt']->fresh()->status)->toBe(DispatchAttemptStatus::Draft);
});
