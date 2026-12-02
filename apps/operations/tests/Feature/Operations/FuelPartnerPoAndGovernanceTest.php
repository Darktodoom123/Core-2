<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelReceiptState;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelStationCatalog;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelProfile;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Reporting\Actions\GenerateWeeklyFuelConsumptionSummary;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportCsvWriter;
use App\Platform\Reporting\Exports\FuelLogsExportDataset;
use App\Platform\Reporting\Exports\WeeklyFuelConsumptionExportDataset;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('private');
});

afterEach(fn () => Carbon::setTestNow());

function fuelGovUser(RoleName $role, array $overrides = []): User
{
    $user = User::factory()->create(['is_active' => true, ...$overrides]);
    $user->syncRoles([$role->value]);

    return $user;
}

function makeSubmittedFuelRequest(User $requester, ?OperationalAsset $asset = null, ?DispatchJob $job = null, float $litres = 100.0): FuelRequest
{
    return FuelRequest::query()->create([
        'reference' => 'FUEL-GOV-'.Str::upper(Str::random(8)),
        'requester_id' => $requester->id,
        'operational_asset_id' => $asset?->id,
        'dispatch_job_id' => $job?->id,
        'quantity_litres' => $litres,
        'fuel_type' => 'diesel',
        'purpose' => 'Corridor haulage',
        'status' => FuelRequestStatus::Submitted,
    ]);
}

it('exposes curated Petron and bowser catalog config and computes smart asset defaults', function (): void {
    $catalog = app(FuelStationCatalog::class);
    $payload = $catalog->configPayload();

    expect($payload['partner'])->toBe(['key' => 'petron', 'name' => 'Petron'])
        ->and($payload['po_validity'])->toBe(['default_hours' => 48, 'min_hours' => 4, 'max_hours' => 168])
        ->and($payload['stations']['petron_partner'])->toHaveCount(8)
        ->and($payload['stations']['on_site_bowser'])->toHaveCount(3)
        ->and(array_column($payload['fuel_sources'], 'value'))->toBe(['petron_partner', 'on_site_bowser', 'other_retail']);

    $towerCrane = OperationalAsset::query()->create(['code' => 'TWR-GOV-1', 'name' => 'Tower Crane', 'kind' => 'tower_crane', 'subtype' => 'Luffing Tower Crane', 'status' => AssetStatus::Available, 'meter_type' => 'hour_meter']);
    $roughTerrain = OperationalAsset::query()->create(['code' => 'RTC-GOV-1', 'name' => 'RT Crane', 'kind' => 'crane', 'subtype' => 'Rough-Terrain Crane', 'status' => AssetStatus::Available, 'meter_type' => 'hour_meter']);
    $excavator = OperationalAsset::query()->create(['code' => 'HEQ-GOV-1', 'name' => 'Excavator', 'kind' => 'equipment', 'subtype' => 'Crawler Excavator', 'status' => AssetStatus::Available, 'meter_type' => 'hour_meter']);
    $truck = OperationalAsset::query()->create(['code' => 'TRK-GOV-1', 'name' => 'Prime Mover', 'kind' => 'truck', 'subtype' => 'prime_mover', 'status' => AssetStatus::Available, 'meter_type' => 'odometer_km', 'registration_number' => 'NAA-1234']);
    $roadCrane = OperationalAsset::query()->create(['code' => 'MOB-GOV-1', 'name' => 'Truck Crane', 'kind' => 'crane', 'subtype' => 'Truck Crane', 'status' => AssetStatus::Available, 'meter_type' => 'hour_meter']);

    expect($catalog->smartDefaultForAsset($towerCrane))->toBe(FuelSource::OnSiteBowser)
        ->and($catalog->smartDefaultForAsset($roughTerrain))->toBe(FuelSource::OnSiteBowser)
        ->and($catalog->smartDefaultForAsset($excavator))->toBe(FuelSource::OnSiteBowser)
        ->and($catalog->smartDefaultForAsset($truck))->toBe(FuelSource::PetronPartner)
        ->and($catalog->smartDefaultForAsset($roadCrane))->toBe(FuelSource::PetronPartner)
        ->and($catalog->smartDefaultForAsset(null))->toBe(FuelSource::PetronPartner);

    expect($catalog->resolveStation(FuelSource::PetronPartner, 'PET-BLG', 'Ignored Override'))->toBe([
        'code' => 'PET-BLG',
        'name' => 'Petron Balagtas - MacArthur Hwy',
    ]);
    expect($catalog->resolveStation(FuelSource::PetronPartner, null, '  Petron Meycauayan  '))->toBe([
        'code' => null,
        'name' => 'Petron Meycauayan',
    ]);
});

