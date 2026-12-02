<?php

use App\Modules\Fuel\Actions\RecordProxyFuelLog;
use App\Modules\Fuel\Enums\FuelReceiptState;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Http\Resources\V1\FuelRequestResource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Actions\GenerateWeeklyFuelConsumptionSummary;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\FuelLogsExportDataset;
use App\Platform\Reporting\Jobs\GenerateReportExportJob;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Storage\Contracts\StorageFallbackServiceInterface;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');
    Storage::fake('r2-private');
});

afterEach(fn () => Carbon::setTestNow());

function proxyTestUser(RoleName $role, array $overrides = []): User
{
    $user = User::factory()->create(['is_active' => true, ...$overrides]);
    $user->syncRoles([$role->value]);

    return $user;
}

function makeVerifiedFuelRequest(
    User $requester,
    User $verifier,
    FuelSource $source = FuelSource::PetronPartner,
    ?OperationalAsset $asset = null,
    array $overrides = [],
): FuelRequest {
    $isPetron = $source === FuelSource::PetronPartner;
    $isBowser = $source === FuelSource::OnSiteBowser;

    return FuelRequest::query()->create([
        'reference' => 'FUEL-PRX-'.Str::upper(Str::random(8)),
        'requester_id' => $requester->id,
        'operational_asset_id' => $asset?->id,
        'quantity_litres' => 120.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Corridor haulage',
        'status' => FuelRequestStatus::Verified,
        'reviewed_by' => $verifier->id,
        'reviewed_at' => now()->subHour(),
        'approved_by' => $verifier->id,
        'approved_at' => now()->subHour(),
        'verified_by' => $verifier->id,
        'verified_at' => now()->subHour(),
        'fuel_source' => $source,
        'authorized_station_code' => $isPetron ? 'PET-C5-BGC' : ($isBowser ? 'BWS-YARD' : null),
        'authorized_station_name' => $isPetron
            ? 'Petron C-5 Diego Silang / Taguig'
            : ($isBowser ? 'Alibaton Balagtas Yard Tank' : 'Shell SLEX Southbound'),
        'po_number' => $isPetron ? 'FPO-2026-'.str_pad((string) random_int(1000, 9999), 4, '0', STR_PAD_LEFT) : null,
        'po_issued_at' => $isPetron ? now()->subHour() : null,
        'po_issued_by' => $isPetron ? $verifier->id : null,
        'po_expires_at' => $isPetron ? now()->addHours(48) : null,
        ...$overrides,
    ]);
}

it('grants fuel.record_proxy only to OperationsManager and exposes record_proxy_fuel capability accordingly', function (): void {
    $manager = proxyTestUser(RoleName::OperationsManager);
    $admin = proxyTestUser(RoleName::SystemAdministrator);
    $operator = proxyTestUser(RoleName::CraneOperator);

    expect(Role::findByName(RoleName::OperationsManager->value)->hasPermissionTo(PermissionName::FuelRecordProxy->value))->toBeTrue()
        ->and(Role::findByName(RoleName::OperationsManager->value)->hasPermissionTo(PermissionName::FuelRecord->value))->toBeFalse()
        ->and(Role::findByName(RoleName::SystemAdministrator->value)->hasPermissionTo(PermissionName::FuelRecordProxy->value))->toBeFalse()
        ->and(Role::findByName(RoleName::CraneOperator->value)->hasPermissionTo(PermissionName::FuelRecordProxy->value))->toBeFalse();

    expect(OperationsWorkspaceViewModel::capabilities($manager)['record_proxy_fuel'])->toBeTrue()
        ->and(OperationsWorkspaceViewModel::capabilities($admin)['record_proxy_fuel'])->toBeFalse()
        ->and(OperationsWorkspaceViewModel::capabilities($operator)['record_proxy_fuel'])->toBeFalse();
});

