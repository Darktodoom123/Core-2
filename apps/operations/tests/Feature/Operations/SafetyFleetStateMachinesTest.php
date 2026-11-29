<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Enums\DvirCheckStatus;
use App\Modules\Dvir\Enums\DvirInspectionOutcome;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fleet\Enums\AssetDocumentCategory;
use App\Modules\Fleet\Enums\AssetDocumentStatus;
use App\Modules\Fleet\Models\AssetDocument;
use App\Modules\Fleet\Services\AssetPermitCompliance;
use App\Modules\Fuel\Actions\TransitionFuelRequest;
use App\Modules\Fuel\Actions\WithdrawFuelRequest;
use App\Modules\Fuel\Enums\FuelReceiptState;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Http\Resources\V1\FuelRequestResource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\HoursOfService\Actions\CertifyAndCompleteShiftAction;
use App\Modules\HoursOfService\Actions\RecordDutyStatusTransitionAction;
use App\Modules\HoursOfService\Actions\StartOperatorShiftAction;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Attachments\Jobs\PruneExpiredAttachmentsJob;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification as AppNotification;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('derives DvirInspection outcome as incomplete when unsigned or pending checks exist', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-OUTCOME-01',
        'name' => 'Outcome Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $unsigned = DvirInspection::query()->create([
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'pre_trip',
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => false,
        'completed_at' => now(),
    ]);

    $pendingChecks = DvirInspection::query()->create([
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'pre_trip',
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => true,
        'completed_at' => now(),
    ]);
    $pendingChecks->checks()->create([
        'category' => 'brakes',
        'label' => 'Brakes',
        'status' => DvirCheckStatus::PENDING,
        'sort_order' => 0,
    ]);

    $passed = DvirInspection::query()->create([
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'pre_trip',
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => true,
        'completed_at' => now(),
    ]);
    $passed->checks()->create([
        'category' => 'brakes',
        'label' => 'Brakes',
        'status' => DvirCheckStatus::GOOD,
        'sort_order' => 0,
    ]);

    expect($unsigned->isComplete())->toBeFalse()
        ->and($unsigned->outcome())->toBe(DvirInspectionOutcome::INCOMPLETE)
        ->and($pendingChecks->isComplete())->toBeFalse()
        ->and($pendingChecks->outcome())->toBe(DvirInspectionOutcome::INCOMPLETE)
        ->and($passed->isComplete())->toBeTrue()
        ->and($passed->outcome())->toBe(DvirInspectionOutcome::PASSED);
});

it('rejects unsigned or pending dispatch pre-trip DVIRs and unresolved asset_code for inspectors', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $operatorToken = $operator->createToken('Mobile Token')->plainTextToken;

    $inspector = User::factory()->create(['is_active' => true]);
    $inspector->syncRoles([RoleName::SystemAdministrator->value]);
    $inspector->givePermissionTo(PermissionName::FleetInspect->value);
    $inspectorToken = $inspector->createToken('Web Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-PRETRIP-01',
        'name' => 'PreTrip Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'JOB-PRETRIP-01',
        'client' => 'Client',
        'title' => 'Lift',
        'site' => 'Site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'activated_at' => now()->subMinutes(10),
        'created_by' => $inspector->id,
        'version' => 1,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $inspector->id,
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $inspector->id,
    ]);

    $this->withToken($operatorToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
            'has_defects' => false,
            'signature_captured' => false,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Brakes', 'status' => 'good'],
            ],
        ])
        ->assertCreated();

    expect(DvirInspection::query()->where('dispatch_job_id', $job->id)->latest('id')->firstOrFail()->outcome())
        ->toBe(DvirInspectionOutcome::INCOMPLETE);

    $this->withToken($operatorToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
            'has_defects' => false,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Brakes', 'status' => 'pending'],
            ],
        ])
        ->assertCreated();

    expect(DvirInspection::query()->where('dispatch_job_id', $job->id)->latest('id')->firstOrFail()->outcome())
        ->toBe(DvirInspectionOutcome::INCOMPLETE);

    $this->app['auth']->forgetGuards();

    $this->withToken($inspectorToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'asset_code' => 'DOES-NOT-EXIST-999',
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Brakes', 'status' => 'critical'],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['asset_code']);
});

