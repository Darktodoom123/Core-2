<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

const DISPATCH_REPORT = '/operations/reports/dispatch?from=2026-10-19&to=2026-10-25';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-24 12:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
});

afterEach(fn () => Carbon::setTestNow());

/** One dispatch for each outcome, and one that completed exactly at its scheduled end. */
function dispatchReportWeek(User $by): void
{
    $day = '2026-10-19';
    $completed = static fn (string $reference, ?string $end, ?string $done) => ReportFixtures::job($by, $reference, "{$day} 08:00", $end, DispatchStatus::Completed, $done);
    $completed('ON-TIME', "{$day} 16:00", "{$day} 15:00");
    $completed('AT-THE-END', "{$day} 16:00", "{$day} 16:00");
    $completed('LATE', "{$day} 16:00", "{$day} 16:45");
    ReportFixtures::delay($completed('LATE-DELAYED', "{$day} 16:00", "{$day} 18:00"), $by, 'weather', null);
    $recovered = $completed('RECOVERED', "{$day} 16:00", "{$day} 15:30");
    ReportFixtures::delay($recovered, $by, 'traffic', 20);
    ReportFixtures::delay($recovered, $by, 'traffic', 25);
    $completed('NO-END', null, "{$day} 15:00");
    ReportFixtures::delay(ReportFixtures::job($by, 'WORKING', '2026-10-20 08:00', '2026-10-20 16:00', DispatchStatus::Working), $by, 'traffic', null);
    $cancelled = ReportFixtures::job($by, 'CANCELLED', '2026-10-21 08:00', '2026-10-21 16:00');
    $cancelled->update(['status' => DispatchStatus::Cancelled, 'cancellation_reason' => 'Client moved the pour']);
}

it('counts each dispatch once by outcome, with delays beside it', function (): void {
    dispatchReportWeek($this->manager);

    $data = $this->actingAs($this->manager)->getJson(DISPATCH_REPORT)->assertOk()->json('data');

    expect($data['totals'])->toEqual([
        'scheduled' => 8, 'completed' => 6, 'on_time' => 2, 'late' => 2, 'after_delay' => 1, 'not_judged' => 1,
        'delayed' => 3, 'cancelled' => 1, 'open' => 1, 'on_time_percent' => 40,
    ])
        ->and($data['period'])->toBe([
            'from' => '2026-10-19', 'to' => '2026-10-25', 'label' => 'Oct 19 – Oct 25, 2026', 'days' => 7, 'timezone' => 'Asia/Manila', 'is_this_week' => true,
        ])
        ->and($data['reasons'])->toBe([
            ['reason' => 'traffic', 'label' => 'Heavy Traffic / Escort Delay', 'jobs' => 2, 'reports' => 3, 'minutes' => 45, 'reports_without_minutes' => 1],
            ['reason' => 'weather', 'label' => 'Weather Condition / Wind Hold', 'jobs' => 1, 'reports' => 1, 'minutes' => null, 'reports_without_minutes' => 1],
        ])
        ->and($data['definition'])->toContain('completed by the scheduled end with no delay reported');
});

it('lists the dispatches behind each figure', function (string $outcome, string $total, array $references): void {
    dispatchReportWeek($this->manager);

    $data = $this->actingAs($this->manager)->getJson(DISPATCH_REPORT."&outcome={$outcome}")->assertOk()->json('data');

    expect(array_column($data['rows'], 'reference'))->toBe($references)
        ->and($data['meta']['total'])->toBe(count($references))
        ->and($data['totals'][$total])->toBe(count($references));
})->with([
    ['all', 'scheduled', ['ON-TIME', 'AT-THE-END', 'LATE', 'LATE-DELAYED', 'RECOVERED', 'NO-END', 'WORKING', 'CANCELLED']],
    ['completed', 'completed', ['ON-TIME', 'AT-THE-END', 'LATE', 'LATE-DELAYED', 'RECOVERED', 'NO-END']],
    ['on_time', 'on_time', ['ON-TIME', 'AT-THE-END']],
    ['late', 'late', ['LATE', 'LATE-DELAYED']],
    ['after_delay', 'after_delay', ['RECOVERED']],
    ['not_judged', 'not_judged', ['NO-END']],
    ['delayed', 'delayed', ['LATE-DELAYED', 'RECOVERED', 'WORKING']],
    ['cancelled', 'cancelled', ['CANCELLED']],
    ['open', 'open', ['WORKING']],
]);

