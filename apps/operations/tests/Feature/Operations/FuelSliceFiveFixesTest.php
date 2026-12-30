<?php

declare(strict_types=1);

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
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

/** @param array<string, mixed> $attributes */
function sliceFiveTruck(string $code, array $attributes = []): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => $code, 'name' => "Unit {$code}", 'kind' => 'truck', 'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer_km', 'baseline_burn_rate' => 4.0, 'burn_rate_unit' => 'km/L', ...$attributes,
    ]);
}

/**
 * A logged refuel; every time is Manila time.
 *
 * @param  array<string, mixed>  $log
 */
function sliceFiveRefuel(User $by, ?OperationalAsset $asset, string $logged, array $log = [], ?string $verified = '2026-12-26 08:00'): FuelLog
{
    $request = FuelRequest::query()->create([
        'reference' => 'FUEL-'.uniqid(), 'requester_id' => $by->id, 'operational_asset_id' => $asset?->id,
        'quantity_litres' => 100, 'fuel_type' => 'diesel', 'purpose' => 'Haul', 'status' => FuelRequestStatus::Logged,
    ]);
    $request->forceFill(['verified_at' => $verified === null ? null : ReportFixtures::at($verified)])->save();
    $dispensed = $log['dispensed_at'] ?? null;

    return FuelLog::query()->create([
        'fuel_request_id' => $request->id, 'recorded_by' => $by->id, 'quantity_litres' => 100, 'total_cost' => 6000,
        'recorded_at' => ReportFixtures::at($logged), ...$log,
        'dispensed_at' => $dispensed === null ? null : ReportFixtures::at($dispensed),
    ]);
}

function pumped(FuelLog $log): ?string
{
    return FuelWorkspaceViewModel::log($log->fresh()->load('request'))['pumped_at'];
}

it('counts a late refuel in the week it was logged and also says when it was pumped', function (): void {
    $truck = sliceFiveTruck('TRK-LATE');
    $log = sliceFiveRefuel($this->manager, $truck, '2026-12-28 08:10', ['dispensed_at' => '2026-12-27 16:40']);
    $expected = ReportFixtures::at('2026-12-27 16:40')->toIso8601String();
    $this->actingAs($this->manager);

    $week = $this->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data');
    $before = $this->getJson('/operations/reports/weekly-fuel-summary?date=2026-12-27')->assertOk()->json('data');

    expect($week['summary']['logs_count'])->toBe(1)
        ->and($before['summary']['logs_count'])->toBe(0)
        ->and($week['logs']['data'][0]['log']['pumped_at'])->toBe($expected)
        ->and(pumped($log))->toBe($expected);

    $asset = $this->getJson("/operations/reports/asset-weekly?asset_id={$truck->id}")->assertOk()->json('report.fuel.0');
    expect($asset['pumped_at'])->toBe('2026-12-27T16:40:00+08:00')
        ->and($asset['is_proxy_recorded'])->toBeFalse();
    expect($this->getJson("/operations/assets/{$truck->id}/snapshot")->assertOk()->json('data.fuel.logs_count'))->toBe(1);
});

it('shows no pump time unless it is a believable earlier day', function (?string $dispensed, ?string $verified): void {
    $log = sliceFiveRefuel($this->manager, sliceFiveTruck('TRK-NONE'), '2026-12-28 08:10', ['dispensed_at' => $dispensed], $verified);

    expect(pumped($log))->toBeNull();
})->with([
    'not sent' => [null, '2026-12-26 08:00'],
    'a dead phone clock' => ['1970-01-01 08:00', '2026-12-26 08:00'],
    'a time in the future' => ['2027-03-01 08:00', '2026-12-26 08:00'],
    'the same Manila day' => ['2026-12-28 00:05', '2026-12-26 08:00'],
    'before the request was released' => ['2026-12-26 07:54', '2026-12-26 08:00'],
    'a request never released' => ['2026-12-27 16:40', null],
]);

it('allows the five minutes a phone clock may be early', function (): void {
    $log = sliceFiveRefuel($this->manager, sliceFiveTruck('TRK-SKEW'), '2026-12-28 08:10', ['dispensed_at' => '2026-12-26 07:55']);

    expect(pumped($log))->toBe(ReportFixtures::at('2026-12-26 07:55')->toIso8601String());
});