it('allows OperationsManager to proxy-log a verified Petron PO with receipt upload and with no-receipt reason, auditing telemetry and exports', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-12-01 10:00:00', 'Asia/Manila'));

    $operator = proxyTestUser(RoleName::CraneOperator, ['name' => 'Operator Juan']);
    $manager = proxyTestUser(RoleName::OperationsManager, ['name' => 'Manager Elena']);
    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-PRX-01',
        'name' => 'Prime Mover 01',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
        'meter_type' => 'odometer_km',
        'meter_value' => 45000,
    ]);

    // 1. Proxy log with receipt upload
    $petronReceiptReq = makeVerifiedFuelRequest($operator, $manager, FuelSource::PetronPartner, $truck);

    $this->actingAs($manager, 'web')
        ->post("/operations/fuel-requests/{$petronReceiptReq->id}/proxy-log", [
            'proxy_reason' => 'Operator phone battery died at Petron C-5; OR received via dispatch',
            'quantity_litres' => 118.5,
            'odometer_km' => 45320,
            'total_cost' => 7702.50,
            'fuel_station' => 'Petron C-5 Diego Silang / Taguig',
            'receipt_number' => 'CS-8821',
            'remarks' => 'Verified slip handed to dispatcher',
            'receipt' => UploadedFile::fake()->image('petron-slip.jpg'),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $petronReceiptReq->refresh();
    $receiptLog = FuelLog::query()->where('fuel_request_id', $petronReceiptReq->id)->sole();

    expect($petronReceiptReq->status)->toBe(FuelRequestStatus::Logged)
        ->and($receiptLog->is_proxy_recorded)->toBeTrue()
        ->and($receiptLog->proxy_reason)->toBe('Operator phone battery died at Petron C-5; OR received via dispatch')
        ->and($receiptLog->recorded_by)->toBe($manager->id)
        ->and($receiptLog->receipt_path)->not->toBeNull()
        ->and($receiptLog->receipt_number)->toBe('CS-8821')
        ->and($receiptLog->receiptState())->toBe(FuelReceiptState::ReceiptAttached)
        ->and((float) $truck->refresh()->meter_value)->toBe(45320.0)
        ->and(Attachment::query()->where('owner_id', $receiptLog->id)->exists())->toBeTrue();

    $auditEvent = AuditEvent::query()
        ->where('action', 'fuel.proxy_logged')
        ->where('subject_id', (string) $petronReceiptReq->id)
        ->sole();

    expect($auditEvent->actor_id)->toBe($manager->id)
        ->and($auditEvent->reason)->toBe('Operator phone battery died at Petron C-5; OR received via dispatch')
        ->and($auditEvent->after['is_proxy_recorded'] ?? null)->toBeTrue()
        ->and($auditEvent->after['proxy_reason'] ?? null)->toBe('Operator phone battery died at Petron C-5; OR received via dispatch')
        ->and($auditEvent->after['requester_id'] ?? null)->toBe($operator->id)
        ->and($auditEvent->after['recorded_by'] ?? null)->toBe($manager->id)
        ->and($auditEvent->after['fuel_source'] ?? null)->toBe(FuelSource::PetronPartner->value)
        ->and($auditEvent->after['po_number'] ?? null)->toBe($petronReceiptReq->po_number);

    // ViewModel and Mobile API resource both serialize proxy metadata
    $vm = FuelWorkspaceViewModel::single($petronReceiptReq->fresh(['requester', 'asset', 'logs.recorder', 'logs.attachments']));
    expect($vm['logs'][0]['is_proxy_recorded'])->toBeTrue()
        ->and($vm['logs'][0]['proxy_reason'])->toBe('Operator phone battery died at Petron C-5; OR received via dispatch');

    $apiRequest = Request::create('/api/v1/fuel-requests/'.$petronReceiptReq->id, 'GET');
    $apiRequest->setUserResolver(static fn () => $operator);
    $resourcePayload = (new FuelRequestResource($petronReceiptReq->fresh(['asset', 'job', 'logs'])))->toArray($apiRequest);
    expect($resourcePayload['logs'][0]['is_proxy_recorded'])->toBeTrue()
        ->and($resourcePayload['logs'][0]['proxy_reason'])->toBe('Operator phone battery died at Petron C-5; OR received via dispatch');

    // 2. Proxy log with no-receipt reason + formula-like text to test CSV sanitization
    $petronNoReceiptReq = makeVerifiedFuelRequest($operator, $manager, FuelSource::PetronPartner, $truck);
    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$petronNoReceiptReq->id}/proxy-log", [
            'proxy_reason' => '=HYPERLINK("http://evil.test") Operator device cracked on site',
            'quantity_litres' => 115,
            'no_receipt_reason' => 'receipt_lost',
            'no_receipt_note' => 'Thermal slip faded in rain',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $noReceiptLog = FuelLog::query()->where('fuel_request_id', $petronNoReceiptReq->id)->sole();
    expect($noReceiptLog->is_proxy_recorded)->toBeTrue()
        ->and($noReceiptLog->proxy_reason)->toBe('=HYPERLINK("http://evil.test") Operator device cracked on site')
        ->and($noReceiptLog->recorded_by)->toBe($manager->id)
        ->and($noReceiptLog->requiresReceiptReview())->toBeTrue();

    // Weekly summary tracks proxy_logged_count
    $weekly = app(GenerateWeeklyFuelConsumptionSummary::class)->execute($manager, now());
    expect($weekly['summary']['logs_count'])->toBe(2)
        ->and($weekly['summary']['proxy_logged_count'])->toBe(2);

    // FuelLogsExportDataset includes proxy columns and GenerateReportExportJob sanitizes formula characters
    $dataset = app(FuelLogsExportDataset::class);
    expect($dataset->headers())->toContain('Recorded via Proxy', 'Proxy Note');

    $export = ReportExport::query()->create([
        'user_id' => $manager->id,
        'export_type' => ReportExportType::FuelLogs,
        'format' => 'csv',
        'status' => ReportExportStatus::Queued,
        'filters' => [],
    ]);
    app()->call([new GenerateReportExportJob($export->id), 'handle']);
    $export->refresh();

    expect($export->status)->toBe(ReportExportStatus::Completed)
        ->and($export->file_path)->not->toBeNull();

    $csvContent = Storage::disk('private')->get((string) $export->file_path);
    expect($csvContent)
        ->toContain('Recorded via Proxy')
        ->toContain('Proxy Note')
        ->toContain('Yes')
        ->toContain('\'=HYPERLINK(""http://evil.test"") Operator device cracked on site');
});