it('executes 1-step approve and release for petron_partner, on_site_bowser, and other_retail with monotonic POs and single notification', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-12-01 09:00:00', 'Asia/Manila'));

    $operator = fuelGovUser(RoleName::CraneOperator);
    $manager = fuelGovUser(RoleName::OperationsManager);
    $truck = OperationalAsset::query()->create(['code' => 'TRK-PO-01', 'name' => 'Prime Mover', 'kind' => 'truck', 'status' => AssetStatus::Available, 'registration_number' => 'ABC-9081']);

    // 1. Petron Partner -> monotonic FPO-2026-0001, canonical branch, 24h validity, ONE Verified notification.
    $petron1 = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petron1->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-NLEX-BLG',
        'external_po_number' => 'ACCT-2026-778',
        'po_validity_hours' => 24,
        'reason' => 'NLEX corridor delivery',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $petron1->refresh();
    expect($petron1->status)->toBe(FuelRequestStatus::Verified)
        ->and($petron1->fuel_source)->toBe(FuelSource::PetronPartner)
        ->and($petron1->authorized_station_code)->toBe('PET-NLEX-BLG')
        ->and($petron1->authorized_station_name)->toBe('Petron NLEX Balagtas / Bocaue')
        ->and($petron1->po_number)->toBe('FPO-2026-0001')
        ->and($petron1->external_po_number)->toBe('ACCT-2026-778')
        ->and($petron1->po_issued_by)->toBe($manager->id)
        ->and($petron1->po_issued_at?->equalTo(now()))->toBeTrue()
        ->and($petron1->po_expires_at?->equalTo(now()->addHours(24)))->toBeTrue();

    $petron1Notifications = Notification::query()->where('notifiable_id', $operator->id)->get();
    expect($petron1Notifications)->toHaveCount(1)
        ->and($petron1Notifications->first()->data['status'])->toBe('verified')
        ->and($petron1Notifications->first()->data['po_number'])->toBe('FPO-2026-0001')
        ->and($petron1Notifications->first()->data['authorized_station_name'])->toBe('Petron NLEX Balagtas / Bocaue');

    // Second Petron Partner -> monotonic FPO-2026-0002; rejects missing station when fuel_source is explicit.
    $petron2 = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petron2->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
    ])->assertSessionHasErrors('authorized_station_name');

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petron2->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-CLARK',
    ])->assertRedirect()->assertSessionHasNoErrors();
    expect($petron2->refresh()->po_number)->toBe('FPO-2026-0002');

    // 2. On-Site Bowser -> po_number MUST remain null.
    $bowser = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$bowser->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'on_site_bowser',
        'authorized_station_code' => 'BWS-YARD',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $bowser->refresh();
    expect($bowser->status)->toBe(FuelRequestStatus::Verified)
        ->and($bowser->fuel_source)->toBe(FuelSource::OnSiteBowser)
        ->and($bowser->authorized_station_code)->toBe('BWS-YARD')
        ->and($bowser->authorized_station_name)->toBe('Alibaton Balagtas Yard Tank')
        ->and($bowser->po_number)->toBeNull()
        ->and($bowser->po_issued_at)->toBeNull()
        ->and($bowser->po_expires_at)->toBeNull();

    // 3. Other Retail -> requires mandatory reason and preserves decision_reason through logged.
    $retail = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$retail->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'other_retail',
        'authorized_station_name' => 'Shell SLEX Southbound',
    ])->assertSessionHasErrors('reason');

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$retail->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'other_retail',
        'authorized_station_name' => 'Shell SLEX Southbound',
        'reason' => 'Nearest Petron closed for tank maintenance',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $retail->refresh();
    expect($retail->status)->toBe(FuelRequestStatus::Verified)
        ->and($retail->fuel_source)->toBe(FuelSource::OtherRetail)
        ->and($retail->po_number)->toBeNull()
        ->and($retail->decision_reason)->toBe('Nearest Petron closed for tank maintenance');

    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$retail->id}/logs", [
        'quantity_litres' => 95,
        'total_cost' => 6175.00,
        'fuel_station' => 'Shell SLEX Southbound',
        'receipt' => UploadedFile::fake()->image('shell.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    expect($retail->refresh()->status)->toBe(FuelRequestStatus::Logged)
        ->and($retail->decision_reason)->toBe('Nearest Petron closed for tank maintenance');
});

it('enforces BR-FUL-014 across review, verify, extend PO, and reissue', function (): void {
    $dualRole = fuelGovUser(RoleName::OperationsManager);
    $dualRole->assignRole(RoleName::CraneOperator->value);
    $otherManager = fuelGovUser(RoleName::OperationsManager);

    $own = makeSubmittedFuelRequest($dualRole);

    // Self review -> 403
    $this->actingAs($dualRole, 'web')->post("/operations/fuel-requests/{$own->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
    ])->assertForbidden();

    // Independent manager approves & releases
    $this->actingAs($otherManager, 'web')->post("/operations/fuel-requests/{$own->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
    ])->assertRedirect()->assertSessionHasNoErrors();

    // Self extend PO -> 403
    $this->actingAs($dualRole, 'web')->patch("/operations/fuel-requests/{$own->id}/po-expiry", [
        'po_validity_hours' => 72,
        'reason' => 'Attempting self-extension',
    ])->assertForbidden();

    // Self reissue -> 403
    $this->actingAs($dualRole, 'web')->post("/operations/fuel-requests/{$own->id}/reissue", [
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-CLARK',
        'reason' => 'Attempting self-reissue',
    ])->assertForbidden();
});

