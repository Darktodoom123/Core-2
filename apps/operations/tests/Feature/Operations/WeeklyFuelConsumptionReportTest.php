<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Actions\GenerateWeeklyFuelConsumptionSummary;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\WeeklyFuelConsumptionExportDataset;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('private');
});

function createWeeklyReportUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

it('generates weekly fuel consumption summary with aggregated metrics, breakdowns, and anomalies', function () {
    $manager = createWeeklyReportUser(RoleName::OperationsManager);
    $driver = createWeeklyReportUser(RoleName::CraneOperator);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-WEEKLY-01',
        'name' => 'Weekly Haul Truck',
        'kind' => 'truck',
        'subtype' => 'flatbed',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer',
        'meter_value' => 10000,
        'baseline_burn_rate' => 0.35,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-WEEKLY-01',
        'client' => 'Metro Logistics',
        'title' => 'Weekly Route Delivery',
        'site' => 'Depot 1',
        'status' => DispatchStatus::Dispatched,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now(),
        'scheduled_end' => now()->addHours(6),
        'created_by' => $manager->id,
    ]);

    $now = Carbon::parse('2026-08-27 10:00:00');
    Carbon::setTestNow($now);

    // Fuel Log 1: Normal log (100L requested, 105L consumed, delta = 300 km -> 0.35 L/km burn rate)
    $request1 = FuelRequest::query()->create([
        'reference' => 'FUEL-W1',
        'requester_id' => $driver->id,
        'operational_asset_id' => $truck->id,
        'dispatch_job_id' => $job->id,
        'quantity_litres' => 100.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Route A',
        'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $request1->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 105.00,
        'odometer_km' => 10300,
        'price_per_litre' => 1.50,
        'total_cost' => 157.50,
        'fuel_station' => 'Caltex 1',
        'variance_litres' => 5.00,
        'variance_percentage' => 5.00,
        'effective_burn_rate' => 0.35,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
        'is_anomaly' => false,
        'recorded_at' => $now,
    ]);

    // Fuel Log 2: Anomaly log (100L requested, 130L consumed -> +30.0% variance)
    $request2 = FuelRequest::query()->create([
        'reference' => 'FUEL-W2',
        'requester_id' => $driver->id,
        'operational_asset_id' => $truck->id,
        'dispatch_job_id' => $job->id,
        'quantity_litres' => 100.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Route B',
        'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $request2->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 130.00,
        'odometer_km' => 10550,
        'price_per_litre' => 1.50,
        'total_cost' => 195.00,
        'fuel_station' => 'Shell Expressway',
        'variance_litres' => 30.00,
        'variance_percentage' => 30.00,
        'effective_burn_rate' => 0.52,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
        'is_anomaly' => true,
        'anomaly_reason' => 'Quantity variance (+30.0%) exceeds 15% threshold',
        'recorded_at' => $now->copy()->addDay(),
    ]);

    $action = app(GenerateWeeklyFuelConsumptionSummary::class);
    $report = $action->execute($manager, $now);

    expect($report['summary']['total_litres_requested'])->toBe(200.00)
        ->and($report['summary']['total_litres_consumed'])->toBe(235.00)
        ->and($report['summary']['net_variance_litres'])->toBe(35.00)
        ->and($report['summary']['net_variance_percentage'])->toBe(17.50)
        ->and($report['summary']['total_spend'])->toBe(352.50)
        ->and($report['summary']['logs_count'])->toBe(2)
        ->and($report['summary']['anomalies_count'])->toBe(1);

    expect($report['anomalies'])->toHaveCount(1)
        ->and($report['anomalies'][0]['reference'])->toBe('FUEL-W2')
        ->and($report['anomalies'][0]['anomaly_reason'])->toContain('Quantity variance (+30.0%)');

    expect($report['by_asset'])->toHaveCount(1)
        ->and($report['by_asset'][0]['asset_code'])->toBe('TRK-WEEKLY-01')
        ->and($report['by_asset'][0]['total_litres'])->toBe(235.00)
        ->and($report['by_asset'][0]['anomaly_count'])->toBe(1);

    expect($report['by_job'])->toHaveCount(1)
        ->and($report['by_job'][0]['reference'])->toBe('DSP-WEEKLY-01')
        ->and($report['by_job'][0]['total_litres'])->toBe(235.00);

    Carbon::setTestNow();
});