it('enforces AssetDocumentStatus transitions, guards replace on inactive docs, and normalizes Asia/Manila in compliance', function (): void {
    Storage::fake('private');

    expect(AssetDocumentStatus::Active->canTransitionTo(AssetDocumentStatus::Revoked))->toBeTrue()
        ->and(AssetDocumentStatus::Active->canTransitionTo(AssetDocumentStatus::Superseded))->toBeTrue()
        ->and(AssetDocumentStatus::Revoked->canTransitionTo(AssetDocumentStatus::Active))->toBeFalse()
        ->and(AssetDocumentStatus::Superseded->canTransitionTo(AssetDocumentStatus::Active))->toBeFalse();

    $admin = User::factory()->create(['is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'TRK-DOC-SM-01',
        'name' => 'Permit Truck',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);

    $doc = AssetDocument::query()->create([
        'operational_asset_id' => $asset->id,
        'category' => AssetDocumentCategory::Registrations->value,
        'document_type' => AssetDocumentCategory::Registrations->value,
        'title' => 'LTO OR/CR',
        'document_number' => 'LTO-001',
        'issuing_authority' => 'LTO',
        'expires_at' => Carbon::parse('2026-11-17 18:00:00', 'UTC'),
        'status' => AssetDocumentStatus::Revoked,
        'created_by' => $admin->id,
    ]);

    $this->actingAs($admin)
        ->patchJson(route('operations.fleet.documents.update', [$asset, $doc]), ['status' => 'active'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['status']);

    $this->actingAs($admin)
        ->postJson(route('operations.fleet.documents.replace', [$asset, $doc]), [
            'file' => UploadedFile::fake()->create('permit.pdf', 50, 'application/pdf'),
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['status']);

    $activeDoc = AssetDocument::query()->create([
        'operational_asset_id' => $asset->id,
        'category' => AssetDocumentCategory::Registrations->value,
        'document_type' => AssetDocumentCategory::Registrations->value,
        'title' => 'Active LTO',
        'document_number' => 'LTO-002',
        'issuing_authority' => 'LTO',
        'expires_at' => '2026-11-18',
        'status' => AssetDocumentStatus::Active,
        'created_by' => $admin->id,
    ]);

    $items = app(AssetPermitCompliance::class)->assess(
        $asset,
        CarbonImmutable::parse('2026-11-17 20:00:00', 'UTC'), // 2026-11-18 04:00 Asia/Manila
    );
    $lto = collect($items)->firstWhere('category', AssetDocumentCategory::Registrations->value);

    // Verify summary() at 2026-11-18 00:00 Asia/Manila (2026-11-17 16:00 UTC) treats expires_at=2026-11-18 as valid
    $this->travelTo(Carbon::parse('2026-11-18 00:00:00', 'Asia/Manila'));
    $summary = app(AssetPermitCompliance::class)->summary($asset, [$activeDoc]);
    $summaryLto = collect($summary['items'])->firstWhere('category', AssetDocumentCategory::Registrations->value);

    expect($lto)->not->toBeNull()
        ->and($lto['state'])->toBe('valid')
        ->and($lto['expires_at'])->toBe('2026-11-18')
        ->and($summaryLto['state'])->toBe('valid')
        ->and($summaryLto['expires_at'])->toBe('2026-11-18')
        ->and($activeDoc->status)->toBe(AssetDocumentStatus::Active);
});

it('centralizes FuelRequestStatus transitions, avoids orphaned Verified FuelLog trap, and marks pruned receipts', function (): void {
    Notification::fake();
    Storage::fake('private');

    expect(FuelRequestStatus::Submitted->canTransitionTo(FuelRequestStatus::Forwarded))->toBeTrue()
        ->and(FuelRequestStatus::Submitted->canTransitionTo(FuelRequestStatus::Withdrawn))->toBeTrue()
        ->and(FuelRequestStatus::Submitted->canTransitionTo(FuelRequestStatus::Logged))->toBeFalse()
        ->and(FuelRequestStatus::Verified->canTransitionTo(FuelRequestStatus::Logged))->toBeTrue()
        ->and(FuelRequestStatus::Logged->isTerminal())->toBeTrue()
        ->and(FuelRequestStatus::Withdrawn->isTerminal())->toBeTrue();

    $requester = User::factory()->create(['is_active' => true]);
    $requester->syncRoles([RoleName::CraneOperator->value]);

    $recorder = User::factory()->create(['is_active' => true]);
    $recorder->syncRoles([RoleName::SystemAdministrator->value]);
    $recorder->givePermissionTo(PermissionName::FuelRecord->value);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-FUEL-SM-01',
        'name' => 'Fuel Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $verifiedFuel = FuelRequest::query()->create([
        'reference' => 'FUEL-ORPHAN-01',
        'requester_id' => $requester->id,
        'operational_asset_id' => $asset->id,
        'quantity_litres' => 50,
        'fuel_type' => 'diesel',
        'purpose' => 'Site ops',
        'status' => FuelRequestStatus::Verified,
    ]);

    // Simulate an orphaned unfinalized staged log left by an interrupted upload.
    $orphan = FuelLog::query()->create([
        'fuel_request_id' => $verifiedFuel->id,
        'recorded_by' => $recorder->id,
        'quantity_litres' => 50,
        'receipt_path' => null,
        'no_receipt_reason' => null,
        'recorded_at' => now(),
    ]);

    $logged = app(TransitionFuelRequest::class)->handle(
        actor: $recorder,
        fuel: $verifiedFuel,
        next: FuelRequestStatus::Logged,
        reason: 'Logged with receipt',
        logDetails: [
            'quantity_litres' => 50,
            'receipt' => UploadedFile::fake()->create('receipt.pdf', 20, 'application/pdf'),
        ],
    );

    expect($logged->status)->toBe(FuelRequestStatus::Logged)
        ->and($logged->decision_reason)->toBe('Logged with receipt')
        ->and(FuelLog::query()->find($orphan->id))->toBeNull()
        ->and($logged->logs()->count())->toBe(1);

    $log = $logged->logs()->firstOrFail();
    Attachment::query()->where('owner_type', $log->getMorphClass())->where('owner_id', $log->id)
        ->update(['retention_until' => now()->subDay()]);

    (new PruneExpiredAttachmentsJob)->handle(app(RecordAuditEvent::class));

    $log->refresh();
    $request = Request::create('/');
    $request->setUserResolver(fn (): User => $recorder);
    $resource = (new FuelRequestResource($logged->load('logs')))->toArray($request);

    expect($log->receipt_path)->toBeNull()
        ->and($log->isReceiptPruned())->toBeTrue()
        ->and($log->receiptState())->toBe(FuelReceiptState::ReceiptPruned)
        ->and($resource['logs'][0]['receipt_pruned'])->toBeTrue()
        ->and($resource['logs'][0]['receipt_state'])->toBe('receipt_pruned');

    $withdrawable = FuelRequest::query()->create([
        'reference' => 'FUEL-WITHDRAW-01',
        'requester_id' => $requester->id,
        'operational_asset_id' => $asset->id,
        'quantity_litres' => 25,
        'fuel_type' => 'diesel',
        'purpose' => 'Withdraw test',
        'status' => FuelRequestStatus::Submitted,
    ]);
    $withdrawn = app(WithdrawFuelRequest::class)->handle($requester, $withdrawable, 'No longer needed');
    expect($withdrawn->status)->toBe(FuelRequestStatus::Withdrawn);
});

it('aligns OperatorShift ON_BREAK start, OFF_DUTY unit release, DOLE LOCKED_OUT, and idempotent certification', function (): void {
    $this->travelTo(Carbon::parse('2026-10-01 08:00:00'));

    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-HOS-SM-01',
        'name' => 'HOS Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $breakShift = app(StartOperatorShiftAction::class)->execute(
        user: $operator,
        operationalAssetId: $asset->id,
        initialDutyStatus: DutyStatus::ON_BREAK,
    );
    expect($breakShift->status)->toBe(ShiftStatus::ON_BREAK);

    $this->travel(10)->minutes();
    $completedOnOffDuty = app(RecordDutyStatusTransitionAction::class)->execute(
        user: $operator,
        nextStatus: DutyStatus::OFF_DUTY,
        operationalAssetId: $asset->id,
    );

    expect($completedOnOffDuty->status)->toBe(ShiftStatus::COMPLETED)
        ->and(UnitLink::query()->open()->where('user_id', $operator->id)->exists())->toBeFalse();

    $firstCert = app(CertifyAndCompleteShiftAction::class)->execute($operator, 'First certification');
    $firstCertifiedAt = $firstCert?->certified_at;
    $this->travel(5)->minutes();
    $secondCert = app(CertifyAndCompleteShiftAction::class)->execute($operator, 'Overwritten certification');

    expect($secondCert?->certification_statement)->toBe('First certification')
        ->and($secondCert?->certified_at?->equalTo($firstCertifiedAt))->toBeTrue();

    // Test DOLE 10-hour LOCKED_OUT transition
    $this->travel(30)->minutes();
    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);
    $opShift = app(StartOperatorShiftAction::class)->execute(
        user: $operator,
        operationalAssetId: $asset->id,
        initialDutyStatus: DutyStatus::OPERATING,
    );

    $this->travel(600)->minutes();
    $lockedShift = app(RecordDutyStatusTransitionAction::class)->execute(
        user: $operator,
        nextStatus: DutyStatus::STANDBY,
        operationalAssetId: $asset->id,
    );

    expect($lockedShift->status)->toBe(ShiftStatus::LOCKED_OUT)
        ->and(OperatorShift::query()->active()->whereKey($opShift->id)->exists())->toBeTrue();

    // Reaching the cap alerts the office once, even if the operator changes duty again.
    app(RecordDutyStatusTransitionAction::class)->execute(
        user: $operator,
        nextStatus: DutyStatus::ON_BREAK,
        operationalAssetId: $asset->id,
    );
    $capAlerts = AppNotification::query()->where('notifiable_id', $manager->id)->get()
        ->filter(fn (AppNotification $n): bool => ($n->data['event'] ?? null) === 'safety.hos_cap_reached');
    expect($capAlerts)->toHaveCount(1)
        ->and($capAlerts->first()->data['operator_shift_id'])->toBe($opShift->id);

    expect(fn () => app(RecordDutyStatusTransitionAction::class)->execute(
        user: $operator,
        nextStatus: DutyStatus::OPERATING,
        operationalAssetId: $asset->id,
    ))->toThrow(ValidationException::class);
});
