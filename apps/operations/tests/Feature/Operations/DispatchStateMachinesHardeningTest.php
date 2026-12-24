<?php

use App\Modules\Assignment\Actions\ClaimEquipmentHandover;
use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Actions\RestoreDispatchJob;
use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Contracts\DispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchOutboxStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Planning\Enums\ProjectPlanStatus;
use App\Modules\Dispatch\Services\DispatchOutboxDeliveryService;
use App\Modules\Rental\Actions\RecordRentalHandoverEvidence;
use App\Modules\Rental\Actions\ReturnRental;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Modules\Rental\Models\RentalReservationItem;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\PersonnelCredentialStatus;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\Models\UserDeviceToken;
use App\Platform\Notifications\Enums\PushDeliveryStatus;
use App\Platform\Notifications\Models\PushDelivery;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\MaintenanceWorkOrderStatus;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function smUser(RoleName $role, string $name = 'Test User'): User
{
    $user = User::factory()->create([
        'name' => $name,
        'email' => strtolower(str_replace(' ', '-', $name)).'-'.uniqid().'@example.test',
        'is_active' => true,
        'suspended_at' => null,
        'email_verified_at' => now(),
    ]);

    $roleModel = Role::findOrCreate($role->value);
    $user->assignRole($roleModel);

    return $user;
}

it('enforces explicit transition tables on DispatchStatus and DispatchAttemptStatus', function (): void {
    expect(DispatchStatus::Draft->canTransitionTo(DispatchStatus::Dispatched))->toBeTrue()
        ->and(DispatchStatus::Draft->canTransitionTo(DispatchStatus::Completed))->toBeFalse()
        ->and(DispatchStatus::Arrived->canTransitionTo(DispatchStatus::Completed))->toBeFalse()
        ->and(DispatchStatus::Working->canTransitionTo(DispatchStatus::Completed))->toBeTrue()
        ->and(DispatchStatus::Completed->isTerminal())->toBeTrue()
        ->and(DispatchStatus::Cancelled->canTransitionTo(DispatchStatus::Draft))->toBeTrue()
        ->and(DispatchAttemptStatus::Draft->canTransitionTo(DispatchAttemptStatus::Dispatched))->toBeTrue()
        ->and(DispatchAttemptStatus::Arrived->canTransitionTo(DispatchAttemptStatus::Completed))->toBeFalse()
        ->and(DispatchAttemptStatus::Working->canTransitionTo(DispatchAttemptStatus::Completed))->toBeTrue()
        ->and(DispatchAttemptStatus::Cancelled->canTransitionTo(DispatchAttemptStatus::Draft))->toBeFalse()
        ->and(DispatchAttemptStatus::Completed->isTerminal())->toBeTrue();
});

it('syncs DispatchJob currentAttempt on V2 reopen, closes assignments on archive, and clears archived_at on restore', function (): void {
    $admin = smUser(RoleName::SystemAdministrator, 'SM Admin');
    $manager = smUser(RoleName::OperationsManager, 'SM Manager');
    $operator = smUser(RoleName::CraneOperator, 'SM Operator');

    $job = DispatchJob::query()->create([
        'reference' => 'SM-REOPEN-'.uniqid(),
        'client' => 'Client',
        'title' => 'V2 Reopen Sync',
        'site' => 'Site A',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(3),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'correlation_id' => (string) fake()->uuid(),
        'source_system' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $manager->id,
    ]);

    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'correlation_id' => (string) fake()->uuid(),
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $job->id,
        'status' => DispatchAttemptStatus::Cancelled,
        'version' => 1,
        'created_by' => $manager->id,
    ]);

    $commands = app(DispatchV2Commands::class);
    $replacement = $commands->reopen($manager, $attempt, DispatchV2Mutation::forVersion(1, reason: 'Reopening cancelled attempt'));

    expect($replacement->legacy_dispatch_job_id)->toBe($job->id)
        ->and($attempt->fresh()->legacy_dispatch_job_id)->toBeNull()
        ->and($job->fresh()->currentAttempt?->id)->toBe($replacement->id);

    $cancelledReplacement = $commands->cancel($manager, $replacement, DispatchV2Mutation::forVersion(1, reason: 'Cancel before archive'));

    config(['dispatch.v2_commands_enabled' => true]);
    $this->actingAs($admin)->post("/operations/dispatch-jobs/{$job->id}/archive", [
        'reason' => 'Done',
    ])->assertRedirect();

    expect($job->fresh()->trashed())->toBeTrue()
        ->and($cancelledReplacement->fresh()->archived_at)->not->toBeNull()
        ->and($job->personnelAssignments()->whereNull('active_until')->count())->toBe(0);

    $restored = app(RestoreDispatchJob::class)->handle($admin, $job->id, 'Need it back');
    expect($restored->trashed())->toBeFalse()
        ->and($cancelledReplacement->fresh()->archived_at)->toBeNull();
});

