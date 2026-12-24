<?php

use App\Modules\Fuel\Actions\TransitionFuelRequest;
use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('private');
});

function createFuelUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function progressFuelRequestToVerified(User $requester, User $dispatcher, User $manager, array $requestData): FuelRequest
{
    submitFieldFuelRequest($requester, $requestData);
    $fuel = FuelRequest::query()->latest('id')->firstOrFail();

    test()->actingAs($dispatcher, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'forwarded'])->assertRedirect('/');
    test()->actingAs($manager, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", [
        'status' => 'approved',
        'fuel_source' => 'on_site_bowser',
        'authorized_station_code' => 'BWS-YARD',
    ])->assertRedirect('/');
    test()->actingAs($manager, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'verified'])->assertRedirect('/');

    return $fuel->fresh();
}

it('calculates quantity variance and does not flag anomaly when within 15 percent threshold', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Standard haul',
    ]);

    // Actual 110L (+10.0% variance, below 15% threshold)
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 110,
        'price_per_litre' => 1.50,
        'total_cost' => 165.00,
        'fuel_station' => 'Petron North',
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect((float) $log->quantity_litres)->toBe(110.00)
        ->and((float) $log->variance_litres)->toBe(10.00)
        ->and((float) $log->variance_percentage)->toBe(10.00)
        ->and($log->is_anomaly)->toBeFalse()
        ->and($log->anomaly_reason)->toBeNull();
});

it('flags an anomaly when actual quantity exceeds requested quantity by 15 percent or more', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Heavy haul',
    ]);

    // Actual 120L (+20.0% variance, >= 15% threshold)
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 120,
        'price_per_litre' => 1.50,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect((float) $log->variance_litres)->toBe(20.00)
        ->and((float) $log->variance_percentage)->toBe(20.00)
        ->and($log->is_anomaly)->toBeTrue()
        ->and($log->anomaly_reason)->toContain('Quantity variance (+20.0%) exceeds 15% threshold');
});

it('calculates effective burn rate in L/km for trucks and updates asset meter value', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-BURN-01',
        'name' => 'Prime Mover 1',
        'kind' => 'truck',
        'subtype' => 'tractor_head',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer',
        'meter_value' => 50000,
        'baseline_burn_rate' => 0.40,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
    ]);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Regional transit',
        'operational_asset_id' => $truck->id,
    ]);

    // Actual 100L, odometer progresses from 50,000 to 50,250 (delta = 250 km)
    // Effective burn rate = 100 / 250 = 0.40 L/km
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 100,
        'odometer_km' => 50250,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect((float) $log->effective_burn_rate)->toBe(0.40)
        ->and($log->burn_rate_unit)->toBe(FuelBurnRateUnit::LitresPerKm->value)
        ->and($log->is_anomaly)->toBeFalse();

    // Verify asset meter was synchronized
    $truck->refresh();
    expect((float) $truck->meter_value)->toBe(50250.00);
});

it('calculates effective burn rate in L/hr for cranes and stationary equipment', function () {
    $operator = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-BURN-01',
        'name' => 'Rough Terrain Crane 50T',
        'kind' => 'crane',
        'subtype' => 'rough_terrain',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'hour_meter',
        'meter_value' => 1200.0,
        'baseline_burn_rate' => 15.00,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerHour->value,
    ]);

    $fuel = progressFuelRequestToVerified($operator, $dispatcher, $manager, [
        'quantity_litres' => 150,
        'fuel_type' => 'diesel',
        'purpose' => 'Port lifting operations',
        'operational_asset_id' => $crane->id,
    ]);

    // Actual 150L, hours progress from 1,200.0 to 1,210.0 (delta = 10 hrs)
    // Effective burn rate = 150 / 10 = 15.00 L/hr
    actingAsFieldApp($operator)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 150,
        'hour_meter' => 1210.0,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect((float) $log->effective_burn_rate)->toBe(15.00)
        ->and($log->burn_rate_unit)->toBe(FuelBurnRateUnit::LitresPerHour->value)
        ->and($log->is_anomaly)->toBeFalse();

    $crane->refresh();
    expect((float) $crane->meter_value)->toBe(1210.00);
});