it('enforces active external_po_number format and uniqueness, and allows reuse after cancellation or rejection', function (): void {
    $operator = fuelGovUser(RoleName::CraneOperator);
    $manager = fuelGovUser(RoleName::OperationsManager);

    $first = makeSubmittedFuelRequest($operator);
    $second = makeSubmittedFuelRequest($operator);

    // Invalid regex rejected
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$first->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'external_po_number' => '***BAD###',
    ])->assertSessionHasErrors('external_po_number');

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$first->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'external_po_number' => 'EXT-PO-900',
    ])->assertRedirect()->assertSessionHasNoErrors();

    // Duplicate (different casing + spaces) blocked while first is active
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$second->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-CLARK',
        'external_po_number' => '  ext-po-900 ',
    ])->assertSessionHasErrors('external_po_number');

    // Cancel first -> external PO can now be reused on second!
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$first->id}/cancel", [
        'reason' => 'Dispatch postponed',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$second->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-CLARK',
        'external_po_number' => 'EXT-PO-900',
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect($second->refresh()->external_po_number)->toBe('EXT-PO-900');
});

it('supports cancel, extend PO, and atomic reissue lifecycles while preserving voided PO numbers', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-12-01 08:00:00', 'Asia/Manila'));

    $operator = fuelGovUser(RoleName::CraneOperator);
    $manager = fuelGovUser(RoleName::OperationsManager);
    $truck = OperationalAsset::query()->create(['code' => 'TRK-LIFE-01', 'name' => 'Hauler', 'kind' => 'truck', 'status' => AssetStatus::Available]);

    // Release PO #1
    $req1 = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$req1->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'po_validity_hours' => 12,
    ])->assertRedirect()->assertSessionHasNoErrors();
    $req1->refresh();
    $originalPo = $req1->po_number;
    expect($originalPo)->toBe('FPO-2026-0001');

    // Extend PO keeps SAME po_number, updates expiry + external PO, audits fuel.po_extended, notifies requester
    Carbon::setTestNow(Carbon::parse('2026-12-01 12:00:00', 'Asia/Manila'));
    $this->actingAs($manager, 'web')->patch("/operations/fuel-requests/{$req1->id}/po-expiry", [
        'po_validity_hours' => 72,
        'external_po_number' => 'ACC-EXT-500',
        'reason' => 'Traffic delay on NLEX',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $req1->refresh();
    expect($req1->po_number)->toBe($originalPo)
        ->and($req1->external_po_number)->toBe('ACC-EXT-500')
        ->and($req1->po_expires_at?->equalTo(now()->addHours(72)))->toBeTrue();
    expect(AuditEvent::query()->where('action', 'fuel.po_extended')->where('subject_id', (string) $req1->id)->exists())->toBeTrue();
    expect(Notification::query()->where('notifiable_id', $operator->id)->get()->pluck('data.event')->all())
        ->toContain('fuel.po_extended');

    // Atomic Reissue -> voids req1 (keeping FPO-2026-0001), creates linked replacement with fresh FPO-2026-0002 & can reuse ACC-EXT-500
    $beforeNotifCount = Notification::query()->where('notifiable_id', $operator->id)->count();
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$req1->id}/reissue", [
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-PORT',
        'external_po_number' => 'ACC-EXT-500',
        'po_validity_hours' => 48,
        'reason' => 'Route changed to Manila North Harbor',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $req1->refresh();
    $replacement = FuelRequest::query()->where('superseded_from_request_id', $req1->id)->sole();
    expect($req1->status)->toBe(FuelRequestStatus::Cancelled)
        ->and($req1->po_number)->toBe('FPO-2026-0001')
        ->and($req1->cancelled_by)->toBe($manager->id)
        ->and($req1->cancellation_reason)->toBe('Route changed to Manila North Harbor')
        ->and($replacement->status)->toBe(FuelRequestStatus::Verified)
        ->and($replacement->po_number)->toBe('FPO-2026-0002')
        ->and($replacement->authorized_station_code)->toBe('PET-PORT')
        ->and($replacement->external_po_number)->toBe('ACC-EXT-500')
        ->and($replacement->getAttribute('client_request_id'))->toBeNull();

    // Audits both cancelled + reissued, and sends ONLY ONE notification for the replacement
    expect(AuditEvent::query()->where('action', 'fuel.cancelled')->where('subject_id', (string) $req1->id)->first()?->after['superseded_by_request_id'] ?? null)
        ->toBe($replacement->id);
    expect(AuditEvent::query()->where('action', 'fuel.reissued')->where('subject_id', (string) $replacement->id)->exists())->toBeTrue();
    expect(Notification::query()->where('notifiable_id', $operator->id)->count())->toBe($beforeNotifCount + 1);

    // Reissue switching from Petron PO to Other Retail (no PO number on new replacement)
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$replacement->id}/reissue", [
        'fuel_source' => 'other_retail',
        'authorized_station_name' => 'Caltex Port Area',
        'reason' => 'Petron R-10 terminal offline',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $retailReplacement = FuelRequest::query()->where('superseded_from_request_id', $replacement->id)->sole();
    expect($replacement->refresh()->status)->toBe(FuelRequestStatus::Cancelled)
        ->and($replacement->po_number)->toBe('FPO-2026-0002')
        ->and($retailReplacement->fuel_source)->toBe(FuelSource::OtherRetail)
        ->and($retailReplacement->po_number)->toBeNull()
        ->and($retailReplacement->decision_reason)->toBe('Petron R-10 terminal offline');

    // Standalone Cancel from Approved/Verified and refusal from Logged
    $reqCancel = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$reqCancel->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-MOA',
    ])->assertRedirect();
    $reqCancel->refresh();
    expect($reqCancel->po_number)->toBe('FPO-2026-0003');

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$reqCancel->id}/cancel", [
        'reason' => 'Job cancelled by client',
    ])->assertRedirect()->assertSessionHasNoErrors();
    expect($reqCancel->refresh()->status)->toBe(FuelRequestStatus::Cancelled)
        ->and($reqCancel->po_number)->toBe('FPO-2026-0003');

    // Cannot cancel a Logged request
    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$retailReplacement->id}/logs", [
        'quantity_litres' => 90,
        'total_cost' => 5850,
        'receipt' => UploadedFile::fake()->image('r.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$retailReplacement->id}/cancel", [
        'reason' => 'Too late',
    ])->assertSessionHasErrors('status');
});

