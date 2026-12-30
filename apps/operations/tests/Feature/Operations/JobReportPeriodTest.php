<?php

declare(strict_types=1);

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Platform\Workspace\Queries\WorkspaceJobReportsQuery;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-28 12:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
    // Work start decides the day; without it the time sent, and without that the time created.
    periodReport($this->manager, 'BEFORE', '2026-10-18 23:30', '2026-10-20 08:00', '2026-10-20 08:00');
    periodReport($this->manager, 'FIRST', '2026-10-19 00:30', '2026-10-27 08:00', '2026-10-27 08:00');
    periodReport($this->manager, 'SENT', null, '2026-10-25 23:30', '2026-10-27 08:00');
    periodReport($this->manager, 'CREATED', null, null, '2026-10-22 08:00');
    periodReport($this->manager, 'AFTER', null, '2026-10-26 00:30', '2026-10-22 08:00');
});

afterEach(fn () => Carbon::setTestNow());

function periodReport(User $author, string $reference, ?string $started, ?string $submitted, string $created): void
{
    JobReport::query()->create([
        'dispatch_job_id' => ReportFixtures::job($author, $reference, null)->id, 'author_id' => $author->id, 'work_summary' => "Work {$reference}",
        'started_at' => $started === null ? null : ReportFixtures::at($started),
        'submitted_at' => $submitted === null ? null : ReportFixtures::at($submitted),
    ])->forceFill(['created_at' => ReportFixtures::at($created)])->saveQuietly();
}

it('lists the same reports as the export of the same days', function (string $from, string $to, array $references): void {
    $query = app(WorkspaceJobReportsQuery::class);
    $filters = ['period' => ReportPeriod::fromDates($from, $to)];
    $listed = $query->paginate($this->manager, $filters)->getCollection()->map(fn (JobReport $report): string => $report->job->reference)->all();
    $exported = array_column(
        ReportFixtures::exportRows($this->manager, ReportExportType::JobReports, ['date_from' => $from, 'date_to' => $to]),
        'Dispatch Reference',
    );

    expect($listed)->toEqualCanonicalizing($references)
        ->and($exported)->toEqualCanonicalizing($references)
        ->and($query->count($this->manager, $filters))->toBe(count($references));
})->with([
    'a week' => ['2026-10-19', '2026-10-25', ['FIRST', 'SENT', 'CREATED']],
    'the day before' => ['2026-10-18', '2026-10-18', ['BEFORE']],
    'the day after' => ['2026-10-26', '2026-10-26', ['AFTER']],
]);

it('reads the days from the page address and ignores days it cannot use', function (string $query, int $total): void {
    $this->actingAs($this->manager)->get("/?view=reports&{$query}")->assertOk()
        ->assertInertia(fn (Assert $page) => $page->loadDeferredProps('workspace-reports', fn (Assert $props) => $props
            ->where('jobReports_total', $total)
            ->where('jobReports_pagination.total', $total)
            ->has('jobReports', $total)));
})->with([
    'both days' => ['report_from=2026-10-19&report_to=2026-10-25', 3],
    'with a search' => ['report_from=2026-10-19&report_to=2026-10-25&report_search=SENT', 1],
    'none' => ['', 5],
    'one day only' => ['report_from=2026-10-19', 5],
    'list value' => ['report_from[]=2026-10-19&report_to=2026-10-25', 5],
    'no such day' => ['report_from=2026-02-30&report_to=2026-10-25', 5],
    'turned around' => ['report_from=2026-10-25&report_to=2026-10-19', 5],
    '367 days' => ['report_from=2025-10-25&report_to=2026-10-26', 5],
    'the days under the names every report uses' => ['from=2026-10-19&to=2026-10-25', 3],
    'the completion records report without days: this week' => ['report=jobs', 1],
    'the completion records report with every date' => ['report=jobs&days=all', 5],
    'the completion records report with unusable days: this week' => ['report=jobs&from=2026-10-25&to=2026-10-19', 1],
]);

it('keeps the days when the list is reloaded from another section', function (): void {
    $manifest = public_path('build/manifest.json');
    $props = $this->actingAs($this->manager)->withHeaders([
        'X-Inertia' => 'true',
        'X-Inertia-Version' => file_exists($manifest) ? hash_file('xxh128', $manifest) : '',
        'X-Inertia-Partial-Component' => 'workspace',
        'X-Inertia-Partial-Data' => 'jobReports,jobReports_total,jobReports_pagination',
    ])->get('/operations?view=fleet&report_from=2026-10-19&report_to=2026-10-25')->assertOk()->json('props');

    expect([count($props['jobReports']), $props['jobReports_total'], $props['jobReports_pagination']['total']])->toBe([3, 3, 3]);
});
