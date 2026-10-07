<?php

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\JobReportStatus;
use App\Platform\Reporting\Models\JobReport;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function createDraftReportUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function createDraftReportJob(User $creator): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'DSP-DRAFT-'.rand(100, 999),
        'client' => 'Draft Report Client',
        'title' => 'Job Report Draft Test',
        'site' => 'Site Alpha',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHours(2),
        'scheduled_end' => now()->addHours(2),
        'created_by' => $creator->id,
        'version' => 1,
    ]);
}

it('allows worker to save an in-progress job report as draft', function (): void {
    $driver = createDraftReportUser(RoleName::CraneOperator);
    $job = createDraftReportJob($driver);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $driver->id,
        'active_from' => now()->subHours(2),
    ]);

    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'is_draft' => true,
            'work_summary' => 'Draft notes: inspected vehicle and staged equipment.',
            'ending_meter_value' => 45210.5,
            'meter_type' => 'odometer_km',
        ])
        ->assertCreated();

    $report = JobReport::query()->first();
    expect($report)->not()->toBeNull()
        ->and($report->status)->toBe(JobReportStatus::Draft)
        ->and($report->submitted_at)->toBeNull()
        ->and($report->ending_meter_value)->toBe(45210.5)
        ->and($report->meter_type)->toBe('odometer_km');

    expect(AuditEvent::query()->where('action', 'job_report.draft_saved')->exists())->toBeTrue();
});