it('renders audited zero-PII mPDF PO slips only for verified or logged Petron POs', function (): void {
    $operator = fuelGovUser(RoleName::CraneOperator, [
        'name' => 'Juan Dela Cruz',
        'email' => 'juan.secret.pii@alibaton.test',
        'phone' => '+639179998888',
    ]);
    PersonnelProfile::query()->create([
        'user_id' => $operator->id,
        'employee_number' => 'EMP-SECRET-777',
    ]);
    $manager = fuelGovUser(RoleName::OperationsManager, ['name' => 'Maria Approver']);
    $stranger = User::factory()->create(['is_active' => true]);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-SLIP-01',
        'name' => 'Volvo FMX Prime Mover',
        'kind' => 'truck',
        'registration_number' => 'NDE-4421',
        'status' => AssetStatus::Available,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-SLIP-01',
        'client' => 'Metro Rail',
        'title' => 'Girder Haul',
        'site' => 'Clark Depot',
        'status' => DispatchStatus::Dispatched,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now(),
        'scheduled_end' => now()->addHours(6),
        'created_by' => $manager->id,
    ]);

    $petronReq = makeSubmittedFuelRequest($operator, $truck, $job, 150.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petronReq->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'external_po_number' => 'ACCT-SLIP-10',
    ])->assertRedirect();
    $petronReq->refresh();

    // Verify rendered HTML contains operational details and ZERO PII
    $html = view('reports.fuel-po-slip-pdf', [
        'fuelRequest' => $petronReq->load(['requester:id,name', 'asset:id,code,name,registration_number', 'job:id,reference,title', 'approver:id,name', 'verifier:id,name', 'poIssuer:id,name']),
        'title' => "Fuel PO Slip {$petronReq->po_number}",
    ])->render();

    expect($html)
        ->toContain('Alibaton')
        ->toContain($petronReq->po_number)
        ->toContain('ACCT-SLIP-10')
        ->toContain('Petron Balagtas - MacArthur Hwy')
        ->toContain('Juan Dela Cruz')
        ->toContain('TRK-SLIP-01')
        ->toContain('NDE-4421')
        ->toContain('DSP-SLIP-01')
        ->toContain('Maria Approver')
        ->not->toContain('juan.secret.pii@alibaton.test')
        ->not->toContain('+639179998888')
        ->not->toContain('EMP-SECRET-777');

    // Inline PDF stream succeeds with security headers + audit
    $inline = $this->actingAs($manager, 'web')
        ->get("/operations/fuel-requests/{$petronReq->id}/po-slip")
        ->assertOk()
        ->assertHeader('Content-Type', 'application/pdf')
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    expect($inline->headers->get('Cache-Control'))->toContain('no-store')->toContain('private')
        ->and($inline->headers->get('Content-Disposition'))->toStartWith('inline;')
        ->and(substr($inline->getContent(), 0, 5))->toBe('%PDF-');

    // Attachment download flag works
    $download = $this->actingAs($manager, 'web')
        ->get("/operations/fuel-requests/{$petronReq->id}/po-slip?download=1")
        ->assertOk();
    expect($download->headers->get('Content-Disposition'))->toStartWith('attachment;');

    expect(AuditEvent::query()->where('action', 'fuel.po_slip_downloaded')->where('subject_id', (string) $petronReq->id)->count())->toBe(2);

    // Unauthorized user -> 403
    $this->actingAs($stranger, 'web')->get("/operations/fuel-requests/{$petronReq->id}/po-slip")->assertForbidden();

    // Cancelled Petron PO -> 422
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petronReq->id}/cancel", ['reason' => 'Voided'])->assertRedirect();
    $this->actingAs($manager, 'web')->get("/operations/fuel-requests/{$petronReq->id}/po-slip")->assertUnprocessable();

    // On-site bowser -> 422
    $bowserReq = makeSubmittedFuelRequest($operator, $truck);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$bowserReq->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'on_site_bowser',
        'authorized_station_code' => 'BWS-YARD',
    ])->assertRedirect();
    $this->actingAs($manager, 'web')->get("/operations/fuel-requests/{$bowserReq->id}/po-slip")->assertUnprocessable();
});

