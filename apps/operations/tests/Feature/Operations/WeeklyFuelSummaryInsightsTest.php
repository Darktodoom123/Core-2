<?php

declare(strict_types=1);

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

const WEEKLY_FUEL_URL = '/operations/reports/weekly-fuel-summary';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    // Wednesday 2 December 2026, 10:00 in Manila. Week: Mon 30 Nov to Sun 6 Dec.
    Carbon::setTestNow(Carbon::parse('2026-12-02 02:00:00', 'UTC'));
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

afterEach(fn () => Carbon::setTestNow());

/** @param array<string, mixed> $attributes */
function insightUnit(string $code, array $attributes = []): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => $code,
        'name' => "Unit {$code}",
        'kind' => 'truck',
        'status' => AssetStatus::ReadyForService,
        'meter_type' => 'odometer_km',
        'baseline_burn_rate' => 4.0,
        'burn_rate_unit' => 'km/L',
        ...$attributes,
    ]);
}

/** @param array<string, mixed> $log */
function insightLog(User $user, ?OperationalAsset $asset, string $recordedAt, array $log = [], float $requested = 100.0): FuelLog
{
    static $sequence = 0;
    $sequence++;

    $request = FuelRequest::query()->create([
        'reference' => "FUEL-INS-{$sequence}",
        'requester_id' => $user->id,
        'operational_asset_id' => $asset?->id,
        'quantity_litres' => $requested,
        'fuel_type' => 'diesel',
        'purpose' => 'Haul',
        'status' => FuelRequestStatus::Logged,
    ]);

    return FuelLog::query()->create([
        'fuel_request_id' => $request->id,
        'recorded_by' => $user->id,
        'quantity_litres' => 100.0,
        'variance_litres' => 0,
        'variance_percentage' => 0,
        'effective_burn_rate' => 0.25,
        'burn_rate_unit' => 'L/km',
        'recorded_at' => Carbon::parse($recordedAt, 'UTC'),
        ...$log,
    ]);
}

it('uses the Monday to Sunday week in Manila time and describes it', function (): void {
    $unit = insightUnit('TRK-WK');
    insightLog($this->manager, $unit, '2026-11-29 15:59:59', ['quantity_litres' => 1]);   // Sun 23:59:59 Manila
    insightLog($this->manager, $unit, '2026-11-29 16:00:00', ['quantity_litres' => 10]);  // Mon 00:00 Manila
    insightLog($this->manager, $unit, '2026-12-06 15:59:59', ['quantity_litres' => 20]);  // Sun 23:59:59 Manila
    insightLog($this->manager, $unit, '2026-12-06 16:00:00', ['quantity_litres' => 500]); // next Mon 00:00 Manila

    $data = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()->json('data');

    expect($data['summary']['total_litres_consumed'])->toEqual(30)
        ->and($data['previous_summary']['total_litres_consumed'])->toEqual(1)
        ->and($data['week'])->toBe([
            'start' => '2026-11-30',
            'end' => '2026-12-06',
            'previous' => '2026-11-23',
            'next' => '2026-12-07',
            'label' => 'Nov 30 – Dec 6, 2026',
            'timezone' => 'Asia/Manila',
            'is_current' => true,
        ])
        ->and($data['week_starting'])->toBe('2026-11-30')
        ->and($data['week_ending'])->toBe('2026-12-06');
});

it('starts the new week at Manila midnight while it is still Sunday in UTC', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-12-06 17:00:00', 'UTC'));

    $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()
        ->assertJsonPath('data.week.start', '2026-12-07')
        ->assertJsonPath('data.week.is_current', true);
    $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL.'?date=2026-12-06')->assertOk()
        ->assertJsonPath('data.week.start', '2026-11-30')
        ->assertJsonPath('data.week.is_current', false);
});

it('compares with the previous week and keeps the fuel source filter', function (): void {
    $unit = insightUnit('TRK-PRV');
    insightLog($this->manager, $unit, '2026-11-25 02:00:00', ['quantity_litres' => 100, 'total_cost' => 6000, 'is_anomaly' => true]);
    insightLog($this->manager, $unit, '2026-11-26 02:00:00', ['quantity_litres' => 50, 'total_cost' => null]);

    $previous = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()->json('data.previous_summary');
    expect($previous)->toEqual([
        'total_litres_consumed' => 150,
        'total_spend' => 6000,
        'average_price_per_litre' => 60,
        'anomalies_count' => 1,
        'logs_count' => 2,
        'priced_litres' => 100,
    ]);

    $filtered = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL.'?fuel_source=petron_partner')->assertOk()->json('data.previous_summary');
    expect($filtered['logs_count'])->toBe(0)
        ->and($filtered['average_price_per_litre'])->toBeNull();
});