it('streams formatted rows and headers in WeeklyFuelConsumptionExportDataset', function () {
    $manager = createWeeklyReportUser(RoleName::OperationsManager);
    $driver = createWeeklyReportUser(RoleName::CraneOperator);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-EXP-01',
        'name' => 'Export Truck',
        'kind' => 'truck',
        'status' => AssetStatus::ReadyForService,
        'baseline_burn_rate' => 0.35,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
    ]);

    $request = FuelRequest::query()->create([
        'reference' => 'FUEL-EXP-01',
        'requester_id' => $driver->id,
        'operational_asset_id' => $truck->id,
        'quantity_litres' => 150.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Export Test',
        'status' => FuelRequestStatus::Logged,
    ]);

    FuelLog::query()->create([
        'fuel_request_id' => $request->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 150.00,
        'odometer_km' => 12000,
        'price_per_litre' => 1.60,
        'total_cost' => 240.00,
        'fuel_station' => 'Petron Coastal',
        'variance_litres' => 0.00,
        'variance_percentage' => 0.00,
        'effective_burn_rate' => 0.35,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
        'is_anomaly' => false,
        'recorded_at' => now(),
    ]);

    /** @var WeeklyFuelConsumptionExportDataset $dataset */
    $dataset = app(WeeklyFuelConsumptionExportDataset::class);

    expect($dataset->type())->toBe(ReportExportType::WeeklyFuelConsumption)
        ->and($dataset->authorize($manager))->toBeTrue()
        ->and($dataset->headers())->toContain('Log ID', 'Week Range', 'Asset Code', 'Variance (L)', 'Is Anomaly');

    $rows = iterator_to_array($dataset->rows($manager, []));
    expect($rows)->toHaveCount(1)
        ->and($rows[0][2])->toBe('TRK-EXP-01')
        ->and($rows[0][14])->toBe('NO');
});

it('enforces RBAC authorization for weekly fuel consumption export requests', function () {
    $manager = createWeeklyReportUser(RoleName::OperationsManager);
    $driver = createWeeklyReportUser(RoleName::CraneOperator);

    // Manager with fuel.view_all can request export
    $this->actingAs($manager)->post('/operations/reports/exports', [
        'export_type' => 'weekly_fuel_consumption',
        'format' => 'csv',
    ])->assertRedirect();

    // Driver without fuel.view_all or fuel.report is rejected
    $this->actingAs($driver)->post('/operations/reports/exports', [
        'export_type' => 'weekly_fuel_consumption',
        'format' => 'csv',
    ])->assertForbidden();
});

