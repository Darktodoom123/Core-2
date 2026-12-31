<?php

declare(strict_types=1);

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-25 23:30'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
});

afterEach(fn () => Carbon::setTestNow());

dataset('report routes', [
    'overview' => '/operations/reports/overview',
    'dispatch' => '/operations/reports/dispatch',
    'operators' => '/operations/reports/operators',
    'utilization' => '/operations/reports/utilization',
    'fuel' => '/operations/reports/weekly-fuel-summary',
]);

it('covers this Manila week when no days are given', function (string $url): void {
    $this->actingAs($this->manager);
    expect($this->getJson($url)->assertOk()->json('data.period'))->toMatchArray(['from' => '2026-10-19', 'to' => '2026-10-25', 'is_this_week' => true]);

    Carbon::setTestNow(ReportFixtures::at('2026-10-26 00:30'));
    expect($this->getJson($url)->assertOk()->json('data.period'))->toMatchArray(['from' => '2026-10-26', 'to' => '2026-11-01', 'is_this_week' => true]);
})->with('report routes');

it('refuses days it cannot use', function (string $url, string $query, string $field): void {
    $this->actingAs($this->manager)->getJson("{$url}?{$query}")->assertUnprocessable()->assertJsonValidationErrors($field);
})->with('report routes')->with([
    'list value' => ['from[]=2026-10-19&to=2026-10-25', 'from'],
    'nested value' => ['from=2026-10-19&to[a][b]=2026-10-25', 'to'],
    'no such day' => ['from=2026-02-30&to=2026-03-02', 'from'],
    'words' => ['from=yesterday&to=2026-10-25', 'from'],
    'only the first day' => ['from=2026-10-19', 'to'],
    'only the last day' => ['to=2026-10-19', 'from'],
    'turned around' => ['from=2026-10-25&to=2026-10-19', 'to'],
    '367 days' => ['from=2025-10-25&to=2026-10-26', 'to'],
]);

it('takes a whole leap year and a single day', function (string $url): void {
    $this->actingAs($this->manager);

    expect($this->getJson("{$url}?from=2028-01-01&to=2028-12-31")->assertOk()->json('data.period.days'))->toBe(366)
        ->and($this->getJson("{$url}?from=2026-10-19&to=2026-10-19")->assertOk()->json('data.period'))->toMatchArray(['days' => 1, 'label' => 'Oct 19, 2026']);
})->with('report routes');

it('refuses other filters it does not know', function (string $url, string $field): void {
    $this->actingAs($this->manager)->getJson($url)->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    ['/operations/reports/dispatch?outcome[]=late', 'outcome'],
    ['/operations/reports/dispatch?outcome=lost', 'outcome'],
    ['/operations/reports/dispatch?page[]=2', 'page'],
    ['/operations/reports/dispatch?page=0', 'page'],
    ['/operations/reports/operators?page=two', 'page'],
    ['/operations/reports/utilization?scope[]=fleet', 'scope'],
    ['/operations/reports/utilization?scope=boats', 'scope'],
    ['/operations/reports/utilization?sort[]=lowest', 'sort'],
]);

it('starts and ends a period at midnight in Manila', function (): void {
    $period = ReportPeriod::fromDates('2026-10-19', '2026-10-25');

    expect($period->startUtc()->toDateTimeString())->toBe('2026-10-18 16:00:00')
        ->and($period->endUtc()->toDateTimeString())->toBe('2026-10-25 16:00:00')
        ->and($period->previous()->toArray())->toMatchArray(['from' => '2026-10-12', 'to' => '2026-10-18'])
        ->and(ReportPeriod::fromDates('2026-12-28', '2027-01-03')->label())->toBe('Dec 28, 2026 – Jan 3, 2027');
});

it('narrows the history lists behind a report to the same days', function (): void {
    $asset = ReportFixtures::asset('CRN-1');
    foreach ([[null, '2026-10-18 23:30'], [null, '2026-10-19 00:30'], ['2026-10-25 23:30', '2026-09-01 08:00'], ['2026-10-26 00:30', '2026-10-20 08:00']] as [$scheduled, $created]) {
        MaintenanceWorkOrder::query()->create([
            'operational_asset_id' => $asset->id, 'status' => 'pending', 'defect' => 'Hoist', 'scheduled_at' => $scheduled === null ? null : ReportFixtures::at($scheduled),
        ])->forceFill(['created_at' => ReportFixtures::at($created)])->saveQuietly();
    }
    $this->actingAs($this->manager);

    $this->getJson('/operations/maintenance-history?from=2026-10-19&to=2026-10-25')->assertOk()->assertJsonPath('meta.total', 2);
    expect(ReportFixtures::exportRows($this->manager, ReportExportType::MaintenanceLogs, ['date_from' => '2026-10-19', 'date_to' => '2026-10-25']))->toHaveCount(2);
    foreach (['maintenance-history', 'inspection-history', 'dvir-history', 'hos-shifts'] as $list) {
        $this->getJson("/operations/{$list}?from[]=2026-10-19&to=2026-10-25")->assertUnprocessable();
        $this->getJson("/operations/{$list}?from=2026-10-19")->assertUnprocessable();
        $this->getJson("/operations/{$list}?days=7")->assertOk();
    }
});