it('flags an anomaly when effective burn rate exceeds asset baseline by 15 percent or more', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-BURN-ANOM',
        'name' => 'Highway Truck',
        'kind' => 'truck',
        'subtype' => 'flatbed',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer',
        'meter_value' => 10000,
        'baseline_burn_rate' => 0.30, // 0.30 L/km baseline
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
    ]);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Heavy transport',
        'operational_asset_id' => $truck->id,
    ]);

    // Actual 100L, delta = 200 km (10,000 -> 10,200).
    // Effective burn rate = 100 / 200 = 0.50 L/km.
    // Excess = (0.50 - 0.30) / 0.30 = +66.7% (well over +15.0% threshold)
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 100,
        'odometer_km' => 10200,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect($log->is_anomaly)->toBeTrue()
        ->and($log->anomaly_reason)->toContain('Effective burn rate (0.50 L/km) exceeds baseline (0.30 L/km)');
});

it('flags a soft anomaly without rejecting when odometer is lower than asset current meter value and keeps meter monotonic', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-ROLLBACK',
        'name' => 'Protected Meter Truck',
        'kind' => 'truck',
        'subtype' => 'flatbed',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer',
        'meter_value' => 75000,
    ]);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 80,
        'fuel_type' => 'diesel',
        'purpose' => 'Meter test',
        'operational_asset_id' => $truck->id,
    ]);

    // Submitting 74,000 km (less than 75,000 km current meter) succeeds as a soft anomaly while keeping asset meter monotonic.
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 80,
        'odometer_km' => 74000,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect($log->is_anomaly)->toBeTrue()
        ->and($log->anomaly_reason)->toContain('Meter reading (74000 km) is below current asset meter (75000.00 km)')
        ->and((float) $truck->fresh()->meter_value)->toBe(75000.00);
});

it('flags a soft anomaly without rejecting when hour meter is lower than asset current meter value and keeps meter monotonic', function () {
    $operator = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-ROLLBACK',
        'name' => 'Protected Meter Crane',
        'kind' => 'crane',
        'subtype' => 'crawler',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'hour_meter',
        'meter_value' => 3500.5,
    ]);

    $fuel = progressFuelRequestToVerified($operator, $dispatcher, $manager, [
        'quantity_litres' => 120,
        'fuel_type' => 'diesel',
        'purpose' => 'Meter test crane',
        'operational_asset_id' => $crane->id,
    ]);

    // Submitting 3,400.0 hrs (less than 3,500.5 hrs current meter) succeeds as a soft anomaly while keeping asset meter monotonic.
    actingAsFieldApp($operator)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 120,
        'hour_meter' => 3400.0,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect($log->is_anomaly)->toBeTrue()
        ->and($log->anomaly_reason)->toContain('Meter reading (3400.00 hrs) is below current asset meter (3500.50 hrs)')
        ->and((float) $crane->fresh()->meter_value)->toBe(3500.50);
});

it('allows non-metered asset to log fuel cleanly without error', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $riggingGear = OperationalAsset::query()->create([
        'code' => 'RIG-001',
        'name' => 'Non-powered Spreader Bar',
        'kind' => 'rigging',
        'subtype' => 'spreader',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => null,
        'meter_value' => null,
    ]);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 50,
        'fuel_type' => 'diesel',
        'purpose' => 'Support gear cleaning',
        'operational_asset_id' => $riggingGear->id,
    ]);

    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 50,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect($log->is_anomaly)->toBeFalse()
        ->and($log->effective_burn_rate)->toBeNull();
});

it('handles extreme positive variance percentages without numeric overflow and enforces 1:1 fuel_logs uniqueness', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $fuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 1,
        'fuel_type' => 'diesel',
        'purpose' => 'Extreme variance overflow test',
    ]);

    // 1 L requested -> 101 L logged => +10000.00% variance (previously overflowed decimal(6,2))
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 101,
    ])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect((float) $log->variance_litres)->toBe(100.00)
        ->and((float) $log->variance_percentage)->toBe(10000.00)
        ->and($log->is_anomaly)->toBeTrue();

    // Strict 1:1 UNIQUE(fuel_request_id) constraint prevents duplicate FuelLog rows at the DB layer.
    expect(fn () => FuelLog::query()->create([
        'fuel_request_id' => $fuel->id,
        'recorded_by' => $driver->id,
        'quantity_litres' => 50,
        'recorded_at' => now(),
    ]))->toThrow(QueryException::class);
});