it('does not dilute average_price_per_litre with unpriced bowser logs and reports priced vs unpriced litres', function () {
    $manager = createWeeklyReportUser(RoleName::OperationsManager);
    $driver = createWeeklyReportUser(RoleName::CraneOperator);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-PRICE-01',
        'name' => 'Pricing Check Truck',
        'kind' => 'truck',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer_km',
        'meter_value' => 20000,
        'baseline_burn_rate' => 4.00,
        'burn_rate_unit' => FuelBurnRateUnit::KmPerLitre->value,
    ]);

    $now = Carbon::parse('2026-12-01 10:00:00');
    Carbon::setTestNow($now);

    // Log 1: Commercial station fill — 100 L at PHP 65.00/L = PHP 6,500.00
    $pricedRequest = FuelRequest::query()->create([
        'reference' => 'FUEL-PRC-1',
        'requester_id' => $driver->id,
        'operational_asset_id' => $truck->id,
        'quantity_litres' => 100.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Station fill',
        'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $pricedRequest->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 100.00,
        'price_per_litre' => 65.00,
        'total_cost' => 6500.00,
        'effective_burn_rate' => 0.2500,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
        'recorded_at' => $now,
    ]);

    // Log 2: On-site bowser fill — 300 L with null cost (unpriced)
    $unpricedRequest = FuelRequest::query()->create([
        'reference' => 'FUEL-PRC-2',
        'requester_id' => $driver->id,
        'operational_asset_id' => $truck->id,
        'quantity_litres' => 300.00,
        'fuel_type' => 'diesel',
        'purpose' => 'On-site bowser top-up',
        'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $unpricedRequest->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 300.00,
        'price_per_litre' => null,
        'total_cost' => null,
        'no_receipt_reason' => 'on_site_bowser',
        'recorded_at' => $now->copy()->addHours(2),
    ]);

    $report = app(GenerateWeeklyFuelConsumptionSummary::class)->execute($manager, $now);

    // Total consumed = 400 L (100 priced + 300 unpriced), spend = 6500 -> avg price = 65.00 (NOT 16.25!)
    expect($report['summary']['total_litres_consumed'])->toBe(400.00)
        ->and($report['summary']['priced_litres'])->toBe(100.00)
        ->and($report['summary']['unpriced_litres'])->toBe(300.00)
        ->and($report['summary']['total_spend'])->toBe(6500.00)
        ->and($report['summary']['average_price_per_litre'])->toBe(65.00)
        ->and($report['by_asset'][0]['burn_rate_unit'])->toBe('km/L')
        ->and($report['by_asset'][0]['average_burn_rate'])->toBe(4.00);

    // When only unpriced logs exist, average_price_per_litre is null.
    $pricedRequest->delete();
    $unpricedOnlyReport = app(GenerateWeeklyFuelConsumptionSummary::class)->execute($manager, $now);
    expect($unpricedOnlyReport['summary']['priced_litres'])->toBe(0.00)
        ->and($unpricedOnlyReport['summary']['unpriced_litres'])->toBe(300.00)
        ->and($unpricedOnlyReport['summary']['average_price_per_litre'])->toBeNull();

    Carbon::setTestNow();
});

