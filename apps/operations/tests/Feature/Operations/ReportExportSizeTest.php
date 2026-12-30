<?php

declare(strict_types=1);

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Platform\Reporting\Jobs\GenerateReportExportJob;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Exceptions\TrackingServiceUnavailableException;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Platform\Tracking\Services\DatabaseTrackingClient;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Queue;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-24 12:00'));
    Queue::fake();
    $this->admin = ReportFixtures::user(RoleName::SystemAdministrator, 'Sam Admin');
    AuditEvent::query()->delete();
});

afterEach(fn () => Carbon::setTestNow());

function auditRows(int $count): void
{
    foreach (array_chunk(range(1, $count), 100) as $numbers) {
        AuditEvent::query()->insert(array_map(static fn (int $number): array => [
            'action' => 'test.event', 'subject_type' => 'user', 'subject_id' => 1, 'request_id' => "r-{$number}",
            'occurred_at' => ReportFixtures::at('2026-10-20 08:00'),
        ], $numbers));
    }
}

const AUDIT_EXPORT = ['export_type' => 'system_audit', 'date_from' => '2026-10-20', 'date_to' => '2026-10-20'];

it('counts the rows of an export before it is requested', function (int $rows, array $ok): void {
    auditRows($rows);

    $response = $this->actingAs($this->admin)->getJson('/operations/reports/exports/estimate?'.http_build_query(AUDIT_EXPORT))->assertOk();

    expect($response->json())->toMatchArray(['rows' => $rows, 'limit' => ['csv' => 10000, 'pdf' => 1000], 'ok' => $ok, 'date_basis' => 'Time of the event'])
        ->and($response->json('message.csv') === null)->toBe($ok['csv'])
        ->and($response->json('message.pdf') === null)->toBe($ok['pdf']);
})->with([
    'one' => [1, ['csv' => true, 'pdf' => true]],
    'the PDF limit' => [1000, ['csv' => true, 'pdf' => true]],
    'one more' => [1001, ['csv' => true, 'pdf' => false]],
]);

it('refuses a PDF that is too large and suggests CSV or fewer days', function (): void {
    auditRows(1001);
    $this->actingAs($this->admin);

    $this->post('/operations/reports/exports', [...AUDIT_EXPORT, 'format' => 'pdf'])
        ->assertSessionHasErrors(['format' => 'This report has 1,001 rows. A PDF holds at most 1,000. Choose CSV or a shorter range.']);
    expect(ReportExport::query()->count())->toBe(0);
    Queue::assertNothingPushed();

    $this->post('/operations/reports/exports', [...AUDIT_EXPORT, 'format' => 'csv'])->assertSessionHasNoErrors();
    Queue::assertPushed(GenerateReportExportJob::class, 1);
});

it('refuses a CSV above ten thousand rows', function (): void {
    auditRows(10001);

    $this->actingAs($this->admin)->post('/operations/reports/exports', [...AUDIT_EXPORT, 'format' => 'csv'])
        ->assertSessionHasErrors(['format' => 'This report has more than 10,000 rows, the most a file can hold. Choose a shorter range.']);
    expect(ReportExport::query()->count())->toBe(0);
});

it('refuses filters it cannot use', function (array $input, string $field): void {
    $this->actingAs($this->admin);
    $this->getJson('/operations/reports/exports/estimate?'.http_build_query($input))->assertUnprocessable()->assertJsonValidationErrors($field);
    $this->postJson('/operations/reports/exports', [...$input, 'format' => 'csv'])->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    'no type' => [['date_from' => '2026-10-20'], 'export_type'],
    'type list' => [['export_type' => ['system_audit']], 'export_type'],
    'day list' => [['export_type' => 'system_audit', 'date_from' => ['2026-10-20']], 'date_from'],
    'loose date' => [['export_type' => 'system_audit', 'date_from' => 'last monday'], 'date_from'],
    'one day of a period' => [['export_type' => 'utilization', 'date_from' => '2026-10-20'], 'date_to'],
    '367 days of a period' => [['export_type' => 'dispatch_outcomes', 'date_from' => '2025-10-25', 'date_to' => '2026-10-26'], 'date_to'],
    'outcome' => [['export_type' => 'dispatch_outcomes', 'outcome' => ['late']], 'outcome'],
    'scope' => [['export_type' => 'inspections', 'scope' => 'cranes'], 'scope'],
    'operator' => [['export_type' => 'duty_hours', 'operator_id' => ['1']], 'operator_id'],
    'flag' => [['export_type' => 'duty_hours', 'flag' => 'late'], 'flag'],
]);

it('stores only the filters the export uses', function (): void {
    $this->actingAs($this->admin)->post('/operations/reports/exports', [
        'export_type' => 'duty_hours', 'format' => 'csv', 'date_from' => '2026-10-19', 'date_to' => '2026-10-25',
        'operator_id' => $this->admin->id, 'flag' => 'near_limit', 'outcome' => 'late', 'scope' => 'fleet',
    ])->assertSessionHasNoErrors();

    expect(ReportExport::query()->sole()->filters)->toEqual([
        'date_from' => '2026-10-19', 'date_to' => '2026-10-25', 'operator_id' => $this->admin->id, 'flag' => 'near_limit',
    ]);
});

it('still queues the location export when the tracking service cannot be counted', function (): void {
    $client = Mockery::mock(TrackingClientInterface::class);
    $client->shouldReceive('queryLocationHistory')->andThrow(new TrackingServiceUnavailableException('Tracking is down.'));
    $this->app->instance(TrackingClientInterface::class, $client);
    $this->actingAs($this->admin);

    $this->getJson('/operations/reports/exports/estimate?export_type=location_audit')->assertOk()
        ->assertJsonPath('rows', null)->assertJsonPath('ok', ['csv' => true, 'pdf' => true]);
    $this->post('/operations/reports/exports', ['export_type' => 'location_audit', 'format' => 'csv'])->assertSessionHasNoErrors();
    expect(ReportExport::query()->count())->toBe(1);
});

it('reads every page of the location history once', function (): void {
    $this->app->instance(TrackingClientInterface::class, new DatabaseTrackingClient);
    foreach (array_chunk(range(1, 2001), 100) as $numbers) {
        LocationUpdate::query()->insert(array_map(fn (): array => [
            'user_id' => $this->admin->id, 'latitude' => 14.5, 'longitude' => 121.0, 'sharing_enabled' => true,
            'captured_at' => ReportFixtures::at('2026-10-20 08:00'), 'received_at' => ReportFixtures::at('2026-10-20 08:00'),
        ], $numbers));
    }
    $dataset = app(ReportExportCatalog::class)->dataset(ReportExportType::LocationAudit);
    $rows = iterator_to_array($dataset->rows($this->admin, []), false);

    expect($rows)->toHaveCount(2001)
        ->and(array_unique(array_column($rows, 0)))->toHaveCount(2001)
        ->and($dataset->count($this->admin, []))->toBe(2001);
});