it('normalizes km/L baselines accurately, flags worse truck efficiency, ignores better efficiency, and exposes display_burn_rate', function () {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-KML-01',
        'name' => 'Philippine Highway Prime Mover',
        'kind' => 'truck',
        'subtype' => 'prime_mover',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer_km',
        'meter_value' => 10000,
        'baseline_burn_rate' => 4.00, // 4.00 km/L = 0.2500 L/km
        'burn_rate_unit' => FuelBurnRateUnit::KmPerLitre->value,
    ]);

    // Case 1: Worse efficiency: 100 L over 300 km = 3.00 km/L (0.3333 L/km, +33.3% more fuel burned -> ANOMALY!)
    $worseFuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Heavy climb haul',
        'operational_asset_id' => $truck->id,
    ]);

    $worseResponse = actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$worseFuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 100,
        'odometer_km' => 10300,
    ])->assertCreated();

    $worseResponse
        ->assertJsonPath('data.logs.0.burn_rate_unit', 'L/km')
        ->assertJsonPath('data.logs.0.display_burn_rate', '3.00')
        ->assertJsonPath('data.logs.0.display_burn_rate_unit', 'km/L')
        ->assertJsonPath('data.logs.0.is_anomaly', true);

    $worseLog = FuelLog::query()->where('fuel_request_id', $worseFuel->id)->sole();
    expect((float) $worseLog->effective_burn_rate)->toBe(0.3333)
        ->and($worseLog->burn_rate_unit)->toBe('L/km')
        ->and($worseLog->displayBurnRate())->toBe('3.00')
        ->and($worseLog->displayBurnRateUnit())->toBe('km/L')
        ->and($worseLog->is_anomaly)->toBeTrue()
        ->and($worseLog->anomaly_reason)->toContain('3.00 km/L')
        ->and($worseLog->anomaly_reason)->toContain('4.00 km/L');

    // ViewModel also exposes display_burn_rate and display_burn_rate_unit
    $viewModel = FuelWorkspaceViewModel::single($worseFuel->fresh(['requester', 'asset', 'logs.recorder']));
    expect($viewModel['logs'][0]['display_burn_rate'])->toBe('3.00')
        ->and($viewModel['logs'][0]['display_burn_rate_unit'])->toBe('km/L');

    // Case 2: Better efficiency: 100 L over 500 km (10300 -> 10800) = 5.00 km/L (0.2000 L/km, -20.0% fuel burned -> NORMAL!)
    $betterFuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Light return run',
        'operational_asset_id' => $truck->id,
    ]);

    $betterResponse = actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$betterFuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 100,
        'odometer_km' => 10800,
    ])->assertCreated();

    $betterResponse
        ->assertJsonPath('data.logs.0.burn_rate_unit', 'L/km')
        ->assertJsonPath('data.logs.0.display_burn_rate', '5.00')
        ->assertJsonPath('data.logs.0.display_burn_rate_unit', 'km/L')
        ->assertJsonPath('data.logs.0.is_anomaly', false);

    $betterLog = FuelLog::query()->where('fuel_request_id', $betterFuel->id)->sole();
    expect((float) $betterLog->effective_burn_rate)->toBe(0.2000)
        ->and($betterLog->is_anomaly)->toBeFalse()
        ->and($betterLog->anomaly_reason)->toBeNull();

    // Case 3: Crane L/hr baseline still flags excess burn rate and displays in L/hr
    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-LHR-01',
        'name' => 'Mobile Crane 50T',
        'kind' => 'crane',
        'subtype' => 'mobile',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'hour_meter',
        'meter_value' => 1000.0,
        'baseline_burn_rate' => 15.00,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerHour->value,
    ]);

    $craneFuel = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 200,
        'fuel_type' => 'diesel',
        'purpose' => 'Heavy crane lift',
        'operational_asset_id' => $crane->id,
    ]);

    // 200 L over 10 hrs = 20.00 L/hr vs 15.00 L/hr baseline (+33.3% -> ANOMALY!)
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$craneFuel->id}/logs", [
        'no_receipt_reason' => 'on_site_bowser',
        'quantity_litres' => 200,
        'hour_meter' => 1010.0,
    ])->assertCreated()
        ->assertJsonPath('data.logs.0.display_burn_rate', '20.00')
        ->assertJsonPath('data.logs.0.display_burn_rate_unit', 'L/hr')
        ->assertJsonPath('data.logs.0.is_anomaly', true);
});