it('filters weekly fuel consumption summary by fuel_source, validates invalid query, and excludes non-PO reissues from superseded_po_count', function (): void {
    $manager = createWeeklyReportUser(RoleName::OperationsManager);
    $driver = createWeeklyReportUser(RoleName::CraneOperator);

    $now = Carbon::parse('2026-12-03 10:00:00');
    Carbon::setTestNow($now);

    // 1. Logged Petron PO request
    $petronReq = FuelRequest::query()->create([
        'reference' => 'FUEL-WS-PET',
        'requester_id' => $driver->id,
        'quantity_litres' => 100.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Petron haul',
        'status' => FuelRequestStatus::Logged,
        'fuel_source' => FuelSource::PetronPartner,
        'po_number' => 'FPO-2026-5001',
        'authorized_station_name' => 'Petron Balagtas',
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $petronReq->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 100.00,
        'total_cost' => 6500.00,
        'fuel_station' => 'Petron Balagtas',
        'recorded_at' => $now,
    ]);

    // 2. Logged On-Site Bowser request
    $bowserReq = FuelRequest::query()->create([
        'reference' => 'FUEL-WS-BWS',
        'requester_id' => $driver->id,
        'quantity_litres' => 200.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Yard bowser',
        'status' => FuelRequestStatus::Logged,
        'fuel_source' => FuelSource::OnSiteBowser,
        'authorized_station_name' => 'Alibaton Balagtas Yard Tank',
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $bowserReq->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 200.00,
        'no_receipt_reason' => 'on_site_bowser',
        'recorded_at' => $now,
    ]);

    // 3. Reissued non-PO bowser request (po_number IS NULL) -> MUST NOT increment superseded_po_count
    $bowserOrig = FuelRequest::query()->create([
        'reference' => 'FUEL-WS-BWS-ORIG',
        'requester_id' => $driver->id,
        'quantity_litres' => 80.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Superseded bowser',
        'status' => FuelRequestStatus::Cancelled,
        'fuel_source' => FuelSource::OnSiteBowser,
        'po_number' => null,
        'cancelled_at' => $now,
        'cancelled_by' => $manager->id,
    ]);
    FuelRequest::query()->create([
        'reference' => 'FUEL-WS-BWS-REPL',
        'requester_id' => $driver->id,
        'quantity_litres' => 80.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Replacement bowser',
        'status' => FuelRequestStatus::Verified,
        'fuel_source' => FuelSource::OnSiteBowser,
        'superseded_from_request_id' => $bowserOrig->id,
    ]);

    // 4. Reissued Petron PO request (po_number IS NOT NULL) -> MUST increment superseded_po_count
    $petronOrig = FuelRequest::query()->create([
        'reference' => 'FUEL-WS-PET-ORIG',
        'requester_id' => $driver->id,
        'quantity_litres' => 60.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Superseded PO',
        'status' => FuelRequestStatus::Cancelled,
        'fuel_source' => FuelSource::PetronPartner,
        'po_number' => 'FPO-2026-5002',
        'cancelled_at' => $now,
        'cancelled_by' => $manager->id,
    ]);
    FuelRequest::query()->create([
        'reference' => 'FUEL-WS-PET-REPL',
        'requester_id' => $driver->id,
        'quantity_litres' => 60.00,
        'fuel_type' => 'diesel',
        'purpose' => 'Replacement PO',
        'status' => FuelRequestStatus::Verified,
        'fuel_source' => FuelSource::PetronPartner,
        'po_number' => 'FPO-2026-5003',
        'po_expires_at' => $now->copy()->addHours(24),
        'superseded_from_request_id' => $petronOrig->id,
    ]);

    // Unfiltered endpoint check: superseded_po_count is 1 (non-PO bowser reissue excluded)
    $allResp = $this->actingAs($manager)->getJson('/operations/reports/weekly-fuel-summary')
        ->assertOk();
    expect($allResp->json('data.summary.total_litres_consumed'))->toEqual(300)
        ->and($allResp->json('data.summary.superseded_po_count'))->toBe(1)
        ->and($allResp->json('data.summary.active_po_count'))->toBe(1);

    // Filtered by fuel_source=on_site_bowser -> only 200L bowser log and 0 PO hygiene counts
    $bowserResp = $this->actingAs($manager)->getJson('/operations/reports/weekly-fuel-summary?fuel_source=on_site_bowser')
        ->assertOk();
    expect($bowserResp->json('data.summary.total_litres_consumed'))->toEqual(200)
        ->and($bowserResp->json('data.summary.logs_count'))->toBe(1)
        ->and($bowserResp->json('data.summary.superseded_po_count'))->toBe(0)
        ->and($bowserResp->json('data.summary.active_po_count'))->toBe(0);

    // Filtered by fuel_source=petron_partner -> 100L Petron log and 1 active + 1 superseded PO
    $petronResp = $this->actingAs($manager)->getJson('/operations/reports/weekly-fuel-summary?fuel_source=petron_partner')
        ->assertOk();
    expect($petronResp->json('data.summary.total_litres_consumed'))->toEqual(100)
        ->and($petronResp->json('data.summary.logs_count'))->toBe(1)
        ->and($petronResp->json('data.summary.superseded_po_count'))->toBe(1)
        ->and($petronResp->json('data.summary.active_po_count'))->toBe(1);

    // Invalid fuel_source returns 422
    $this->actingAs($manager)->getJson('/operations/reports/weekly-fuel-summary?fuel_source=bogus_source')
        ->assertUnprocessable()
        ->assertJsonValidationErrors('fuel_source');

    Carbon::setTestNow();
});
