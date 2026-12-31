<?php

declare(strict_types=1);

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\ViewModels\ReportingWorkspaceViewModel;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');
    // Wednesday 30 December 2026, 10:00 in Manila. Week: Mon 28 Dec to Sun 3 Jan.
    Carbon::setTestNow(ReportFixtures::at('2026-12-30 10:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
});

afterEach(fn () => Carbon::setTestNow());

function roundOneUnit(string $code, ?float $baseline, string $unit, string $meter = 'engine_hours'): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => $code, 'name' => "Unit {$code}", 'kind' => 'crane', 'status' => AssetStatus::ReadyForService,
        'meter_type' => $meter, 'baseline_burn_rate' => $baseline, 'burn_rate_unit' => $unit,
    ]);
}

function roundOneRequest(User $by, ?OperationalAsset $asset, FuelRequestStatus $status, float $litres = 100): FuelRequest
{
    return FuelRequest::query()->create([
        'reference' => 'FUEL-'.uniqid(), 'requester_id' => $by->id, 'operational_asset_id' => $asset?->id,
        'quantity_litres' => $litres, 'fuel_type' => 'diesel', 'purpose' => 'Site work', 'status' => $status,
    ]);
}

/** A logged refuel with the given measured rate. */
function roundOneRefuel(User $by, OperationalAsset $asset, float $litres, ?float $cost, float $rate, string $unit): FuelLog
{
    return FuelLog::query()->create([
        'fuel_request_id' => roundOneRequest($by, $asset, FuelRequestStatus::Logged, $litres)->id, 'recorded_by' => $by->id,
        'quantity_litres' => $litres, 'total_cost' => $cost, 'effective_burn_rate' => $rate, 'burn_rate_unit' => $unit,
        'recorded_at' => ReportFixtures::at('2026-12-29 09:00'),
    ]);
}

it('says the litres and pesos each refuel used beyond the expected rate, and adds them up per unit', function (): void {
    $crane = roundOneUnit('CRN-1', 14.0, 'L/hr');
    $over = roundOneRefuel($this->manager, $crane, 184.8, 11550.0, 23.1, 'L/hr');
    $under = roundOneRefuel($this->manager, $crane, 100.8, 6300.0, 12.6, 'L/hr');

    $data = $this->actingAs($this->manager)->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data');
    $screen = static fn (FuelLog $log): ?array => FuelWorkspaceViewModel::log($log->fresh()->load('request.asset'))['over_expected'];

    // 184.8 L x (1 - 14 / 23.1) = 72.8 L; 100.8 L x (1 - 14 / 12.6) = -11.2 L. Whole litres.
    expect($screen($over))->toEqual(['litres' => 73, 'cost' => 4562.5, 'percent' => 65])
        ->and($screen($under))->toEqual(['litres' => -11, 'cost' => -687.5, 'percent' => -10])
        ->and([$data['by_asset'][0]['over_litres'], $data['by_asset'][0]['over_cost']])->toEqual([62, 3875])
        ->and([$data['over_expected'][0]['over_litres'], $data['over_expected'][0]['over_cost']])->toEqual([62, 3875])
        ->and($data['over_expected'][0]['logs'])->toHaveCount(1)
        ->and([$data['over_expected'][0]['logs'][0]['over_litres'], $data['over_expected'][0]['logs'][0]['over_cost']])->toEqual([73, 4562.5]);

    $row = ReportFixtures::exportRows($this->manager, ReportExportType::WeeklyFuelConsumption, ['date_from' => '2026-12-28', 'date_to' => '2027-01-03'])[0];
    expect([$row['Litres Over Expected'], $row['Cost Over Expected (PHP)']])->toEqual([62, 3875]);
});

it('counts litres over expected for kilometres per litre, without a peso figure when a fill has no price', function (): void {
    $truck = roundOneUnit('TRK-1', 4.0, 'km/L', 'odometer_km');
    // 2.5 km/L against 4 km/L: 80 L x (1 - 2.5 / 4) = 30 L.
    $log = roundOneRefuel($this->manager, $truck, 80, null, 0.4, 'L/km');

    $data = $this->actingAs($this->manager)->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data');
    $row = ReportFixtures::exportRows($this->manager, ReportExportType::WeeklyFuelConsumption, ['date_from' => '2026-12-28', 'date_to' => '2027-01-03'])[0];

    expect(FuelWorkspaceViewModel::log($log->fresh()->load('request.asset'))['over_expected'])->toEqual(['litres' => 30, 'cost' => null, 'percent' => 60])
        ->and($data['by_asset'][0]['over_litres'])->toEqual(30)
        ->and($data['by_asset'][0]['over_cost'])->toBeNull()
        ->and($row['Litres Over Expected'])->toEqual(30)
        ->and($row['Cost Over Expected (PHP)'])->toBe('Not recorded');
});

