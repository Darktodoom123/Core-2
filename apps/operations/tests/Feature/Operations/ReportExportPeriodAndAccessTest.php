<?php

declare(strict_types=1);

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Actions\CreateReportExportAction;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Jobs\GenerateReportExportJob;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\ViewModels\ReportingWorkspaceViewModel;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Platform\Tracking\Services\DatabaseTrackingClient;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Spatie\Permission\Models\Role;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('private');
    Storage::fake('r2-private');
    // Sunday, one minute before the next Manila week.
    Carbon::setTestNow(ReportFixtures::at('2026-12-27 23:59'));
    Queue::fake();
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
    $this->admin = ReportFixtures::user(RoleName::SystemAdministrator, 'Sam Admin');
});

afterEach(fn () => Carbon::setTestNow());

function exportCsv(ReportExport $export): string
{
    app()->call([new GenerateReportExportJob($export->id), 'handle']);
    $path = (string) $export->fresh()?->file_path;

    return (string) (Storage::disk('private')->exists($path) ? Storage::disk('private') : Storage::disk('r2-private'))->get($path);
}

function completedExport(User $owner, ReportExportType $type): ReportExport
{
    Storage::disk('private')->put('exports/done.csv', "Header\nValue");
    Storage::disk('r2-private')->put('exports/done.csv', "Header\nValue");

    return ReportExport::query()->create([
        'user_id' => $owner->id, 'export_type' => $type, 'format' => 'csv', 'status' => ReportExportStatus::Completed,
        'file_path' => 'exports/done.csv', 'download_expires_at' => now()->addHour(), 'expires_at' => now()->addHour(),
    ]);
}

function downloadExport(ReportExport $export): string
{
    return URL::temporarySignedRoute('operations.exports.download', now()->addHour(), ['export' => $export->id], absolute: false);
}

it('makes a period file of the week it was asked in, also when it runs or is retried after midnight', function (bool $stored): void {
    ReportFixtures::job($this->manager, 'OLD-WEEK', '2026-12-23 08:00', '2026-12-23 16:00');
    ReportFixtures::job($this->manager, 'NEW-WEEK', '2026-12-28 08:00', '2026-12-28 16:00');
    $export = app(CreateReportExportAction::class)->execute($this->manager, ReportExportType::DispatchOutcomes, 'csv');

    expect($export->filters)->toEqual(['date_from' => '2026-12-21', 'date_to' => '2026-12-27']);
    if (! $stored) {
        // Asked for before the days were stored with the request.
        $export->update(['filters' => []]);
    }

    Carbon::setTestNow(ReportFixtures::at('2026-12-28 00:05'));
    $csv = exportCsv($export);

    expect($csv)->toContain('OLD-WEEK')->not->toContain('NEW-WEEK')
        ->and($export->fresh()?->periodLabel())->toBe('Dec 21 – Dec 27, 2026')
        ->and(ReportingWorkspaceViewModel::reportExports(ReportExport::query()->get(), $this->manager)[0]['period_label'])->toBe('Dec 21 – Dec 27, 2026');
})->with(['days stored' => true, 'older request without days' => false]);

it('leaves a plain log without days unbounded', function (): void {
    $export = app(CreateReportExportAction::class)->execute($this->manager, ReportExportType::Dispatches, 'csv');

    expect($export->filters)->toBe([])->and($export->periodLabel())->toBe('All dates');
});

it('refuses the download once the permission for its data is gone', function (ReportExportType $type, PermissionName $permission): void {
    $export = completedExport($this->manager, $type);
    $url = downloadExport($export);
    $this->actingAs($this->manager)->get($url)->assertOk();

    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo($permission->value);
    $owner = User::query()->findOrFail($this->manager->id);

    expect($owner->can(PermissionName::ReportsExport->value))->toBeTrue();
    $this->actingAs($owner)->get($url)->assertForbidden();
    expect(ReportingWorkspaceViewModel::reportExports(ReportExport::query()->get(), $owner)[0])
        ->toMatchArray(['can_download' => false, 'download_url' => null]);
})->with([
    'SOS' => [ReportExportType::SosIncidents, PermissionName::SosView],
    'locations' => [ReportExportType::LocationAudit, PermissionName::TrackingViewAll],
]);

it('still lets an administrator download the file of someone else', function (ReportExportType $type): void {
    $this->actingAs($this->admin)->get(downloadExport(completedExport($this->manager, $type)))->assertOk();
})->with(ReportExportType::cases());

it('prints audit and location times in Manila time and says so in the header', function (): void {
    $this->app->instance(TrackingClientInterface::class, new DatabaseTrackingClient);
    AuditEvent::query()->delete();
    AuditEvent::query()->insert([
        'action' => 'test.event', 'subject_type' => 'user', 'subject_id' => 1, 'request_id' => 'r-1', 'occurred_at' => ReportFixtures::at('2026-12-21 07:00'),
    ]);
    LocationUpdate::query()->create([
        'user_id' => $this->admin->id, 'latitude' => 14.5, 'longitude' => 121.0, 'sharing_enabled' => true,
        'captured_at' => ReportFixtures::at('2026-12-21 07:00'), 'received_at' => ReportFixtures::at('2026-12-21 07:01'),
    ]);
    $days = ['date_from' => '2026-12-21', 'date_to' => '2026-12-21'];

    expect(ReportFixtures::exportRows($this->admin, ReportExportType::SystemAudit, $days)[0])
        ->toMatchArray(['Occurred At (Manila)' => '2026-12-21T07:00:00+08:00'])
        ->and(ReportFixtures::exportRows($this->admin, ReportExportType::LocationAudit, $days)[0])
        ->toMatchArray(['Captured At (Manila)' => '2026-12-21T07:00:00+08:00', 'Received At (Manila)' => '2026-12-21T07:01:00+08:00']);
});

it('limits how often the size is counted, more strictly for locations, without using up the requests for files', function (): void {
    $this->app->instance(TrackingClientInterface::class, new DatabaseTrackingClient);
    $this->actingAs($this->admin);
    $estimate = fn (string $type) => $this->getJson("/operations/reports/exports/estimate?export_type={$type}");

    foreach (range(1, 10) as $ignored) {
        $estimate('location_audit')->assertOk();
    }
    $estimate('location_audit')->assertTooManyRequests();
    $estimate('system_audit')->assertOk();

    $this->post('/operations/reports/exports', ['export_type' => 'location_audit', 'format' => 'csv'])->assertSessionHasNoErrors()->assertRedirect();
    expect(ReportExport::query()->count())->toBe(1);
});

it('names the file that was asked for, also when it was already being made', function (): void {
    $this->actingAs($this->manager);
    $ask = fn (array $filters) => $this->post('/operations/reports/exports', ['export_type' => 'dispatch_outcomes', 'format' => 'csv', ...$filters])
        ->assertSessionHasNoErrors();

    $ask(['outcome' => 'late']);
    $first = ReportExport::query()->sole();
    expect(session('flash.report_export_id'))->toBe($first->id);

    $ask([]);
    expect(session('flash.report_export_id'))->not->toBe($first->id);

    $ask(['outcome' => 'late']);
    expect(session('flash.report_export_id'))->toBe($first->id);
});