it('exempts authorized on_site_bowser logs from receipt review while still flagging petron_partner bowser claims', function (): void {
    $operator = fuelGovUser(RoleName::CraneOperator);
    $manager = fuelGovUser(RoleName::OperationsManager);

    // Authorized On-Site Bowser: mobile operator submits log with NO receipt and NO no_receipt_reason -> auto-defaults cleanly!
    $bowserReq = makeSubmittedFuelRequest($operator);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$bowserReq->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'on_site_bowser',
        'authorized_station_code' => 'BWS-YARD',
    ])->assertRedirect();

    actingAsFieldApp($operator)->postJson("/api/v1/fuel-requests/{$bowserReq->id}/logs", [
        'quantity_litres' => 100,
    ])->assertCreated()
        ->assertJsonPath('data.logs.0.fuel_station', 'Alibaton Balagtas Yard Tank')
        ->assertJsonPath('data.logs.0.no_receipt_reason', 'on_site_bowser')
        ->assertJsonPath('data.logs.0.receipt_state', FuelReceiptState::NotRequired->value)
        ->assertJsonPath('data.logs.0.requires_receipt_review', false)
        ->assertJsonPath('data.logs.0.is_anomaly', false);

    $bowserLog = FuelLog::query()->where('fuel_request_id', $bowserReq->id)->sole();
    // Manual receipt-review on exempt bowser log fails cleanly (not awaiting review)
    $this->actingAs($manager, 'web')->post("/operations/fuel-logs/{$bowserLog->id}/receipt-review")
        ->assertSessionHasErrors('receipt');

    // Petron Partner claiming on_site_bowser -> STILL requires receipt review AND flags source_mismatch!
    $petronReq = makeSubmittedFuelRequest($operator);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petronReq->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
    ])->assertRedirect();

    actingAsFieldApp($operator)->postJson("/api/v1/fuel-requests/{$petronReq->id}/logs", [
        'quantity_litres' => 100,
        'no_receipt_reason' => 'on_site_bowser',
    ])->assertCreated()
        ->assertJsonPath('data.logs.0.receipt_state', FuelReceiptState::ExceptionPendingReview->value)
        ->assertJsonPath('data.logs.0.requires_receipt_review', true)
        ->assertJsonPath('data.logs.0.is_anomaly', true);

    $petronLog = FuelLog::query()->where('fuel_request_id', $petronReq->id)->sole();
    expect($petronLog->anomaly_reason)->toContain('Source mismatch');

    $query = app(WorkspaceFuelRequestsQuery::class);
    expect($query->counts($manager)['receipt_review'])->toBe(1)
        ->and($query->paginate($manager, ['status' => 'receipt_review'])->getCollection()->pluck('id')->all())
        ->toBe([$petronReq->id]);
});