it('prevents RecordRentalHandoverEvidence from skipping arrived to completed', function (): void {
    Storage::fake('private');
    config(['filesystems.protected_disk' => 'private']);

    $operator = smUser(RoleName::CraneOperator, 'Handover Operator');
    $operator->givePermissionTo(Permission::findOrCreate(PermissionName::DispatchUpdateOwnStatus->value));

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SM-'.uniqid(),
        'name' => 'Crane SM',
        'kind' => 'crane',
        'status' => AssetStatus::Assigned,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'SM-RNT-'.uniqid(),
        'client' => 'Client',
        'title' => 'Rental Handover',
        'site' => 'Site B',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Arrived,
        'created_by' => $operator->id,
        'version' => 1,
    ]);

    $client = Client::query()->create([
        'code' => 'CLI-SM-'.uniqid(),
        'company_name' => 'Client Co',
        'status' => 'active',
    ]);

    $reservation = RentalReservation::query()->create([
        'reference' => 'RNT-SM-'.uniqid(),
        'client_id' => $client->id,
        'status' => RentalReservationStatus::CheckedOut,
        'fulfillment_mode' => RentalFulfillmentMode::Delivery,
        'dispatch_job_id' => $job->id,
        'start_date' => now(),
        'end_date' => now()->addDay(),
        'total_cents' => 100,
        'created_by' => $operator->id,
    ]);

    RentalReservationItem::query()->create([
        'rental_reservation_id' => $reservation->id,
        'operational_asset_id' => $asset->id,
        'rate_cents' => 100,
        'line_total_cents' => 100,
    ]);

    $action = app(RecordRentalHandoverEvidence::class);
    $action->handle($reservation, $operator, [
        'handover_type' => 'return',
        'operational_asset_id' => $asset->id,
        'signee_name' => 'Site Rep',
        'signature' => UploadedFile::fake()->image('sig.png'),
    ]);

    // Must NOT skip Arrived -> Completed
    expect($job->fresh()->status)->toBe(DispatchStatus::Arrived);
});

it('rejects emergencyAbortDispatch on terminal jobs, releases UnitLinks, and respects OperationalAssetStatusGuard', function (): void {
    $admin = smUser(RoleName::SystemAdministrator, 'Override Admin');
    $operator = smUser(RoleName::CraneOperator, 'Override Op');

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-OVR-'.uniqid(),
        'name' => 'Crane Override',
        'kind' => 'crane',
        'status' => AssetStatus::Assigned,
    ]);

    MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $admin->id,
        'status' => MaintenanceWorkOrderStatus::UnderMaintenance,
        'defect' => 'Hydraulic leak',
        'dispatch_blocking' => true,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'SM-OVR-'.uniqid(),
        'client' => 'Client',
        'title' => 'Override Job',
        'site' => 'Site C',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 1,
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $admin->id,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'dispatch_job_id' => $job->id,
        'linked_at' => now(),
    ]);

    $this->actingAs($admin)->postJson("/operations/admin/dispatch-jobs/{$job->id}/emergency-abort", [
        'reason' => 'Emergency weather abort',
    ])->assertOk();

    // Job cancelled, UnitLink released, but Asset NOT forced to Available due to blocking work order
    expect($job->fresh()->status)->toBe(DispatchStatus::Cancelled)
        ->and(UnitLink::query()->where('operational_asset_id', $asset->id)->whereNull('released_at')->count())->toBe(0)
        ->and($asset->fresh()->status)->toBe(AssetStatus::Assigned);

    // Second abort on terminal Cancelled job must be rejected (422)
    $this->actingAs($admin)->postJson("/operations/admin/dispatch-jobs/{$job->id}/emergency-abort", [
        'reason' => 'Duplicate abort',
    ])->assertStatus(422);
});