it('allows OperationsManager to proxy-log an authorized on_site_bowser request without receipt photo and excludes it from receipt_review', function (): void {
    $operator = proxyTestUser(RoleName::CraneOperator);
    $manager = proxyTestUser(RoleName::OperationsManager);
    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-PRX-01',
        'name' => 'Crawler Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
        'meter_type' => 'hour_meter',
        'meter_value' => 1250.50,
    ]);

    $bowserReq = makeVerifiedFuelRequest($operator, $manager, FuelSource::OnSiteBowser, $crane);

    $this->actingAs($manager, 'web')
        ->post("/operations/fuel-requests/{$bowserReq->id}/proxy-log", [
            'proxy_reason' => 'Bowser gauge sheet submitted directly to yard clerk',
            'quantity_litres' => 120,
            'hour_meter' => 1262.25,
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $log = FuelLog::query()->where('fuel_request_id', $bowserReq->id)->sole();
    expect($bowserReq->refresh()->status)->toBe(FuelRequestStatus::Logged)
        ->and($log->is_proxy_recorded)->toBeTrue()
        ->and($log->proxy_reason)->toBe('Bowser gauge sheet submitted directly to yard clerk')
        ->and($log->no_receipt_reason)->toBe('on_site_bowser')
        ->and($log->receiptState())->toBe(FuelReceiptState::NotRequired)
        ->and($log->requiresReceiptReview())->toBeFalse()
        ->and($log->is_anomaly)->toBeFalse()
        ->and((float) $crane->refresh()->meter_value)->toBe(1262.25);

    $query = app(WorkspaceFuelRequestsQuery::class);
    expect($query->counts($manager)['receipt_review'])->toBe(0);
});