it('evaluates burn rate, detects rollback, and updates asset meter atomically in a single transaction on receipt upload', function (): void {
    $driver = createFuelUser(RoleName::CraneOperator);
    $dispatcher = createFuelUser(RoleName::OperationsManager);
    $manager = createFuelUser(RoleName::OperationsManager);

    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-RCPT-MTR-01',
        'name' => 'Receipt Meter Truck',
        'kind' => 'truck',
        'subtype' => 'prime_mover',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer_km',
        'meter_value' => 60000,
        'baseline_burn_rate' => 0.40,
        'burn_rate_unit' => FuelBurnRateUnit::LitresPerKm->value,
    ]);

    // 1. Receipt upload updates meter and burn rate atomically in one transaction
    $first = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Receipt meter advance',
        'operational_asset_id' => $truck->id,
    ]);

    actingAsFieldApp($driver)->post("/api/v1/fuel-requests/{$first->id}/logs", [
        'quantity_litres' => 100,
        'odometer_km' => 60250,
        'receipt' => UploadedFile::fake()->image('meter-advance.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    $firstLog = FuelLog::query()->where('fuel_request_id', $first->id)->sole();
    expect((float) $firstLog->effective_burn_rate)->toBe(0.40)
        ->and($firstLog->is_anomaly)->toBeFalse()
        ->and($firstLog->receipt_path)->not->toBeNull()
        ->and((float) $truck->fresh()->meter_value)->toBe(60250.00);
    Storage::disk('private')->assertExists($firstLog->receipt_path);

    // 2. Subsequent receipt upload with lower odometer flags rollback soft anomaly and preserves monotonic meter
    $second = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Receipt meter rollback check',
        'operational_asset_id' => $truck->id,
    ]);

    actingAsFieldApp($driver)->post("/api/v1/fuel-requests/{$second->id}/logs", [
        'quantity_litres' => 100,
        'odometer_km' => 60100,
        'receipt' => UploadedFile::fake()->image('meter-rollback.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    $secondLog = FuelLog::query()->where('fuel_request_id', $second->id)->sole();
    expect($secondLog->is_anomaly)->toBeTrue()
        ->and($secondLog->anomaly_reason)->toContain('Meter reading (60100 km) is below current asset meter (60250.00 km)')
        ->and((float) $truck->fresh()->meter_value)->toBe(60250.00);

    // 3. Receipt upload whose DB transaction fails rolls back asset meter and cleans up staged receipt file
    $third = progressFuelRequestToVerified($driver, $dispatcher, $manager, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Receipt meter rollback on DB failure',
        'operational_asset_id' => $truck->id,
    ]);

    $existingPaths = Storage::disk('private')->allFiles();
    $existingAttachmentCount = Attachment::query()->count();

    DB::listen(function (QueryExecuted $query): void {
        if (str_contains(strtolower($query->sql), 'insert into "audit_events"')) {
            throw new RuntimeException('Simulated DB failure after meter update');
        }
    });

    expect(fn () => app(TransitionFuelRequest::class)->handle($driver, $third, FuelRequestStatus::Logged, null, [
        'quantity_litres' => 100,
        'odometer_km' => 60500,
        'receipt' => UploadedFile::fake()->image('meter-fail.jpg'),
    ]))->toThrow(RuntimeException::class, 'Simulated DB failure after meter update');

    expect($third->refresh()->status)->toBe(FuelRequestStatus::Verified)
        ->and((float) $truck->fresh()->meter_value)->toBe(60250.00)
        ->and(FuelLog::query()->where('fuel_request_id', $third->id)->count())->toBe(0)
        ->and(Attachment::query()->count())->toBe($existingAttachmentCount)
        ->and(Storage::disk('private')->allFiles())->toBe($existingPaths);
});