it('never reports zero litres over expected for a unit it could not judge', function (): void {
    $unit = roundOneUnit('EQP-NONE', null, 'L/hr');
    $log = roundOneRefuel($this->manager, $unit, 50, 3000.0, 9.0, 'L/hr');

    $data = $this->actingAs($this->manager)->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data');
    $row = ReportFixtures::exportRows($this->manager, ReportExportType::WeeklyFuelConsumption, ['date_from' => '2026-12-28', 'date_to' => '2027-01-03'])[0];

    expect(FuelWorkspaceViewModel::log($log->fresh()->load('request.asset'))['over_expected'])->toBeNull()
        ->and($data['by_asset'][0]['over_litres'])->toBeNull()
        ->and($data['by_asset'][0]['over_cost'])->toBeNull()
        ->and($row['Litres Over Expected'])->toBeNull()
        ->and($row['Cost Over Expected (PHP)'])->toBeNull();
});

it('calls a verified request Released everywhere on the web and leaves the field app unchanged', function (): void {
    $operator = ReportFixtures::user(RoleName::CraneOperator, 'Oscar Operator');
    $approved = roundOneRequest($operator, null, FuelRequestStatus::Approved);
    $this->actingAs($this->manager);

    $this->post("/operations/fuel-requests/{$approved->id}/status", ['status' => 'verified'])
        ->assertRedirect()->assertSessionHas('flash.message', "Fuel request {$approved->reference} is now Released.");

    $view = FuelWorkspaceViewModel::single($approved->fresh(['requester', 'job', 'shift', 'asset']));
    expect($view['status'])->toBe(['value' => 'verified', 'label' => 'Released']);

    $phone = actingAsFieldApp($operator)->getJson("/api/v1/fuel-requests/{$approved->id}")->assertOk();
    expect($phone->json('data.status'))->toBe('verified');
    actingAsFieldApp($operator)->postJson("/api/v1/fuel-requests/{$approved->id}/withdraw")
        ->assertUnprocessable()->assertJsonPath('errors.status.0', 'This request is already Verified and can no longer be withdrawn.');
});

it('counts every state so the filters add up, and lists the rejected ones', function (): void {
    foreach (FuelRequestStatus::cases() as $status) {
        roundOneRequest($this->manager, null, $status);
    }
    roundOneRequest($this->manager, null, FuelRequestStatus::Rejected);

    $query = app(WorkspaceFuelRequestsQuery::class);
    $counts = $query->counts($this->manager);

    expect($counts['rejected'])->toBe(2)
        ->and($counts['withdrawn'])->toBe(1)
        ->and($counts['pending'] + $counts['approved'] + $counts['verified'] + $counts['logged']
            + $counts['rejected'] + $counts['withdrawn'] + $counts['cancelled'])->toBe($counts['total'])
        ->and($query->paginate($this->manager, ['status' => 'rejected'])->total())->toBe(2)
        ->and($query->paginate($this->manager, ['status' => 'withdrawn'])->total())->toBe(1);
});

it('names the days each generated file covers', function (ReportExportType $type, array $filters, string $expected): void {
    $export = ReportExport::query()->create([
        'user_id' => $this->manager->id, 'export_type' => $type, 'format' => 'csv',
        'status' => ReportExportStatus::Queued, 'filters' => $filters,
    ]);
    // Read a week later: a file asked for without days still names the week it was asked in.
    Carbon::setTestNow(ReportFixtures::at('2027-01-08 10:00'));

    $rows = ReportingWorkspaceViewModel::reportExports(collect([$export->fresh()]), $this->manager);

    expect($rows[0]['period_label'])->toBe($expected);
})->with([
    'both days' => [ReportExportType::FuelLogs, ['date_from' => '2026-12-21', 'date_to' => '2026-12-27'], 'Dec 21 – Dec 27, 2026'],
    'no days, a weekly file' => [ReportExportType::WeeklyFuelConsumption, [], 'Dec 28, 2026 – Jan 3, 2027'],
    'no days, a list' => [ReportExportType::FuelLogs, [], 'All dates'],
    'only a first day' => [ReportExportType::FuelLogs, ['date_from' => '2026-12-21'], 'From Dec 21, 2026'],
    'only a last day' => [ReportExportType::FuelLogs, ['date_to' => '2026-12-27'], 'Up to Dec 27, 2026'],
]);