it('flags soft anomalies without 422 traps for PO expiry with clock-skew guard, station mismatch, duplicate receipt, and missing retail cost', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-12-01 08:00:00', 'Asia/Manila'));

    $operator = fuelGovUser(RoleName::CraneOperator);
    $manager = fuelGovUser(RoleName::OperationsManager);

    // 1. Offline dispensed_at BEFORE expiry is trusted (no PO-expired anomaly)
    $offlineOk = makeSubmittedFuelRequest($operator);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$offlineOk->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'po_validity_hours' => 4, // expires 12:00
    ])->assertRedirect();

    Carbon::setTestNow(Carbon::parse('2026-12-01 14:00:00', 'Asia/Manila')); // synced 2h after expiry
    // API still reports is_po_expired = true AND can_record = true
    actingAsFieldApp($operator)->getJson("/api/v1/fuel-requests/{$offlineOk->id}")
        ->assertOk()
        ->assertJsonPath('data.is_po_expired', true)
        ->assertJsonPath('data.can_record', true);

    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$offlineOk->id}/logs", [
        'quantity_litres' => 100,
        'total_cost' => 6500,
        'receipt_number' => 'OR-1001',
        'dispensed_at' => Carbon::parse('2026-12-01 11:30:00', 'Asia/Manila')->toIso8601String(),
        'receipt' => UploadedFile::fake()->image('ok.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated()
        ->assertJsonPath('data.logs.0.is_anomaly', false);

    // 2. Spoofed dispensed_at BEFORE po_issued_at - 5m fails clock-skew guard -> falls back to now() -> flags PO expired!
    // Also triggers station_mismatch AND duplicate_receipt!
    Carbon::setTestNow(Carbon::parse('2026-12-01 08:00:00', 'Asia/Manila'));
    $spoofed = makeSubmittedFuelRequest($operator);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$spoofed->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'po_validity_hours' => 4, // expires 12:00
    ])->assertRedirect();

    Carbon::setTestNow(Carbon::parse('2026-12-01 14:00:00', 'Asia/Manila'));
    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$spoofed->id}/logs", [
        'quantity_litres' => 100,
        'total_cost' => 6500,
        'fuel_station' => 'Petron Balagtas - MacArthur Hwy',
        'receipt_number' => 'or 1001', // normalized duplicate of OR-1001 at same station
        'dispensed_at' => Carbon::parse('2026-12-01 07:00:00', 'Asia/Manila')->toIso8601String(), // spoofed pre-issuance
        'receipt' => UploadedFile::fake()->image('dup.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated()
        ->assertJsonPath('data.logs.0.is_anomaly', true);

    $spoofedLog = FuelLog::query()->where('fuel_request_id', $spoofed->id)->sole();
    expect($spoofedLog->anomaly_reason)
        ->toContain('PO expired at logging')
        ->toContain('Duplicate receipt');

    // 3. Station mismatch on Petron PO
    $wrongStation = makeSubmittedFuelRequest($operator);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$wrongStation->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
    ])->assertRedirect();

    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$wrongStation->id}/logs", [
        'quantity_litres' => 100,
        'total_cost' => 6500,
        'fuel_station' => 'Shell Balagtas',
        'receipt' => UploadedFile::fake()->image('shell.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated()
        ->assertJsonPath('data.logs.0.is_anomaly', true);

    expect(FuelLog::query()->where('fuel_request_id', $wrongStation->id)->sole()->anomaly_reason)
        ->toContain('Station mismatch');

    // 4. Missing retail cost on Other Retail
    $missingCost = makeSubmittedFuelRequest($operator);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$missingCost->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'other_retail',
        'authorized_station_name' => 'Caltex NLEX',
        'reason' => 'Emergency fill',
    ])->assertRedirect();

    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$missingCost->id}/logs", [
        'quantity_litres' => 100,
        'fuel_station' => 'Caltex NLEX',
        'receipt' => UploadedFile::fake()->image('caltex.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated()
        ->assertJsonPath('data.logs.0.is_anomaly', true);

    expect(FuelLog::query()->where('fuel_request_id', $missingCost->id)->sole()->anomaly_reason)
        ->toContain('Missing retail cost');
});