it('rejects missing or blank proxy_reason and non-verified requests with 422', function (): void {
    $operator = proxyTestUser(RoleName::CraneOperator);
    $manager = proxyTestUser(RoleName::OperationsManager);

    $verified = makeVerifiedFuelRequest($operator, $manager, FuelSource::OnSiteBowser);

    // Missing proxy_reason -> 422
    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$verified->id}/proxy-log", [
            'quantity_litres' => 100,
            'no_receipt_reason' => 'on_site_bowser',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['proxy_reason']);

    // Whitespace-only proxy_reason -> 422
    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$verified->id}/proxy-log", [
            'proxy_reason' => '    ',
            'quantity_litres' => 100,
            'no_receipt_reason' => 'on_site_bowser',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['proxy_reason']);

    // Non-verified statuses (submitted, cancelled, logged) -> 422
    foreach ([FuelRequestStatus::Submitted, FuelRequestStatus::Cancelled, FuelRequestStatus::Logged] as $status) {
        $req = FuelRequest::query()->create([
            'reference' => 'FUEL-ST-'.Str::upper(Str::random(6)),
            'requester_id' => $operator->id,
            'quantity_litres' => 80,
            'fuel_type' => 'diesel',
            'purpose' => 'Status gate check',
            'status' => $status,
            'fuel_source' => FuelSource::OnSiteBowser,
        ]);

        $this->actingAs($manager, 'web')
            ->postJson("/operations/fuel-requests/{$req->id}/proxy-log", [
                'proxy_reason' => 'Attempting invalid stage proxy log',
                'quantity_litres' => 80,
                'no_receipt_reason' => 'on_site_bowser',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['status']);
    }

    // Already-logged verified request cannot be proxy-logged twice -> 422
    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$verified->id}/proxy-log", [
            'proxy_reason' => 'Valid first proxy log',
            'quantity_litres' => 100,
            'no_receipt_reason' => 'on_site_bowser',
        ])
        ->assertRedirect();

    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$verified->id}/proxy-log", [
            'proxy_reason' => 'Duplicate proxy log attempt',
            'quantity_litres' => 100,
            'no_receipt_reason' => 'on_site_bowser',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['status']);
});

it('enforces RBAC and BR-FUL-014 blocking SystemAdministrator, CraneOperator, and self-requester OperationsManager with 403', function (): void {
    $operator = proxyTestUser(RoleName::CraneOperator);
    $manager = proxyTestUser(RoleName::OperationsManager);
    $otherManager = proxyTestUser(RoleName::OperationsManager);
    $admin = proxyTestUser(RoleName::SystemAdministrator);

    $req = makeVerifiedFuelRequest($operator, $manager, FuelSource::OnSiteBowser);

    // SystemAdministrator lacks fuel.record_proxy -> 403 (even on invalid/incomplete payload)
    $this->actingAs($admin, 'web')
        ->postJson("/operations/fuel-requests/{$req->id}/proxy-log", [])
        ->assertForbidden();

    // CraneOperator lacks fuel.record_proxy -> 403
    $this->actingAs($operator, 'web')
        ->postJson("/operations/fuel-requests/{$req->id}/proxy-log", [
            'proxy_reason' => 'Operator trying proxy endpoint',
            'quantity_litres' => 120,
            'no_receipt_reason' => 'on_site_bowser',
        ])
        ->assertForbidden();

    // OperationsManager trying to proxy-log their OWN request -> 403 (BR-FUL-014)
    $ownRequest = makeVerifiedFuelRequest($manager, $otherManager, FuelSource::OnSiteBowser);
    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$ownRequest->id}/proxy-log", [
            'proxy_reason' => 'Attempting self proxy log',
            'quantity_litres' => 120,
            'no_receipt_reason' => 'on_site_bowser',
        ])
        ->assertForbidden();

    expect($ownRequest->refresh()->status)->toBe(FuelRequestStatus::Verified)
        ->and($ownRequest->logs()->count())->toBe(0);
});

