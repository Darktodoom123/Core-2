<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

const OVERVIEW_REPORT = '/operations/reports/overview?from=2026-10-19&to=2026-10-25';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-24 12:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
});

afterEach(fn () => Carbon::setTestNow());

function overviewWeek(User $manager): void
{
    $operator = ReportFixtures::user(RoleName::CraneOperator, 'Ana Cruz');
    $late = ReportFixtures::job($manager, 'LATE', '2026-10-19 08:00', '2026-10-19 16:00', DispatchStatus::Completed, '2026-10-19 17:00');
    ReportFixtures::crew($late, $operator);
    ReportFixtures::job($manager, 'OPEN', '2026-10-23 08:00', '2026-10-23 16:00');
    $crane = ReportFixtures::asset('CRN-1');
    $truck = ReportFixtures::asset('TRK-1', 'truck');
    ReportFixtures::shift($operator, $crane, [[DutyStatus::OPERATING, '2026-10-19 06:00', '2026-10-19 16:00']]);
    ReportFixtures::fuel($manager, $crane, '2026-10-19 00:30', 100, ['is_anomaly' => true]);
    ReportFixtures::fuel($manager, $truck, '2026-10-18 23:30', 900);
    DvirInspection::query()->create([
        'user_id' => $operator->id, 'operational_asset_id' => $truck->id, 'inspection_type' => 'pre_trip', 'inspector_name' => 'Ana Cruz',
        'has_defects' => true, 'critical_defects_count' => 1, 'signature_captured' => true, 'completed_at' => ReportFixtures::at('2026-10-25 23:30'),
    ]);
}

it('gives one line per module with figures, warnings and links', function (): void {
    overviewWeek($this->manager);

    $data = $this->actingAs($this->manager)->getJson(OVERVIEW_REPORT)->assertOk()->json('data');
    $lines = array_column($data['modules'], null, 'module');
    $days = 'from=2026-10-19&to=2026-10-25';

    expect(array_keys($lines))->toBe(['dispatch', 'assignment', 'fleet', 'equipment', 'fuel'])
        ->and($data['period']['label'])->toBe('Oct 19 – Oct 25, 2026')
        ->and($lines['dispatch'])->toEqual([
            'module' => 'dispatch', 'label' => 'Dispatch', 'headline' => '1 of 2 scheduled dispatches completed',
            'figures' => [
                ['key' => 'scheduled', 'label' => 'Scheduled', 'value' => 2, 'unit' => 'count'],
                ['key' => 'completed', 'label' => 'Completed', 'value' => 1, 'unit' => 'count'],
                ['key' => 'on_time_percent', 'label' => 'On time', 'value' => 0, 'unit' => 'percent'],
                ['key' => 'open', 'label' => 'Still open', 'value' => 1, 'unit' => 'count'],
            ],
            'attention' => [['key' => 'late', 'label' => 'Finished late', 'count' => 1, 'href' => "/?view=reports&report=dispatch&{$days}&outcome=late"]],
            'href' => "/?view=reports&report=dispatch&{$days}",
        ])
        ->and($lines['assignment']['headline'])->toBe('1 operators, 10.0 operating hours')
        ->and($lines['assignment']['attention'][0])->toBe([
            'key' => 'days_at_cap', 'label' => 'Days at the 10-hour limit', 'count' => 1, 'href' => "/?view=reports&report=hours&{$days}&flag=cap_reached",
        ])
        ->and(array_column($lines['assignment']['attention'], 'href', 'key')['operators_without_credential'])->toBe("/?view=reports&report=operators&{$days}&first=none")
        ->and($lines['equipment']['headline'])->toBe('1 of 1 cranes and equipment used, 10.0 hours')
        ->and($lines['equipment']['attention'])->toBe([])
        ->and(array_column($lines['fleet']['attention'], 'count', 'key'))->toBe(['critical_inspections' => 1, 'idle_units' => 1])
        ->and($lines['fuel']['headline'])->toBe('100.00 litres in 1 fills')
        ->and(array_column($lines['fuel']['attention'], 'count', 'key'))->toBe(['anomalies' => 1]);
});