it('ranks units over their expected burn rate with the logs that caused it', function (): void {
    $worst = insightUnit('TRK-WORST');
    $crane = insightUnit('CRN-OVER', ['kind' => 'crane', 'meter_type' => 'engine_hours', 'baseline_burn_rate' => 20, 'burn_rate_unit' => 'L/hr']);
    $fine = insightUnit('TRK-FINE');

    // 0.40 L/km = 2.5 km/L against 4 km/L (0.25 L/km): 60% over.
    $log = insightLog($this->manager, $worst, '2026-12-01 02:00:00', [
        'effective_burn_rate' => 0.40, 'is_anomaly' => true, 'anomaly_reason' => 'Burn rate over baseline', 'fuel_station' => 'Petron Balagtas',
    ]);
    insightLog($this->manager, $crane, '2026-12-01 02:00:00', ['effective_burn_rate' => 25, 'burn_rate_unit' => 'L/hr', 'is_anomaly' => true]);
    insightLog($this->manager, $crane, '2026-12-01 05:00:00', ['effective_burn_rate' => 21, 'burn_rate_unit' => 'L/hr']);
    // 14% over stays under the 15% rule (BR-FUL-032).
    insightLog($this->manager, $fine, '2026-12-01 02:00:00', ['effective_burn_rate' => 0.285]);

    $data = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()->json('data');

    expect(array_column($data['over_expected'], 'asset_code'))->toBe(['TRK-WORST', 'CRN-OVER']);
    expect($data['over_expected'][0])->toEqual([
        'asset_id' => $worst->id,
        'asset_code' => 'TRK-WORST',
        'asset_name' => 'Unit TRK-WORST',
        'average_burn_rate' => 2.5,
        'baseline_burn_rate' => 4,
        'burn_rate_unit' => 'km/L',
        'over_percent' => 60,
        'highest_over_percent' => 60,
        // 100 L x (1 - 2.5 / 4) = 37.5 L, in whole litres; the fill has no price.
        'over_litres' => 38,
        'over_cost' => null,
        'litres' => 100,
        'logs' => [[
            'log_id' => $log->id,
            'fuel_request_id' => $log->fuel_request_id,
            'reference' => $log->request->reference,
            'recorded_at' => '2026-12-01T02:00:00+00:00',
            'pumped_at' => null,
            'is_proxy_recorded' => false,
            'station' => 'Petron Balagtas',
            'quantity_litres' => 100,
            'burn_rate' => 2.5,
            'over_percent' => 60,
            'over_litres' => 38,
            'over_cost' => null,
            'reason' => 'Burn rate over baseline',
        ]],
    ]);
    expect($data['over_expected'][1]['over_percent'])->toEqual(15)
        ->and($data['over_expected'][1]['highest_over_percent'])->toEqual(25)
        ->and($data['over_expected'][1]['litres'])->toEqual(200)
        ->and($data['over_expected'][1]['logs'])->toHaveCount(1);

    $byAsset = collect($data['by_asset'])->keyBy('asset_code');
    expect($byAsset['TRK-FINE']['over_percent'])->toEqual(14)
        ->and($byAsset['TRK-WORST']['over_percent'])->toEqual(60);
});

it('says why a unit was not evaluated instead of calling it fine', function (): void {
    $noBaseline = insightUnit('TRK-NOBASE', ['baseline_burn_rate' => null, 'burn_rate_unit' => null]);
    $noMeter = insightUnit('TRK-NOMETER');
    insightLog($this->manager, $noBaseline, '2026-12-01 02:00:00');
    insightLog($this->manager, $noMeter, '2026-12-01 02:00:00', ['effective_burn_rate' => null, 'burn_rate_unit' => null]);
    insightLog($this->manager, null, '2026-12-01 02:00:00');

    $data = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()->json('data');

    expect($data['not_evaluated'])->toBe([
        ['asset_id' => $noBaseline->id, 'asset_code' => 'TRK-NOBASE', 'asset_name' => 'Unit TRK-NOBASE', 'reason' => 'no_baseline'],
        ['asset_id' => $noMeter->id, 'asset_code' => 'TRK-NOMETER', 'asset_name' => 'Unit TRK-NOMETER', 'reason' => 'no_meter_reading'],
    ])
        ->and($data['over_expected'])->toBe([])
        ->and(collect($data['by_asset'])->pluck('over_percent')->unique()->all())->toBe([null]);
});