it('enforces BR-FUL-014 submitted_by guard across review, verify, extend PO, reissue, and proxy-log', function (): void {
    $operator = proxyTestUser(RoleName::CraneOperator);
    $submittingManager = proxyTestUser(RoleName::OperationsManager);
    $independentManager = proxyTestUser(RoleName::OperationsManager);

    $submittedOnBehalf = FuelRequest::query()->create([
        'reference' => 'FUEL-SUB-001',
        'requester_id' => $operator->id,
        'submitted_by' => $submittingManager->id,
        'quantity_litres' => 100.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Emergency site top-up',
        'status' => FuelRequestStatus::Submitted,
    ]);

    expect($submittedOnBehalf->submitter?->id)->toBe($submittingManager->id)
        ->and($submittedOnBehalf->isSelfActor($submittingManager))->toBeTrue()
        ->and($submittedOnBehalf->isSelfActor($operator))->toBeTrue()
        ->and($submittedOnBehalf->isSelfActor($independentManager))->toBeFalse();

    // Submitting manager cannot approve/reject via review -> 403
    $this->actingAs($submittingManager, 'web')
        ->post("/operations/fuel-requests/{$submittedOnBehalf->id}/review", [
            'decision' => 'approved',
            'fuel_source' => 'petron_partner',
            'authorized_station_code' => 'PET-BLG',
        ])
        ->assertForbidden();

    // Even if approved by someone else, submitting manager cannot verify via transition -> 403
    $approvedOnBehalf = FuelRequest::query()->create([
        'reference' => 'FUEL-SUB-002',
        'requester_id' => $operator->id,
        'submitted_by' => $submittingManager->id,
        'quantity_litres' => 100.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Split-role check',
        'status' => FuelRequestStatus::Approved,
        'approved_by' => $independentManager->id,
        'approved_at' => now(),
        'fuel_source' => FuelSource::PetronPartner,
        'authorized_station_code' => 'PET-BLG',
        'authorized_station_name' => 'Petron Balagtas - MacArthur Hwy',
    ]);
    $this->actingAs($submittingManager, 'web')
        ->post("/operations/fuel-requests/{$approvedOnBehalf->id}/status", [
            'status' => 'verified',
        ])
        ->assertForbidden();

    // Independent manager approves & releases submittedOnBehalf
    $this->actingAs($independentManager, 'web')
        ->post("/operations/fuel-requests/{$submittedOnBehalf->id}/review", [
            'decision' => 'approved',
            'fuel_source' => 'petron_partner',
            'authorized_station_code' => 'PET-BLG',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $submittedOnBehalf->refresh();
    expect($submittedOnBehalf->status)->toBe(FuelRequestStatus::Verified);

    // Submitting manager cannot extend PO -> 403
    $this->actingAs($submittingManager, 'web')
        ->patch("/operations/fuel-requests/{$submittedOnBehalf->id}/po-expiry", [
            'po_validity_hours' => 72,
            'reason' => 'Attempting self submitter extend',
        ])
        ->assertForbidden();

    // Submitting manager cannot reissue -> 403
    $this->actingAs($submittingManager, 'web')
        ->post("/operations/fuel-requests/{$submittedOnBehalf->id}/reissue", [
            'fuel_source' => 'petron_partner',
            'authorized_station_code' => 'PET-CLARK',
            'reason' => 'Attempting self submitter reissue',
        ])
        ->assertForbidden();

    // Submitting manager cannot proxy-log -> 403
    $this->actingAs($submittingManager, 'web')
        ->post("/operations/fuel-requests/{$submittedOnBehalf->id}/proxy-log", [
            'proxy_reason' => 'Attempting self submitter proxy log',
            'quantity_litres' => 100,
            'no_receipt_reason' => 'receipt_lost',
        ])
        ->assertForbidden();

    // Reissue by independent manager preserves submitted_by so submitting manager stays blocked on replacement!
    $this->actingAs($independentManager, 'web')
        ->post("/operations/fuel-requests/{$submittedOnBehalf->id}/reissue", [
            'fuel_source' => 'petron_partner',
            'authorized_station_code' => 'PET-CLARK',
            'reason' => 'Route changed to Clark',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $replacement = FuelRequest::query()->where('superseded_from_request_id', $submittedOnBehalf->id)->sole();
    expect($replacement->submitted_by)->toBe($submittingManager->id);

    $this->actingAs($submittingManager, 'web')
        ->post("/operations/fuel-requests/{$replacement->id}/proxy-log", [
            'proxy_reason' => 'Still blocked on replacement',
            'quantity_litres' => 100,
            'no_receipt_reason' => 'receipt_lost',
        ])
        ->assertForbidden();

    // Independent manager CAN proxy-log the replacement cleanly
    $this->actingAs($independentManager, 'web')
        ->post("/operations/fuel-requests/{$replacement->id}/proxy-log", [
            'proxy_reason' => 'Independent office clerk logged slip',
            'quantity_litres' => 100,
            'receipt' => UploadedFile::fake()->image('clark-slip.jpg'),
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    expect($replacement->refresh()->status)->toBe(FuelRequestStatus::Logged);
});

it('reuses soft anomaly checks and cleans up staged fuel log if receipt attachment upload fails', function (): void {
    $operator = proxyTestUser(RoleName::CraneOperator);
    $manager = proxyTestUser(RoleName::OperationsManager);

    $expiredPetron = makeVerifiedFuelRequest($operator, $manager, FuelSource::PetronPartner, null, [
        'po_expires_at' => now()->subHours(2),
    ]);

    app(RecordProxyFuelLog::class)->handle($manager, $expiredPetron, 'Late OR received at office', [
        'quantity_litres' => 120,
        'fuel_station' => 'Shell Balagtas',
        'receipt' => UploadedFile::fake()->image('late-slip.jpg'),
    ]);

    $log = FuelLog::query()->where('fuel_request_id', $expiredPetron->id)->sole();
    expect($log->is_proxy_recorded)->toBeTrue()
        ->and($log->is_anomaly)->toBeTrue()
        ->and($log->anomaly_reason)->toContain('PO expired at logging')->toContain('Station mismatch');

    // Upload failure compensation: staged log is removed and request remains Verified
    $failingReq = makeVerifiedFuelRequest($operator, $manager, FuelSource::PetronPartner);
    $failingStorage = Mockery::mock(StorageFallbackServiceInterface::class);
    $failingStorage->shouldReceive('resolveProtectedDisk')->andThrow(new RuntimeException('Simulated object storage outage'));
    app()->instance(StorageFallbackServiceInterface::class, $failingStorage);

    expect(fn () => app(RecordProxyFuelLog::class)->handle($manager, $failingReq, 'Office slip upload test', [
        'quantity_litres' => 110,
        'receipt' => UploadedFile::fake()->image('fail.jpg'),
    ]))->toThrow(RuntimeException::class, 'Simulated object storage outage');

    expect($failingReq->refresh()->status)->toBe(FuelRequestStatus::Verified)
        ->and(FuelLog::query()->where('fuel_request_id', $failingReq->id)->count())->toBe(0);
});
