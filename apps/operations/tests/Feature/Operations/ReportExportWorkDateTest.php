<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Platform\Tracking\Services\DatabaseTrackingClient;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(Carbon::parse('2026-10-20 12:00', 'Asia/Manila')->utc());
    $this->manager = User::factory()->create(['name' => 'Maria Manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

afterEach(fn () => Carbon::setTestNow());

function workDateManila(string $time): Carbon
{
    return Carbon::parse($time, 'Asia/Manila')->utc();
}

function workDateJob(User $by, string $reference, ?string $start): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Metro Rail', 'title' => "Lift {$reference}", 'site' => 'Pier 4',
        'status' => DispatchStatus::Completed, 'priority' => DispatchPriority::Routine,
        'scheduled_start' => $start === null ? null : workDateManila($start),
        'scheduled_end' => $start === null ? null : workDateManila($start)->addHours(8),
        'created_by' => $by->id,
    ]);
}

/** @return list<array<string, mixed>> rows keyed by header */
function workDateRows(User $user, ReportExportType $type, string $from, string $to): array
{
    $dataset = app(ReportExportCatalog::class)->dataset($type);

    return array_map(
        static fn (array $row): array => array_combine($dataset->headers(), $row),
        iterator_to_array($dataset->rows($user, ['date_from' => $from, 'date_to' => $to]), false),
    );
}

it('filters dispatches by the scheduled Manila day, not the day they were typed in', function (): void {
    workDateJob($this->manager, 'DAY-BEFORE', '2026-10-04 23:30');
    workDateJob($this->manager, 'FIRST', '2026-10-05 00:30');
    workDateJob($this->manager, 'LAST', '2026-10-11 23:30');
    workDateJob($this->manager, 'DAY-AFTER', '2026-10-12 00:30');

    $rows = workDateRows($this->manager, ReportExportType::Dispatches, '2026-10-05', '2026-10-11');

    expect(array_column($rows, 'Reference Number'))->toBe(['FIRST', 'LAST'])
        ->and(workDateRows($this->manager, ReportExportType::Dispatches, '2026-10-20', '2026-10-20'))->toBe([]);
});

it('filters job reports by the day the work started, then the day they were sent', function (ReportExportType $type): void {
    foreach ([
        ['WORKED-LATE', '2026-10-11 23:30', '2026-10-14 08:00'],
        ['WORKED-NEXT-DAY', '2026-10-12 00:30', '2026-10-12 08:00'],
        ['SENT-ONLY', null, '2026-10-05 00:30'],
        ['SENT-DAY-BEFORE', null, '2026-10-04 23:30'],
    ] as [$reference, $startedAt, $submittedAt]) {
        JobReport::query()->create([
            'dispatch_job_id' => workDateJob($this->manager, $reference, '2026-10-01 08:00')->id,
            'author_id' => $this->manager->id,
            'work_summary' => 'Set two girders',
            'started_at' => $startedAt === null ? null : workDateManila($startedAt),
            'submitted_at' => workDateManila($submittedAt),
        ]);
    }

    $rows = workDateRows($this->manager, $type, '2026-10-05', '2026-10-11');

    expect(array_column($rows, 'Dispatch Reference'))->toEqualCanonicalizing(['WORKED-LATE', 'SENT-ONLY']);
})->with([ReportExportType::DailyAccomplishment, ReportExportType::JobReports]);

it('filters maintenance by the scheduled day, then the day it was opened, and names the unit', function (): void {
    $asset = OperationalAsset::query()->create(['code' => 'CRN-77', 'name' => '70T Crane', 'kind' => 'crane', 'status' => AssetStatus::Available]);
    foreach ([
        ['scheduled inside', '2026-10-11 23:30', '2026-09-01 08:00'],
        ['scheduled after', '2026-10-12 00:30', '2026-10-06 08:00'],
        ['opened inside', null, '2026-10-05 00:30'],
        ['opened before', null, '2026-10-04 23:30'],
    ] as [$defect, $scheduledAt, $createdAt]) {
        $order = MaintenanceWorkOrder::query()->create([
            'operational_asset_id' => $asset->id, 'status' => 'pending', 'defect' => $defect,
            'scheduled_at' => $scheduledAt === null ? null : workDateManila($scheduledAt),
        ]);
        $order->forceFill(['created_at' => workDateManila($createdAt)])->saveQuietly();
    }

    $rows = workDateRows($this->manager, ReportExportType::MaintenanceLogs, '2026-10-05', '2026-10-11');

    expect(array_column($rows, 'Defect'))->toBe(['scheduled inside', 'opened inside'])
        ->and($rows[0]['Asset Code'])->toBe('CRN-77')
        ->and($rows[0]['Asset Name'])->toBe('70T Crane');
});

it('keeps the whole last Manila day in the location audit', function (): void {
    $this->app->instance(TrackingClientInterface::class, new DatabaseTrackingClient);
    foreach (['2026-10-04 23:30', '2026-10-05 00:30', '2026-10-11 09:00', '2026-10-11 23:30', '2026-10-12 00:30'] as $index => $time) {
        LocationUpdate::query()->create([
            'user_id' => $this->manager->id, 'latitude' => 14.5, 'longitude' => 121.0, 'sharing_enabled' => true,
            'captured_at' => workDateManila($time), 'received_at' => workDateManila($time),
        ]);
    }

    $rows = workDateRows($this->manager, ReportExportType::LocationAudit, '2026-10-05', '2026-10-11');

    expect($rows)->toHaveCount(3)
        ->and(array_keys($rows[0]))->not->toContain('Latitude');
});
