<?php

declare(strict_types=1);

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    // Tuesday 20 October 2026, noon in Manila; the week is Mon 19 – Sun 25.
    Carbon::setTestNow(ReportFixtures::at('2026-10-20 12:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
});

afterEach(fn () => Carbon::setTestNow());

it('counts every overlapping shift whole, the same on every screen and in the export', function (): void {
    $asset = ReportFixtures::asset('CRN-1');
    ReportFixtures::schedule($asset, $this->manager, '2026-10-19 00:00', '2026-10-19 10:00');
    // Sunday 20:00 to Monday 01:00 touches both weeks, so its five hours count in each.
    ReportFixtures::shift(User::factory()->create(), $asset, [[DutyStatus::OPERATING, '2026-10-18 20:00', '2026-10-19 01:00']]);
    ReportFixtures::shift(User::factory()->create(), $asset, [[DutyStatus::DRIVING, '2026-10-19 00:00', '2026-10-19 01:00']]);
    $this->actingAs($this->manager);

    foreach ([['2026-10-12', '2026-10-18', 300, 0, null], ['2026-10-19', '2026-10-25', 360, 600, 60]] as [$from, $to, $used, $scheduled, $percent]) {
        $row = $this->getJson("/operations/reports/utilization?from={$from}&to={$to}")->assertOk()->json('data.rows.0');
        $own = $this->getJson("/operations/assets/{$asset->id}/utilization?from={$to}")->assertOk()->json('data');
        $weekly = $this->getJson("/operations/reports/asset-weekly?asset_id={$asset->id}&from={$to}")->assertOk()->json('report.summary');
        $export = ReportFixtures::exportRows($this->manager, ReportExportType::Utilization, ['date_from' => $from, 'date_to' => $to])[0];

        expect([$row['used_minutes'], $row['scheduled_minutes'], $row['actual_percent']])->toEqual([$used, $scheduled, $percent]);
        foreach ([$own, $weekly] as $figures) {
            expect([$figures['utilized_minutes'], $figures['scheduled_minutes'], $figures['actual_percent']])->toEqual([$used, $scheduled, $percent]);
        }
        expect([$export['Used (Hours)'], $export['Scheduled (Hours)']])->toEqual([$used / 60, $scheduled / 60]);
    }

    $this->getJson("/operations/assets/{$asset->id}/snapshot")->assertOk()
        ->assertJsonPath('data.utilization.utilized_minutes', 360)
        ->assertJsonPath('data.utilization.actual_percent', 60);
});

it('takes any day of the week as `from` beside `week` for one unit', function (): void {
    $asset = ReportFixtures::asset('CRN-1');
    $this->actingAs($this->manager);
    $starts = fn (string $query): array => [
        $this->getJson("/operations/assets/{$asset->id}/utilization?{$query}")->assertOk()->json('data.week_start'),
        $this->getJson("/operations/reports/asset-weekly?asset_id={$asset->id}&{$query}")->assertOk()->json('report.week.start'),
    ];

    foreach (['from=2026-10-12', 'from=2026-10-15', 'from=2026-10-18&to=2026-10-20', 'week=2026-10-14', 'from=2026-10-12&week=2026-10-01'] as $query) {
        expect($starts($query))->toBe(['2026-10-12', '2026-10-12']);
    }
    $this->get("/operations/reports/asset-weekly/{$asset->id}/download?format=csv&from=2026-10-15")->assertOk()
        ->assertHeader('Content-Disposition', 'attachment; filename="asset-crn-1-week-2026-10-12.csv"');
    foreach (['from[]=2026-10-12', 'from=2026-02-30'] as $query) {
        $this->getJson("/operations/assets/{$asset->id}/utilization?{$query}")->assertUnprocessable();
        $this->getJson("/operations/reports/asset-weekly?{$query}")->assertUnprocessable();
    }
});

it('gives the real percentage beside the capped one', function (): void {
    $asset = ReportFixtures::asset('CRN-1');
    ReportFixtures::schedule($asset, $this->manager, '2026-10-20 10:00', '2026-10-20 18:00');
    ReportFixtures::shift(User::factory()->create(), $asset, [[DutyStatus::DRIVING, '2026-10-20 07:00', '2026-10-20 12:00']]);

    $this->actingAs($this->manager)->getJson("/operations/assets/{$asset->id}/utilization")->assertOk()
        ->assertJsonPath('data.utilization_percent', 100)
        ->assertJsonPath('data.utilization_capped', true)
        ->assertJsonPath('data.actual_percent', 250);
});