it('sends the pump time with every refuel the weekly screen lists', function (): void {
    $truck = sliceFiveTruck('TRK-OVER');
    sliceFiveRefuel($this->manager, $truck, '2026-12-28 08:10', [
        'dispensed_at' => '2026-12-27 16:40', 'effective_burn_rate' => 0.5, 'burn_rate_unit' => 'L/km',
        'variance_percentage' => 20, 'variance_litres' => 20, 'is_anomaly' => true, 'is_proxy_recorded' => true,
    ]);

    $data = $this->actingAs($this->manager)->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data');
    $expected = ReportFixtures::at('2026-12-27 16:40')->toIso8601String();

    foreach ([$data['over_expected'][0]['logs'][0], $data['flagged_quantity'][0]] as $row) {
        expect($row['pumped_at'])->toBe($expected)->and($row['is_proxy_recorded'])->toBeTrue();
    }
});

it('exports the logged and pumped times in Manila time', function (): void {
    $truck = sliceFiveTruck('TRK-CSV');
    sliceFiveRefuel($this->manager, $truck, '2026-12-28 07:30', ['dispensed_at' => '2026-12-27 16:40']);
    sliceFiveRefuel($this->manager, $truck, '2026-12-28 09:00');

    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::FuelLogs, ['date_from' => '2026-12-28', 'date_to' => '2027-01-03']);
    $dataset = app(ReportExportCatalog::class)->dataset(ReportExportType::FuelLogs);

    expect(array_column($rows, 'Logged At'))->toBe(['2026-12-28T07:30:00+08:00', '2026-12-28T09:00:00+08:00'])
        ->and(array_column($rows, 'Pumped At'))->toBe(['2026-12-27T16:40:00+08:00', ''])
        ->and(array_key_last($rows[0]))->toBe('Pumped At')
        ->and($dataset->dateBasisLabel())->toBe('Time the fuel was logged (Manila)');
});

it('puts the pump time in the asset week CSV and PDF', function (): void {
    $truck = sliceFiveTruck('TRK-PDF');
    sliceFiveRefuel($this->manager, $truck, '2026-12-28 08:10', ['dispensed_at' => '2026-12-27 16:40']);
    $this->actingAs($this->manager);

    $csv = $this->get("/operations/reports/asset-weekly/{$truck->id}/download?format=csv&week=2026-12-28")->assertOk()->getContent();
    $report = $this->getJson("/operations/reports/asset-weekly?asset_id={$truck->id}&week=2026-12-28")->assertOk()->json('report');
    $html = view('reports.asset-weekly-pdf', ['report' => $report])->render();

    expect($csv)->toContain('"Logged At"')
        ->toContain('"Recorded By","Pumped At"')
        ->toContain('2026-12-27T16:40:00+08:00')
        ->and($html)->toContain('<th>Logged</th>')
        ->toContain('Pumped ');
});

it('says Not recorded, never a zero spend, when no fill of the period has a price', function (): void {
    sliceFiveRefuel($this->manager, sliceFiveTruck('TRK-FREE'), '2026-12-28 09:00', ['total_cost' => null]);
    $week = ['date_from' => '2026-12-28', 'date_to' => '2027-01-03'];

    expect(ReportFixtures::exportRows($this->manager, ReportExportType::WeeklyFuelConsumption, $week)[0]['Total Cost (PHP)'])->toBe('Not recorded')
        ->and(ReportFixtures::exportTotals($this->manager, ReportExportType::WeeklyFuelConsumption, $week)['Total cost (PHP)'])->toBe('Not recorded');
});

it('shows a rate stored as litres per km as km per litre everywhere it is compared', function (): void {
    $truck = sliceFiveTruck('TRK-LKM', ['baseline_burn_rate' => 0.25, 'burn_rate_unit' => 'L/km']);
    $log = sliceFiveRefuel($this->manager, $truck, '2026-12-28 09:00', ['effective_burn_rate' => 0.4, 'burn_rate_unit' => 'L/km']);
    $this->actingAs($this->manager);

    $unit = $this->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data.by_asset.0');
    $tile = $this->getJson("/operations/assets/{$truck->id}/snapshot")->assertOk()->json('data.fuel');
    $report = $this->getJson("/operations/reports/asset-weekly?asset_id={$truck->id}")->assertOk()->json('report');
    $request = FuelWorkspaceViewModel::single($log->request->fresh(['requester', 'asset']));

    expect([$unit['average_burn_rate'], $unit['baseline_burn_rate'], $unit['burn_rate_unit']])->toEqual([2.5, 4, 'km/L'])
        ->and($unit['over_percent'])->toEqual(60)
        ->and([$tile['burn_rate'], $tile['baseline_burn_rate'], $tile['burn_rate_unit']])->toEqual([2.5, 4, 'km/L'])
        ->and([$report['summary']['average_burn_rate'], $report['asset']['baseline_burn_rate'], $report['asset']['burn_rate_unit']])->toEqual([2.5, 4, 'km/L'])
        ->and([$report['fuel'][0]['burn_rate'], $report['fuel'][0]['burn_rate_unit']])->toEqual([2.5, 'km/L'])
        ->and([(float) $request['asset']['baseline_burn_rate'], $request['asset']['burn_rate_unit']])->toEqual([4.0, 'km/L']);

    $row = ReportFixtures::exportRows($this->manager, ReportExportType::WeeklyFuelConsumption, ['date_from' => '2026-12-28', 'date_to' => '2027-01-03'])[0];
    expect([$row['Average Burn Rate'], $row['Expected Burn Rate'], $row['Burn Rate Unit']])->toEqual([2.5, 4, 'km/L']);
});