it('supports workspace search, fuel_source filter, fuel_config, mobile station_config, weekly breakdowns, PO hygiene, and export columns', function (): void {
    Queue::fake();
    Carbon::setTestNow(Carbon::parse('2026-12-01 10:00:00', 'Asia/Manila'));

    $operator = fuelGovUser(RoleName::CraneOperator);
    $manager = fuelGovUser(RoleName::OperationsManager);
    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-RPT-01',
        'name' => 'Report Truck',
        'kind' => 'truck',
        'registration_number' => 'NCR-8822',
        'status' => AssetStatus::Available,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-RPT-01',
        'client' => 'Metro Client',
        'title' => 'Corridor Run',
        'site' => 'Taguig',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $manager->id,
    ]);
    DispatchPersonnelAssignment::query()->create(['dispatch_job_id' => $job->id, 'user_id' => $operator->id, 'assignment_type' => 'operator', 'assigned_by' => $manager->id, 'active_from' => now()->subHour()]);
    DispatchAssetAssignment::query()->create(['dispatch_job_id' => $job->id, 'operational_asset_id' => $truck->id, 'assignment_type' => 'primary', 'assigned_by' => $manager->id, 'active_from' => now()->subHour()]);

    // Mobile options include station_config and registration_number
    actingAsFieldApp($operator)->getJson('/api/v1/fuel-options')
        ->assertOk()
        ->assertJsonPath('data.assets.0.registration_number', 'NCR-8822')
        ->assertJsonPath('data.station_config.partner.key', 'petron')
        ->assertJsonCount(8, 'data.station_config.stations.petron_partner');

    // 1. Logged Petron fill (150 L, PHP 9,750)
    $petronLogged = makeSubmittedFuelRequest($operator, $truck, $job, 150.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$petronLogged->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BLG',
        'external_po_number' => 'ACCT-RPT-1',
    ])->assertRedirect();
    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$petronLogged->id}/logs", [
        'quantity_litres' => 150,
        'total_cost' => 9750,
        'receipt_number' => 'OR-PET-551',
        'receipt' => UploadedFile::fake()->image('petron.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    // 2. Logged Other Retail fill (50 L, PHP 3,400) -> Petron retail compliance = 150 / (150 + 50) = 75.0%
    $retailLogged = makeSubmittedFuelRequest($operator, $truck, $job, 50.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$retailLogged->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'other_retail',
        'authorized_station_name' => 'Shell Clark',
        'reason' => 'No Petron nearby',
    ])->assertRedirect();
    actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$retailLogged->id}/logs", [
        'quantity_litres' => 50,
        'total_cost' => 3400,
        'fuel_station' => 'Shell Clark',
        'receipt_number' => 'OR-SHL-99',
        'receipt' => UploadedFile::fake()->image('shell.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    // 3. Logged On-Site Bowser fill (200 L, unpriced)
    $bowserLogged = makeSubmittedFuelRequest($operator, $truck, $job, 200.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$bowserLogged->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'on_site_bowser',
        'authorized_station_code' => 'BWS-YARD',
    ])->assertRedirect();
    actingAsFieldApp($operator)->postJson("/api/v1/fuel-requests/{$bowserLogged->id}/logs", [
        'quantity_litres' => 200,
    ])->assertCreated();

    // 4. Active PO (verified, valid)
    $activePo = makeSubmittedFuelRequest($operator, $truck, $job, 80.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$activePo->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-C5-BGC',
        'po_validity_hours' => 48,
    ])->assertRedirect();

    // 5. Expired PO (verified, already past expiry)
    $expiredPo = makeSubmittedFuelRequest($operator, $truck, $job, 80.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$expiredPo->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-MOA',
        'po_validity_hours' => 4,
    ])->assertRedirect();
    $expiredPo->update(['po_expires_at' => now()->subHour()]);

    // 6. Standalone Cancelled PO
    $cancelledPo = makeSubmittedFuelRequest($operator, $truck, $job, 60.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$cancelledPo->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-BAT',
    ])->assertRedirect();
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$cancelledPo->id}/cancel", [
        'reason' => 'Cancelled trip',
    ])->assertRedirect();

    // 7. Reissued PO (creates 1 superseded + 1 active replacement)
    $reissuedOrig = makeSubmittedFuelRequest($operator, $truck, $job, 70.0);
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$reissuedOrig->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-PORT',
    ])->assertRedirect();
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$reissuedOrig->id}/reissue", [
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-CLARK',
        'reason' => 'Branch switch',
    ])->assertRedirect();

    // Workspace Query search + filters + counts
    $query = app(WorkspaceFuelRequestsQuery::class);
    $counts = $query->counts($manager);
    expect($counts['active_po'])->toBe(2) // activePo + reissued replacement
        ->and($counts['expired_po'])->toBe(1)
        ->and($counts['cancelled'])->toBe(2); // cancelledPo + reissuedOrig

    expect($query->paginate($manager, ['search' => 'ACCT-RPT-1'])->getCollection()->pluck('id')->all())->toBe([$petronLogged->id])
        ->and($query->paginate($manager, ['search' => 'OR-PET-551'])->getCollection()->pluck('id')->all())->toBe([$petronLogged->id])
        ->and($query->paginate($manager, ['search' => $activePo->refresh()->po_number])->getCollection()->pluck('id')->all())->toBe([$activePo->id])
        ->and($query->paginate($manager, ['fuel_source' => 'on_site_bowser'])->getCollection()->pluck('id')->all())->toBe([$bowserLogged->id])
        ->and($query->paginate($manager, ['status' => 'expired_po'])->getCollection()->pluck('id')->all())->toBe([$expiredPo->id]);

    // FuelWorkspaceViewModel includes new fields
    $vm = FuelWorkspaceViewModel::single($petronLogged->fresh(['requester', 'approver', 'verifier', 'supersededFrom', 'asset', 'job', 'logs.recorder']));
    expect($vm['po_number'])->toBe('FPO-2026-0001')
        ->and($vm['external_po_number'])->toBe('ACCT-RPT-1')
        ->and($vm['fuel_source']['value'])->toBe('petron_partner')
        ->and($vm['approved_by_name'])->toBe($manager->name)
        ->and($vm['verified_by_name'])->toBe($manager->name)
        ->and($vm['smart_default_fuel_source'])->toBe('petron_partner')
        ->and($vm['logs'][0]['receipt_state']['value'])->toBe(FuelReceiptState::ReceiptAttached->value);

    // Weekly Fuel Consumption Summary
    $weekly = app(GenerateWeeklyFuelConsumptionSummary::class)->execute($manager, now());
    expect($weekly['summary']['petron_compliance_percentage'])->toBe(75.0)
        ->and($weekly['summary']['active_po_count'])->toBe(2)
        ->and($weekly['summary']['expired_po_count'])->toBe(1)
        ->and($weekly['summary']['superseded_po_count'])->toBe(1)
        ->and($weekly['summary']['cancelled_po_count'])->toBe(1)
        ->and($weekly['po_hygiene'])->toBe([
            'active_po_count' => 2,
            'expired_po_count' => 1,
            'superseded_po_count' => 1,
            'cancelled_po_count' => 1,
        ]);

    $bySource = collect($weekly['by_fuel_source'])->keyBy('fuel_source');
    expect($bySource['petron_partner']['total_litres'])->toBe(150.0)
        ->and($bySource['on_site_bowser']['unpriced_litres'])->toBe(200.0)
        ->and($bySource['other_retail']['total_litres'])->toBe(50.0);

    $byStation = collect($weekly['by_station'])->keyBy('station');
    expect($byStation['Alibaton Balagtas Yard Tank']['unpriced_litres'])->toBe(200.0)
        ->and($byStation['Petron Balagtas - MacArthur Hwy']['total_litres'])->toBe(150.0);

    // Export Datasets + fuel_source filter + StoreReportExportRequest validation
    $fuelLogsDataset = app(FuelLogsExportDataset::class);
    expect($fuelLogsDataset->headers())->toContain('Request Ref', 'PO Number', 'External PO', 'Fuel Source', 'Authorized Station', 'Actual Station', 'Receipt No.', 'Receipt State', 'Is Anomaly');
    $petronOnlyLogs = iterator_to_array($fuelLogsDataset->rows($manager, ['fuel_source' => 'petron_partner']));
    expect($petronOnlyLogs)->toHaveCount(1)
        ->and($petronOnlyLogs[0][1])->toBe($petronLogged->reference)
        ->and($petronOnlyLogs[0][2])->toBe('FPO-2026-0001')
        ->and($petronOnlyLogs[0][3])->toBe('ACCT-RPT-1');

    $weeklyDataset = app(WeeklyFuelConsumptionExportDataset::class);
    expect($weeklyDataset->headers())->toContain('Request Ref', 'PO Number', 'External PO', 'Fuel Source', 'Authorized Station', 'Actual Station', 'Receipt No.', 'Receipt State', 'Is Anomaly');
    $bowserOnlyWeekly = iterator_to_array($weeklyDataset->rows($manager, ['fuel_source' => 'on_site_bowser']));
    expect($bowserOnlyWeekly)->toHaveCount(1)
        ->and($bowserOnlyWeekly[0][22])->toBe('On-site bowser')
        ->and($bowserOnlyWeekly[0][25])->toBe('Not required (authorized bowser)');

    // Export endpoint persists fuel_source filter
    $this->actingAs($manager, 'web')->post('/operations/reports/exports', [
        'export_type' => 'fuel_logs',
        'format' => 'csv',
        'fuel_source' => 'petron_partner',
    ])->assertRedirect()->assertSessionHasNoErrors();
    expect(ReportExport::query()->sole()->filters)->toBe(['fuel_source' => 'petron_partner']);

    // Asset weekly CSV includes PO and fuel source columns
    $assetReport = app(AssetWeeklyReportBuilder::class)->build($manager, $truck, CarbonImmutable::parse('2026-11-30', 'Asia/Manila'));
    $csv = app(AssetWeeklyReportCsvWriter::class)->write($assetReport);
    expect($csv)
        ->toContain('PO Number')
        ->toContain('FPO-2026-0001')
        ->toContain('ACCT-RPT-1')
        ->toContain('Not required (authorized bowser)');

    // Workspace fuel section exposes fuel_config via Inertia partial load
    $inertiaVersion = $this->actingAs($manager, 'web')
        ->get('/operations?section=fuel')
        ->assertOk()
        ->viewData('page')['version'] ?? '';
    $partial = $this->actingAs($manager, 'web')
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => (string) $inertiaVersion,
            'X-Inertia-Partial-Component' => 'workspace',
            'X-Inertia-Partial-Data' => 'fuel_config,fuelRequests_stats',
        ])
        ->get('/operations?section=fuel')
        ->assertOk();

    expect($partial->json('props.fuel_config.partner.key'))->toBe('petron')
        ->and($partial->json('props.fuel_config.stations.petron_partner'))->toHaveCount(8)
        ->and($partial->json('props.fuel_config.stations.on_site_bowser'))->toHaveCount(3)
        ->and($partial->json('props.fuelRequests_stats.active_po'))->toBe(2)
        ->and($partial->json('props.fuelRequests_stats.expired_po'))->toBe(1)
        ->and($partial->json('props.fuelRequests_stats.cancelled'))->toBe(2);
});