it('gives the times, delay causes and cancellation of a dispatch', function (): void {
    dispatchReportWeek($this->manager);
    $rows = collect($this->actingAs($this->manager)->getJson(DISPATCH_REPORT)->json('data.rows'))->keyBy('reference');

    expect($rows['LATE']['late_minutes'])->toBe(45)
        ->and($rows['ON-TIME']['late_minutes'])->toBeNull()
        ->and($rows['RECOVERED'])->toMatchArray(['is_delayed' => true, 'delay_reasons' => ['Heavy Traffic / Escort Delay'], 'delay_minutes' => 45])
        ->and($rows['LATE-DELAYED'])->toMatchArray(['is_delayed' => true, 'delay_minutes' => null, 'outcome' => ['value' => 'late', 'label' => 'Finished late']])
        ->and($rows['CANCELLED']['cancellation_reason'])->toBe('Client moved the pour')
        ->and($rows['CANCELLED']['cancelled_at'])->not->toBeNull();
});

it('uses the scheduled start in Manila days', function (): void {
    foreach (['2026-10-18 23:30', '2026-10-19 00:30', '2026-10-25 23:30', '2026-10-26 00:30'] as $index => $start) {
        ReportFixtures::job($this->manager, "JOB-{$index}", $start);
    }
    ReportFixtures::job($this->manager, 'NO-DATE', null);

    $rows = $this->actingAs($this->manager)->getJson(DISPATCH_REPORT)->assertOk()->json('data.rows');

    expect(array_column($rows, 'reference'))->toBe(['JOB-1', 'JOB-2']);
});

it('pages the list and keeps the totals of the whole period', function (): void {
    foreach (range(1, 27) as $number) {
        ReportFixtures::job($this->manager, sprintf('JOB-%02d', $number), '2026-10-20 08:00', '2026-10-20 16:00');
    }

    $data = $this->actingAs($this->manager)->getJson(DISPATCH_REPORT.'&page=2')->assertOk()->json('data');

    expect(array_column($data['rows'], 'reference'))->toBe(['JOB-26', 'JOB-27'])
        ->and($data['meta'])->toBe(['current_page' => 2, 'last_page' => 2, 'per_page' => 25, 'total' => 27])
        ->and($data['totals']['open'])->toBe(27);
});

it('needs the same number of queries for one dispatch or many', function (): void {
    $this->actingAs($this->manager);
    ReportFixtures::job($this->manager, 'FIRST', '2026-10-19 07:00');
    $this->getJson(DISPATCH_REPORT)->assertOk();
    $one = ReportFixtures::queries(fn () => $this->getJson(DISPATCH_REPORT)->assertOk());
    dispatchReportWeek($this->manager);

    expect(ReportFixtures::queries(fn () => $this->getJson(DISPATCH_REPORT)->assertOk()))->toBe($one);
});

it('exports the same dispatches and totals as the screen', function (string $outcome): void {
    dispatchReportWeek($this->manager);
    $data = $this->actingAs($this->manager)->getJson(DISPATCH_REPORT."&outcome={$outcome}")->assertOk()->json('data');
    $filters = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25', 'outcome' => $outcome];
    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::DispatchOutcomes, $filters);
    $totals = ReportFixtures::exportTotals($this->manager, ReportExportType::DispatchOutcomes, $filters);

    expect(array_column($rows, 'Reference'))->toBe(array_column($data['rows'], 'reference'))
        ->and(array_column($rows, 'Outcome'))->toBe(array_column(array_column($data['rows'], 'outcome'), 'label'))
        ->and(array_values($totals))->toEqual([
            ...array_map(fn (string $key) => $data['totals'][$key], ['scheduled', 'completed', 'on_time', 'late', 'after_delay', 'not_judged', 'delayed', 'cancelled', 'open', 'on_time_percent']),
            $data['definition'],
        ]);
})->with(['all', 'delayed', 'late', 'cancelled']);

it('says when nobody gave the minutes of a delay', function (): void {
    dispatchReportWeek($this->manager);
    $rows = array_column(ReportFixtures::exportRows($this->manager, ReportExportType::DispatchOutcomes, []), null, 'Reference');

    expect($rows['LATE-DELAYED']['Delay (Minutes)'])->toBe('Not recorded')
        ->and($rows['RECOVERED']['Delay (Minutes)'])->toBe(45)
        ->and($rows['ON-TIME']['Delay (Minutes)'])->toBeNull()
        ->and($rows['CANCELLED']['Cancelled Because'])->toBe('Client moved the pour');
});

it('keeps the report to people who may see every dispatch', function (): void {
    $this->getJson(DISPATCH_REPORT)->assertUnauthorized();
    $this->actingAs(ReportFixtures::user(RoleName::CraneOperator, 'Olan'))->getJson(DISPATCH_REPORT)->assertForbidden();

    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::ReportsViewAll->value);
    $this->actingAs($viewer)->getJson(DISPATCH_REPORT)->assertForbidden();
});