it('compares a baseline saved without a unit in the unit the reading uses', function (): void {
    $unit = insightUnit('TRK-NOUNIT', ['baseline_burn_rate' => 0.25, 'burn_rate_unit' => null]);
    insightLog($this->manager, $unit, '2026-12-01 02:00:00', ['effective_burn_rate' => 0.40, 'is_anomaly' => true]);

    $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()
        ->assertJsonPath('data.over_expected.0.burn_rate_unit', 'km/L')
        ->assertJsonPath('data.over_expected.0.average_burn_rate', 2.5)
        ->assertJsonPath('data.over_expected.0.baseline_burn_rate', 4)
        ->assertJsonPath('data.over_expected.0.over_percent', 60);
});

it('lists quantity flags of 15 percent or more over the request on their own', function (): void {
    $unit = insightUnit('TRK-QTY', ['baseline_burn_rate' => null]);
    $flagged = insightLog($this->manager, $unit, '2026-12-01 02:00:00', [
        'quantity_litres' => 115, 'variance_litres' => 15, 'variance_percentage' => 15, 'is_anomaly' => true, 'anomaly_reason' => 'Quantity variance',
    ]);
    insightLog($this->manager, $unit, '2026-12-01 03:00:00', ['quantity_litres' => 114.99, 'variance_litres' => 14.99, 'variance_percentage' => 14.99]);

    $data = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()->json('data');

    expect($data['flagged_quantity'])->toEqual([[
        'log_id' => $flagged->id,
        'fuel_request_id' => $flagged->fuel_request_id,
        'reference' => $flagged->request->reference,
        'asset_id' => $unit->id,
        'asset_code' => 'TRK-QTY',
        'recorded_at' => '2026-12-01T02:00:00+00:00',
        'pumped_at' => null,
        'is_proxy_recorded' => false,
        'station' => null,
        'requested_litres' => 100,
        'quantity_litres' => 115,
        'variance_litres' => 15,
        'variance_percentage' => 15,
        'reason' => 'Quantity variance',
    ]])
        ->and($data['anomalies'][0]['asset_id'])->toBe($unit->id)
        ->and($data['anomalies'][0]['fuel_request_id'])->toBe($flagged->fuel_request_id);
});

it('pages only the logs the totals were made from', function (): void {
    $unit = insightUnit('TRK-PAGE');
    foreach (range(1, 27) as $minute) {
        insightLog($this->manager, $unit, sprintf('2026-12-01 02:%02d:00', $minute));
    }
    insightLog($this->manager, $unit, '2026-11-20 02:00:00');

    $first = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL)->assertOk()->json('data');
    expect($first['logs']['meta'])->toBe(['current_page' => 1, 'last_page' => 2, 'per_page' => 25, 'total' => 27])
        ->and($first['summary']['logs_count'])->toBe(27)
        ->and($first['logs']['data'])->toHaveCount(25)
        ->and($first['logs']['data'][0]['log']['recorded_at'])->toBe('2026-12-01T02:27:00+00:00')
        ->and($first['logs']['data'][0]['request']['asset']['code'])->toBe('TRK-PAGE')
        ->and($first['logs']['data'][0]['log']['display_burn_rate'])->toBe('4.00');

    $second = $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL.'?logs_page=2')->assertOk()->json('data.logs');
    expect($second['data'])->toHaveCount(2)
        ->and($second['data'][1]['log']['recorded_at'])->toBe('2026-12-01T02:01:00+00:00');
});

it('rejects list values and out of range values in the query string', function (string $query, string $field): void {
    $this->actingAs($this->manager)->getJson(WEEKLY_FUEL_URL.$query)
        ->assertUnprocessable()
        ->assertJsonValidationErrors($field);
})->with([
    'date list' => ['?date[]=2026-12-01', 'date'],
    'date words' => ['?date=tomorrow', 'date'],
    'date too old' => ['?date=0001-01-01', 'date'],
    'source list' => ['?fuel_source[]=petron_partner', 'fuel_source'],
    'page list' => ['?logs_page[]=2', 'logs_page'],
    'page zero' => ['?logs_page=0', 'logs_page'],
]);

it('refuses a user without a fuel or report permission', function (): void {
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $plain = User::factory()->create();

    $this->actingAs($operator)->getJson(WEEKLY_FUEL_URL)->assertForbidden();
    $this->actingAs($plain)->getJson(WEEKLY_FUEL_URL)->assertForbidden();
});