it('shows the same numbers as the reports it links to', function (): void {
    overviewWeek($this->manager);
    $this->actingAs($this->manager);
    $figures = static fn (array $line): array => array_column($line['figures'], 'value', 'key');
    $lines = array_column($this->getJson(OVERVIEW_REPORT)->assertOk()->json('data.modules'), null, 'module');
    $read = fn (string $path): array => $this->getJson("/operations/reports/{$path}from=2026-10-19&to=2026-10-25")->assertOk()->json('data');

    $dispatch = $read('dispatch?')['totals'];
    $operators = $read('operators?')['totals'];
    $equipment = $read('utilization?scope=equipment&')['totals'];
    $fuel = $read('weekly-fuel-summary?')['summary'];

    expect($figures($lines['dispatch']))->toEqual(array_intersect_key($dispatch, $figures($lines['dispatch'])))
        ->and($figures($lines['assignment']))->toEqual(array_intersect_key($operators, $figures($lines['assignment'])))
        ->and($figures($lines['equipment']))->toEqual(array_intersect_key($equipment, $figures($lines['equipment'])))
        ->and($figures($lines['fuel']))->toEqual(array_intersect_key($fuel, $figures($lines['fuel'])));
});

it('gives no fuel cost when no litres are priced, never zero', function (): void {
    ReportFixtures::fuel($this->manager, ReportFixtures::asset('CRN-1'), '2026-10-19 08:00', 100, ['total_cost' => null]);

    $data = $this->actingAs($this->manager)->getJson(OVERVIEW_REPORT)->assertOk()->json('data');
    $fuel = array_column($data['modules'], null, 'module')['fuel'];
    $figures = array_column($fuel['figures'], 'value', 'key');

    expect($figures['total_spend'])->toBeNull()
        ->and($figures['average_price_per_litre'])->toBeNull()
        ->and($figures['total_litres_consumed'])->toEqual(100)
        ->and($fuel['headline'])->toBe('100.00 litres in 1 fills, cost not recorded');
});

it('leaves out the line of a module the user may not see', function (array $permissions, array $modules): void {
    overviewWeek($this->manager);
    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::ReportsViewOwn->value, ...$permissions);

    $response = $this->actingAs($viewer)->getJson(OVERVIEW_REPORT)->assertOk();

    expect(array_column($response->json('data.modules'), 'module'))->toBe($modules);
})->with([
    'nothing else' => [[], []],
    'dispatch only' => [[PermissionName::DispatchViewAll->value], ['dispatch']],
    'fleet only' => [[PermissionName::FleetViewAll->value], ['fleet', 'equipment']],
    'fuel only' => [[PermissionName::FuelReport->value], ['fuel']],
]);

it('keeps the same audience as the daily summary and records each view', function (): void {
    $this->getJson(OVERVIEW_REPORT)->assertUnauthorized();
    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::DispatchViewAll->value);
    $this->actingAs($viewer)->getJson(OVERVIEW_REPORT)->assertForbidden();
    $this->actingAs(ReportFixtures::user(RoleName::CraneOperator, 'Olan'))->getJson(OVERVIEW_REPORT)->assertForbidden();
    expect(AuditEvent::query()->where('action', 'reports.overview_viewed')->count())->toBe(0);

    $this->actingAs($this->manager)->getJson(OVERVIEW_REPORT)->assertOk();
    expect(AuditEvent::query()->where('action', 'reports.overview_viewed')->sole()->after)->toBe(['from' => '2026-10-19', 'to' => '2026-10-25']);
});

it('needs the same number of queries for a quiet week or a busy one', function (): void {
    $this->actingAs($this->manager);
    // One shift in the quiet week: the running duty of all shifts is loaded by one query, which is skipped when there is no shift at all.
    ReportFixtures::shift(ReportFixtures::user(RoleName::CraneOperator, 'Ben Reyes'), ReportFixtures::asset('CRN-0'), [[DutyStatus::OPERATING, '2026-10-20 06:00', '2026-10-20 08:00']]);
    $this->getJson(OVERVIEW_REPORT)->assertOk();
    $quiet = ReportFixtures::queries(fn () => $this->getJson(OVERVIEW_REPORT)->assertOk());
    overviewWeek($this->manager);

    expect(ReportFixtures::queries(fn () => $this->getJson(OVERVIEW_REPORT)->assertOk()))->toBe($quiet);
});