it('guards DispatchOutboxDeliveryService against processing re-entry', function (): void {
    $handled = 0;
    app()->bind(DispatchOutboxDeliveryHandler::class, function () use (&$handled): DispatchOutboxDeliveryHandler {
        return new class($handled) implements DispatchOutboxDeliveryHandler
        {
            public function __construct(private int &$handled) {}

            public function handle(DispatchOutboxMessage $message): void
            {
                $this->handled++;
            }
        };
    });

    $msg = DispatchOutboxMessage::query()->create([
        'workspace_key' => 'default',
        'dedupe_key' => 'dedupe-'.uniqid(),
        'topic' => 'dispatch.v2.execution.dispatched',
        'aggregate_type' => DispatchExecutionAttempt::class,
        'aggregate_id' => 1,
        'payload' => ['ok' => true],
        'status' => DispatchOutboxStatus::Processing->value,
        'attempts' => 1,
    ]);

    $service = app(DispatchOutboxDeliveryService::class);
    $result = $service->deliver($msg->id);

    expect($handled)->toBe(0)
        ->and($result->status)->toBe(DispatchOutboxStatus::Processing->value)
        ->and($result->attempts)->toBe(1);
});

it('prevents double-claiming an equipment handover and syncs V2 offer', function (): void {
    $manager = smUser(RoleName::OperationsManager, 'HO Manager');
    $outgoing = smUser(RoleName::CraneOperator, 'HO Outgoing');
    $relief = smUser(RoleName::CraneOperator, 'HO Relief');
    $relief->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'SM-OP-'.$relief->id,
        'credential_type' => 'TESDA',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-HO-'.uniqid(),
        'name' => 'Handover Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Assigned,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'SM-HO-'.uniqid(),
        'client' => 'Client',
        'title' => 'Handover Job',
        'site' => 'Site D',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $outgoing->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
    ]);

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'correlation_id' => (string) fake()->uuid(),
        'source_system' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $manager->id,
    ]);

    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'correlation_id' => (string) fake()->uuid(),
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $job->id,
        'status' => DispatchAttemptStatus::Working,
        'version' => 1,
        'created_by' => $manager->id,
    ]);

    $plan = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'default',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Approved,
        'snapshot' => [],
        'content_hash' => hash('sha256', '[]'),
        'created_by' => $manager->id,
    ]);

    $outgoingOffer = DispatchAssignmentOffer::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $plan->id,
        'workspace_key' => 'default',
        'user_id' => $outgoing->id,
        'assignment_type' => 'crane_operator',
        'is_mandatory' => true,
        'status' => DispatchAssignmentOfferStatus::Accepted,
    ]);
    $attempt->update(['designated_lead_offer_id' => $outgoingOffer->id]);

    ClaimEquipmentHandover::remember([
        'dispatch_job_id' => $job->id,
        'asset_code' => $asset->code,
        'outgoing_user_id' => $outgoing->id,
        'handover_token' => 'tok-'.uniqid(),
        'pin' => '1234',
    ], now()->addMinutes(15));

    $claim = app(ClaimEquipmentHandover::class);
    $claim->byUnit($relief, $asset->code, '1234');

    $reliefOffer = $attempt->offers()->where('user_id', $relief->id)->where('status', DispatchAssignmentOfferStatus::Accepted)->first();
    expect($outgoingOffer->fresh()->ended_at)->not->toBeNull()
        // Ending sets the status too, so readiness stops counting the outgoing operator as accepted crew.
        ->and($outgoingOffer->fresh()->status)->toBe(DispatchAssignmentOfferStatus::Ended)
        ->and($reliefOffer)->not->toBeNull()
        ->and($attempt->fresh()->designated_lead_offer_id)->toBe($reliefOffer?->id);

    expect(fn () => $claim->byUnit($relief, $asset->code, '1234'))
        ->toThrow(HttpException::class);
});

it('guards MaintenanceWorkOrder release against already-released orders', function (): void {
    $tech = smUser(RoleName::OperationsManager, 'Maint Tech');
    $tech->givePermissionTo(Permission::findOrCreate(PermissionName::EquipmentMaintain->value));

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-MNT-'.uniqid(),
        'name' => 'Maint Crane',
        'kind' => 'crane',
        'status' => AssetStatus::UnderMaintenance,
    ]);

    $work = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $tech->id,
        'status' => MaintenanceWorkOrderStatus::RepairCompleted,
        'defect' => 'Brake pad',
        'dispatch_blocking' => true,
        'completed_at' => now()->subMinute(),
    ]);

    Inspection::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $tech->id,
        'type' => 'post_repair',
        'result' => 'passed',
        'checklist' => ['brakes' => 'ok'],
        'completed_at' => now(),
    ]);

    $this->actingAs($tech)->postJson("/operations/maintenance/{$work->id}/release", [
        'work_performed' => ['Replaced brake pad'],
    ])->assertOk();

    expect($work->fresh()->status)->toBe(MaintenanceWorkOrderStatus::ReadyForService->value);

    // Re-releasing must fail validation
    $this->actingAs($tech)->postJson("/operations/maintenance/{$work->id}/release", [
        'work_performed' => ['Replaced brake pad again'],
    ])->assertStatus(422);
});