/** Three cranes and two trucks: over-scheduled, half used, scheduled but idle, never scheduled, used without a schedule. */
function utilizationFleet(User $manager): void
{
    $day = '2026-10-19';
    foreach ([['CRN-A', 'tower_crane', 4, 6], ['CRN-B', 'mobile_crane', 8, 4], ['CRN-C', 'crane', 8, 0], ['TRK-A', 'truck', 0, 0], ['TRK-B', 'truck', 0, 2]] as [$code, $kind, $scheduled, $used]) {
        $asset = ReportFixtures::asset($code, $kind);
        if ($scheduled > 0) {
            ReportFixtures::schedule($asset, $manager, "{$day} 08:00", sprintf('%s %02d:00', $day, 8 + $scheduled));
        }
        if ($used > 0) {
            ReportFixtures::shift(User::factory()->create(), $asset, [[DutyStatus::OPERATING, "{$day} 08:00", sprintf('%s %02d:00', $day, 8 + $used)]]);
        }
    }
}

it('lists every unit with its hours, real percentage and idle cause', function (): void {
    utilizationFleet($this->manager);

    $data = $this->actingAs($this->manager)->getJson('/operations/reports/utilization?from=2026-10-19&to=2026-10-25')->assertOk()->json('data');

    expect(array_column($data['rows'], 'asset_code'))->toBe(['CRN-A', 'CRN-B', 'CRN-C', 'TRK-B', 'TRK-A'])
        ->and($data['rows'][0])->toEqual([
            'asset_id' => $data['rows'][0]['asset_id'], 'asset_code' => 'CRN-A', 'asset_name' => 'Unit CRN-A', 'kind' => 'tower_crane',
            'used_minutes' => 360, 'scheduled_minutes' => 240, 'utilization_percent' => 100, 'is_capped' => true, 'actual_percent' => 150,
            'is_idle' => false, 'idle_reason' => null,
        ])
        ->and(array_column($data['rows'], 'idle_reason'))->toBe([null, null, 'not_used', null, 'not_scheduled'])
        ->and($data['totals'])->toEqual([
            'units' => 5, 'used_minutes' => 720, 'scheduled_minutes' => 1200, 'utilization_percent' => 60, 'is_capped' => false,
            'actual_percent' => 60, 'idle_units' => 2, 'over_scheduled_units' => 1,
            // TRK-B ran two hours with nothing scheduled.
            'unscheduled_units' => 1,
        ])
        ->and($data['meta'])->toBe(['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 5]);
});

it('narrows units by group and turns the order around', function (string $scope, array $codes): void {
    utilizationFleet($this->manager);

    $rows = $this->actingAs($this->manager)->getJson("/operations/reports/utilization?scope={$scope}&sort=lowest")->assertOk()->json('data.rows');

    expect(array_column($rows, 'asset_code'))->toBe($codes);
})->with([
    'all' => ['all', ['TRK-A', 'TRK-B', 'CRN-C', 'CRN-B', 'CRN-A']],
    'fleet' => ['fleet', ['TRK-A', 'TRK-B']],
    'equipment' => ['equipment', ['CRN-C', 'CRN-B', 'CRN-A']],
    'cranes' => ['cranes', ['CRN-C', 'CRN-B', 'CRN-A']],
]);

it('gives one unit the same figures as its own week', function (): void {
    utilizationFleet($this->manager);
    $row = $this->actingAs($this->manager)->getJson('/operations/reports/utilization')->assertOk()->json('data.rows.1');
    $own = $this->getJson("/operations/assets/{$row['asset_id']}/utilization")->assertOk()->json('data');

    expect([$row['used_minutes'], $row['scheduled_minutes'], $row['utilization_percent'], $row['actual_percent']])
        ->toEqual([$own['utilized_minutes'], $own['scheduled_minutes'], $own['utilization_percent'], $own['actual_percent']]);
});

it('finds the shifts of a period by Manila days', function (): void {
    ReportFixtures::shift(User::factory()->create(), ReportFixtures::asset('CRN-1'), [[DutyStatus::OPERATING, '2026-10-18 23:30', '2026-10-19 00:30']]);
    $this->actingAs($this->manager);

    foreach (['2026-10-17' => 0, '2026-10-18' => 60, '2026-10-19' => 60, '2026-10-20' => 0] as $day => $minutes) {
        $this->getJson("/operations/reports/utilization?from={$day}&to={$day}")->assertOk()->assertJsonPath('data.totals.used_minutes', $minutes);
    }
});

it('says how many shifts name no unit instead of a silent zero', function (): void {
    ReportFixtures::asset('CRN-1');
    $operator = User::factory()->create();
    ReportFixtures::shift($operator, null, [[DutyStatus::OPERATING, '2026-10-19 06:00', '2026-10-19 14:00']]);
    ReportFixtures::shift($operator, null, [[DutyStatus::DRIVING, '2026-10-20 06:00', '2026-10-20 07:30']]);
    ReportFixtures::shift($operator, null, [[DutyStatus::OPERATING, '2026-10-12 06:00', '2026-10-12 07:00']]);
    $note = '2 shifts (9.5 h) name no unit and are not counted here';
    $filters = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25'];
    $url = '/operations/reports/utilization?from=2026-10-19&to=2026-10-25';
    $this->actingAs($this->manager);

    foreach (['all', 'fleet', 'equipment'] as $scope) {
        $this->getJson("{$url}&scope={$scope}")->assertOk()->assertJsonPath('data.unnamed_note', $note);
    }
    $this->getJson('/operations/reports/overview?from=2026-10-19&to=2026-10-25')->assertOk()->assertJsonPath('data.unnamed_note', $note);
    expect(ReportFixtures::exportTotals($this->manager, ReportExportType::Utilization, $filters)['Shifts with no unit'])->toBe($note);
});

it('writes one shift in the singular and says nothing when every shift names a unit', function (): void {
    $asset = ReportFixtures::asset('CRN-1');
    $operator = User::factory()->create();
    ReportFixtures::shift($operator, $asset, [[DutyStatus::OPERATING, '2026-10-19 06:00', '2026-10-19 14:00']]);
    $url = '/operations/reports/utilization?from=2026-10-19&to=2026-10-25';
    $filters = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25'];
    $this->actingAs($this->manager);

    $this->getJson($url)->assertOk()->assertJsonPath('data.unnamed_note', null);
    expect(ReportFixtures::exportTotals($this->manager, ReportExportType::Utilization, $filters))->not->toHaveKey('Shifts with no unit');

    ReportFixtures::shift($operator, null, [[DutyStatus::OPERATING, '2026-10-20 06:00', '2026-10-20 07:00']]);
    $this->getJson($url)->assertOk()->assertJsonPath('data.unnamed_note', '1 shift (1.0 h) names no unit and is not counted here');
});

it('needs the same number of queries for one unit or many', function (): void {
    $this->actingAs($this->manager);
    // The one unit has a shift: the running duty of all shifts is loaded by one query, which is skipped when there is no shift at all.
    ReportFixtures::shift(User::factory()->create(), ReportFixtures::asset('CRN-0'), [[DutyStatus::OPERATING, '2026-10-20 06:00', '2026-10-20 08:00']]);
    $url = '/operations/reports/utilization';
    $this->getJson($url)->assertOk();
    $one = ReportFixtures::queries(fn () => $this->getJson($url)->assertOk());
    utilizationFleet($this->manager);

    expect(ReportFixtures::queries(fn () => $this->getJson($url)->assertOk()))->toBe($one);
});

it('exports the same units and totals as the screen', function (string $scope): void {
    utilizationFleet($this->manager);
    $data = $this->actingAs($this->manager)->getJson("/operations/reports/utilization?from=2026-10-19&to=2026-10-25&scope={$scope}")->assertOk()->json('data');
    $filters = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25', 'scope' => $scope];
    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::Utilization, $filters);

    expect(array_column($rows, 'Asset Code'))->toBe(array_column($data['rows'], 'asset_code'))
        ->and(ReportFixtures::exportTotals($this->manager, ReportExportType::Utilization, $filters))->toEqual([
            'Units' => $data['totals']['units'],
            'Used (hours)' => $data['totals']['used_minutes'] / 60,
            'Scheduled (hours)' => $data['totals']['scheduled_minutes'] / 60,
            'Utilization (%)' => $data['totals']['actual_percent'] ?? 'No scheduled time',
            'Units not used' => $data['totals']['idle_units'],
            'Units used more than scheduled' => $data['totals']['over_scheduled_units'],
            'Units used without a schedule' => $data['totals']['unscheduled_units'],
        ]);
})->with(['all', 'fleet', 'equipment']);

it('keeps utilization to people who may see every unit', function (): void {
    $url = '/operations/reports/utilization';
    $this->getJson($url)->assertUnauthorized();
    $this->actingAs(ReportFixtures::user(RoleName::CraneOperator, 'Olan'))->getJson($url)->assertForbidden();

    $assigned = User::factory()->create();
    $assigned->givePermissionTo(PermissionName::FleetViewAssigned->value);
    $this->actingAs($assigned)->getJson($url)->assertForbidden();
});