it('issues a Petron PO on split-role approved-to-verified transition', function (): void {
    $operator = fuelGovUser(RoleName::CraneOperator);
    $approverOnly = User::factory()->create(['is_active' => true]);
    $approverOnly->givePermissionTo(['fuel.view_all', 'fuel.forward', 'fuel.approve']);
    $verifier = fuelGovUser(RoleName::OperationsManager);

    $req = makeSubmittedFuelRequest($operator);
    $this->actingAs($approverOnly, 'web')->post("/operations/fuel-requests/{$req->id}/review", [
        'decision' => 'approved',
        'fuel_source' => 'petron_partner',
        'authorized_station_code' => 'PET-SLEX-MKT',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $req->refresh();
    expect($req->status)->toBe(FuelRequestStatus::Approved)
        ->and($req->fuel_source)->toBe(FuelSource::PetronPartner)
        ->and($req->authorized_station_code)->toBe('PET-SLEX-MKT')
        ->and($req->po_number)->toBeNull();

    $this->actingAs($verifier, 'web')->post("/operations/fuel-requests/{$req->id}/status", [
        'status' => 'verified',
        'po_validity_hours' => 36,
    ])->assertRedirect()->assertSessionHasNoErrors();

    $req->refresh();
    expect($req->status)->toBe(FuelRequestStatus::Verified)
        ->and($req->po_number)->toMatch('/^FPO-\d{4}-\d{4,}$/')
        ->and($req->po_issued_by)->toBe($verifier->id)
        ->and($req->po_expires_at)->not->toBeNull();
});