it('fails ReturnRental when OperationalAssetStatusGuard cannot transition asset to Available', function (): void {
    $actor = smUser(RoleName::OperationsManager, 'Rental Manager');
    $actor->givePermissionTo(Permission::findOrCreate(PermissionName::RentalReturn->value));

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-RET-'.uniqid(),
        'name' => 'Rental Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Assigned,
    ]);

    // Blocking maintenance prevents returning asset to Available
    MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $actor->id,
        'status' => MaintenanceWorkOrderStatus::UnderMaintenance,
        'defect' => 'Damaged cable',
        'dispatch_blocking' => true,
    ]);

    $client = Client::query()->create([
        'code' => 'CLI-RET-'.uniqid(),
        'company_name' => 'Rental Client',
        'status' => 'active',
    ]);

    $reservation = RentalReservation::query()->create([
        'reference' => 'RNT-RET-'.uniqid(),
        'client_id' => $client->id,
        'status' => RentalReservationStatus::CheckedOut,
        'fulfillment_mode' => RentalFulfillmentMode::Pickup,
        'start_date' => now()->subDay(),
        'end_date' => now()->addDay(),
        'total_cents' => 100,
        'created_by' => $actor->id,
    ]);

    RentalReservationItem::query()->create([
        'rental_reservation_id' => $reservation->id,
        'operational_asset_id' => $asset->id,
        'rate_cents' => 100,
        'line_total_cents' => 100,
    ]);

    expect(fn () => app(ReturnRental::class)->handle($reservation, $actor, ['condition' => 'damaged']))
        ->toThrow(ValidationException::class);

    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::CheckedOut);
});

it('enforces User, UserDeviceToken, PersonnelCredential, ReportExport, ProjectPlan, and PushDelivery state guards', function (): void {
    $admin = smUser(RoleName::SystemAdministrator, 'Identity Admin');
    $admin->givePermissionTo(Permission::findOrCreate(PermissionName::UsersManage->value));

    $suspendedUser = User::factory()->create([
        'is_active' => true,
        'suspended_at' => now(),
    ]);
    expect($suspendedUser->isAccountActive())->toBeFalse();

    $token = UserDeviceToken::query()->create([
        'user_id' => $admin->id,
        'installation_id' => 'inst-'.uniqid(),
        'token' => 'fcm-'.uniqid(),
        'platform' => 'android',
        'provider' => 'fcm',
        'is_active' => true,
    ]);
    expect($token->isTokenActive())->toBeTrue();
    $token->revoke();
    $revokedAt = $token->fresh()->revoked_at;
    $token->revoke(); // idempotent
    expect($token->fresh()->isTokenActive())->toBeFalse()
        ->and($token->fresh()->revoked_at?->equalTo($revokedAt))->toBeTrue();

    $credential = PersonnelCredential::query()->create([
        'user_id' => $admin->id,
        'kind' => 'driver_license',
        'credential_number' => 'DL-'.uniqid(),
        'credential_type' => 'Professional',
        'status' => PersonnelCredentialStatus::Revoked,
    ]);

    $this->actingAs($admin)->patchJson("/operations/users/{$admin->id}/credentials/{$credential->id}", [
        'status' => 'active',
    ])->assertStatus(422);

    expect(ProjectPlanStatus::Draft->canTransitionTo(ProjectPlanStatus::Approved))->toBeTrue()
        ->and(ProjectPlanStatus::Approved->canTransitionTo(ProjectPlanStatus::Approved))->toBeFalse()
        ->and(ReportExportStatus::Expired->canTransitionTo(ReportExportStatus::Completed))->toBeFalse()
        ->and(ReportExportStatus::Processing->canTransitionTo(ReportExportStatus::Expired))->toBeTrue();

    $delivery = PushDelivery::query()->create([
        'user_id' => $admin->id,
        'event' => 'dispatch.assigned',
        'status' => PushDeliveryStatus::Delivered->value,
        'provider' => 'expo',
        'queued_at' => now(),
        'delivered_at' => now(),
    ]);

    $delivery->markAccepted('ticket-123');
    $delivery->markFailed('ERR', 'Late failure');
    expect($delivery->fresh()->status)->toBe(PushDeliveryStatus::Delivered->value);

    $delivery->markOpened();
    expect($delivery->fresh()->status)->toBe(PushDeliveryStatus::Opened->value);
});