it('counts every unreviewed flagged refuel for Today, also older than the newest hundred requests', function (): void {
    $truck = sliceFiveTruck('TRK-OLD');
    Carbon::setTestNow(ReportFixtures::at('2026-11-01 08:00'));
    sliceFiveRefuel($this->manager, $truck, '2026-11-01 08:00', ['is_anomaly' => true]);
    sliceFiveRefuel($this->manager, $truck, '2026-11-01 08:00', ['is_anomaly' => true, 'anomaly_reviewed_at' => ReportFixtures::at('2026-11-02 08:00')]);
    Carbon::setTestNow(ReportFixtures::at('2026-12-30 10:00'));
    foreach (range(1, 100) as $ignored) {
        sliceFiveRefuel($this->manager, $truck, '2026-12-28 09:00');
    }

    $this->actingAs($this->manager)->get('/?view=overview')->assertOk()->assertInertia(
        fn (AssertableInertia $page) => $page->loadDeferredProps(
            'workspace-overview',
            fn (AssertableInertia $today) => $today
                ->has('fuelRequests', 100)
                ->where('fuelRequests_stats.anomalies', 1),
        ),
    );
});

it('stores a pump time sent with a Manila offset as the same moment', function (): void {
    $operator = ReportFixtures::user(RoleName::CraneOperator, 'Oscar Operator');
    $id = (int) actingAsFieldApp($operator)->postJson('/api/v1/fuel-requests', [
        'client_request_id' => (string) Str::uuid(), 'quantity_litres' => 100, 'fuel_type' => 'diesel', 'purpose' => 'Haul',
    ])->assertCreated()->json('data.id');
    $this->actingAs($this->manager, 'web')->post("/operations/fuel-requests/{$id}/review", [
        'decision' => 'approved', 'fuel_source' => 'petron_partner', 'authorized_station_code' => 'PET-BLG', 'po_validity_hours' => 4,
    ])->assertRedirect();
    Carbon::setTestNow(ReportFixtures::at('2026-12-30 11:00'));

    $response = actingAsFieldApp($operator)->post("/api/v1/fuel-requests/{$id}/logs", [
        'quantity_litres' => 100, 'total_cost' => 6500, 'fuel_station' => 'Petron Balagtas',
        'dispensed_at' => '2026-12-30T10:30:00+08:00', 'receipt' => UploadedFile::fake()->image('slip.webp'),
    ], ['Accept' => 'application/json'])->assertCreated();

    $log = FuelLog::query()->where('fuel_request_id', $id)->sole();

    expect($log->dispensed_at->toIso8601String())->toBe('2026-12-30T02:30:00+00:00')
        ->and($response->json('data.logs.0.dispensed_at'))->toBe('2026-12-30T02:30:00.000000Z')
        ->and($response->json('data.logs.0'))->not->toHaveKey('pumped_at');
});

it('counts in the Fuel badge every request Today asks this person to act on', function (): void {
    foreach ([FuelRequestStatus::Submitted, FuelRequestStatus::Forwarded, FuelRequestStatus::Approved, FuelRequestStatus::Verified] as $status) {
        FuelRequest::query()->create([
            'reference' => 'FUEL-'.$status->value, 'requester_id' => $this->manager->id,
            'quantity_litres' => 100, 'fuel_type' => 'diesel', 'purpose' => 'Haul', 'status' => $status,
        ]);
    }
    // Sees fuel requests but cannot release one, so an approved request is not theirs to act on.
    $viewer = User::factory()->create(['is_active' => true]);
    $viewer->givePermissionTo('fuel.view_all');

    $badge = fn (User $user): ?int => $this->actingAs($user)->get('/?view=fuel')->assertOk()->viewData('page')['props']['badges']['pending_fuel'] ?? null;

    expect($badge($this->manager))->toBe(3)->and($badge($viewer))->toBe(2);
});
