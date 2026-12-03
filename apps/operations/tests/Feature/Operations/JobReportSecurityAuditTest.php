<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\ViewModels\ReportingWorkspaceViewModel;
use App\Platform\Workspace\Queries\WorkspaceJobReportsQuery;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function createSecUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

it('atomically updates assigned asset meter reading from report submission', function (): void {
    $driver = createSecUser(RoleName::CraneOperator);
    $dispatcher = createSecUser(RoleName::OperationsManager);

    $asset = OperationalAsset::query()->create([
        'code' => 'TRK-'.rand(100, 999),
        'name' => 'Heavy Prime Mover',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
        'meter_type' => 'odometer_km',
        'meter_value' => 50000.0,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-MTR-'.rand(100, 999),
        'client' => 'Telemetry Client',
        'title' => 'Asset Telemetry Sync Test',
        'site' => 'Highway Site',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHours(3),
        'scheduled_end' => now()->addHours(1),
        'created_by' => $dispatcher->id,
        'version' => 1,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHours(3),
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHours(3),
    ]);

    // Driver submits report with updated odometer (50125.5 km)
    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'started_at' => now()->subHours(3)->toIso8601String(),
            'ended_at' => now()->toIso8601String(),
            'ending_meter_value' => 50125.5,
            'meter_type' => 'odometer_km',
            'work_summary' => 'Finished inter-facility hauling trip.',
        ])
        ->assertCreated();

    $asset->refresh();
    expect((float) $asset->meter_value)->toBe(50125.5);

    expect(AuditEvent::query()->where('action', 'asset.meter_updated_from_report')->exists())->toBeTrue();
});

it('keeps a meter reading below the asset meter on the record and flags it', function (): void {
    $driver = createSecUser(RoleName::CraneOperator);
    $dispatcher = createSecUser(RoleName::OperationsManager);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-'.uniqid(),
        'name' => 'Mobile crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
        'meter_type' => 'engine_hours',
        'meter_value' => 1200.0,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-LOW-'.uniqid(),
        'client' => 'Telemetry Client',
        'title' => 'Backwards meter',
        'site' => 'Yard',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHours(3),
        'scheduled_end' => now()->addHour(),
        'created_by' => $dispatcher->id,
        'version' => 1,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHours(3),
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHours(3),
    ]);

    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'ending_meter_value' => 1150,
            'meter_type' => 'engine_hours',
            'work_summary' => 'Lift done; meter read from the cab.',
        ])
        ->assertCreated();

    $flag = AuditEvent::query()->where('action', 'job_report.meter_below_current')->sole();

    expect((float) $asset->refresh()->meter_value)->toBe(1200.0)
        ->and(JobReport::query()->sole()->ending_meter_value)->toBe(1150.0)
        ->and($flag->after)->toMatchArray(['asset_id' => $asset->id, 'reported_meter_value' => 1150])
        ->and(AuditEvent::query()->where('action', 'asset.meter_updated_from_report')->exists())->toBeFalse();

    // Workspace view model surfaces meter_flag and meter_flagged=1 query filter finds it.
    $flaggedReports = ReportingWorkspaceViewModel::jobReports(
        app(WorkspaceJobReportsQuery::class)
            ->paginate($dispatcher, ['meter_flagged' => true])
            ->getCollection(),
    );
    expect($flaggedReports)->toHaveCount(1)
        ->and($flaggedReports[0]['meter_flag'])->toMatchArray([
            'asset_id' => $asset->id,
            'asset_code' => $asset->code,
            'reported_meter_value' => 1150.0,
            'current_meter_value' => 1200.0,
        ]);

    // Resubmitting a corrected reading >= current clears meter_flag automatically.
    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'ending_meter_value' => 1215,
            'meter_type' => 'engine_hours',
            'work_summary' => 'Corrected ending meter from cab log.',
        ])
        ->assertCreated();

    $afterCorrection = ReportingWorkspaceViewModel::jobReports(
        app(WorkspaceJobReportsQuery::class)
            ->paginate($dispatcher)
            ->getCollection(),
    );
    expect($afterCorrection[0]['meter_flag'])->toBeNull()
        ->and(app(WorkspaceJobReportsQuery::class)->count($dispatcher, ['meter_flagged' => true]))->toBe(0);
});
