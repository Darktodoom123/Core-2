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
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function createReportUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function createReportJob(User $creator): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'DSP-REP-'.rand(100, 999),
        'client' => 'Report Test Client',
        'title' => 'Job Report Test',
        'site' => 'Site R',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHour(),
        'scheduled_end' => now()->addHours(2),
        'created_by' => $creator->id,
        'version' => 1,
    ]);
}

it('allows assigned worker to submit job report and records audit history', function (): void {
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $driver->id,
        'active_from' => now()->subHour(),
    ]);

    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'started_at' => now()->subHour()->toIso8601String(),
            'ended_at' => now()->toIso8601String(),
            'work_summary' => 'Completed hauling transport safely.',
            'remarks' => 'All quiet on site.',
        ])
        ->assertCreated();

    $report = JobReport::query()->first();
    expect($report)->not()->toBeNull()
        ->and($report->dispatch_job_id)->toBe($job->id)
        ->and($report->author_id)->toBe($driver->id)
        ->and($report->status)->toBe(JobReportStatus::Submitted)
        ->and($report->work_summary)->toBe('Completed hauling transport safely.');

    expect(AuditEvent::query()->where('action', 'job_report.submitted')->exists())->toBeTrue();
});

it('allows manager to review and approve job report but prevents author self-approval', function (): void {
    $manager = createReportUser(RoleName::OperationsManager);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'started_at' => now()->subHour(),
        'ended_at' => now(),
        'work_summary' => 'Finished work',
        'status' => JobReportStatus::Submitted,
        'submitted_at' => now(),
    ]);

    // Author cannot approve own report
    $this->actingAs($driver, 'web')
        ->post("/operations/job-reports/{$report->id}/review", [
            'status' => 'approved',
        ])
        ->assertStatus(403);

    // Manager can approve report
    $this->actingAs($manager, 'web')
        ->post("/operations/job-reports/{$report->id}/review", [
            'status' => 'approved',
        ])
        ->assertRedirect('/');

    $report->refresh();
    expect($report->status)->toBe(JobReportStatus::Approved);
    expect(AuditEvent::query()->where('action', 'job_report.reviewed')->exists())->toBeTrue();
});

it('requires a reason when rejecting a job report', function (): void {
    $manager = createReportUser(RoleName::OperationsManager);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'started_at' => now()->subHour(),
        'ended_at' => now(),
        'work_summary' => 'Partial work done',
        'status' => JobReportStatus::Submitted,
        'submitted_at' => now(),
    ]);

    // Missing reason should fail validation
    $this->actingAs($manager, 'web')
        ->post("/operations/job-reports/{$report->id}/review", [
            'status' => 'rejected',
        ])
        ->assertSessionHasErrors(['reason']);

    // Providing reason succeeds
    $this->actingAs($manager, 'web')
        ->post("/operations/job-reports/{$report->id}/review", [
            'status' => 'rejected',
            'reason' => 'Incomplete site photos.',
        ])
        ->assertRedirect('/');

    $report->refresh();
    expect($report->status)->toBe(JobReportStatus::Rejected)
        ->and($report->remarks)->toContain('Review Note: Incomplete site photos.');
});

it('allows operations manager to review and approve job reports but forbids field workers', function (): void {
    $manager = createReportUser(RoleName::OperationsManager);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($manager);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'started_at' => now()->subHour(),
        'ended_at' => now(),
        'work_summary' => 'Driver field report',
        'status' => JobReportStatus::Submitted,
        'submitted_at' => now(),
    ]);

    // Operations Manager can view and review the report
    $this->actingAs($manager, 'web')
        ->getJson('/operations/job-reports')
        ->assertOk()
        ->assertJsonFragment(['work_summary' => 'Driver field report']);

    expect(Gate::forUser($manager)->allows('review', $report))->toBeTrue()
        ->and(Gate::forUser($driver)->allows('review', $report))->toBeFalse();

    // Driver is forbidden from reviewing/approving the report
    $this->actingAs($driver, 'web')
        ->post("/operations/job-reports/{$report->id}/review", [
            'status' => 'approved',
        ])
        ->assertStatus(403);

    expect(OperationsWorkspaceViewModel::capabilities($manager)['review_job_report'])->toBeTrue()
        ->and(OperationsWorkspaceViewModel::capabilities($driver)['review_job_report'])->toBeFalse();
});

it('gives crane operators no web navigation and takes their job reports from the field app', function (): void {
    $operator = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($operator);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $operator->id,
        'active_from' => now()->subHour(),
    ]);

    // Operators have no web workspace navigation
    expect(OperationsWorkspaceViewModel::navigation($operator))->toBe([]);

    // Crane operator submits the report from the field app
    actingAsFieldApp($operator)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'started_at' => now()->subHour()->toIso8601String(),
            'ended_at' => now()->toIso8601String(),
            'work_summary' => 'Operator field inspection and lift completed.',
            'remarks' => 'Hydraulic pressure test passed.',
        ])
        ->assertCreated();

    $report = JobReport::query()->where('author_id', $operator->id)->first();
    expect($report)->not()->toBeNull()
        ->and($report->dispatch_job_id)->toBe($job->id)
        ->and($report->status)->toBe(JobReportStatus::Submitted);
});

it('leaves job report review to operations managers, not system administrators', function (): void {
    $admin = createReportUser(RoleName::SystemAdministrator);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'started_at' => now()->subHour(),
        'ended_at' => now(),
        'work_summary' => 'Finished work',
        'status' => JobReportStatus::Submitted,
        'submitted_at' => now(),
    ]);

    $this->actingAs($admin, 'web')
        ->post("/operations/job-reports/{$report->id}/review", ['status' => 'approved'])
        ->assertForbidden();

    expect($report->refresh()->status)->toBe(JobReportStatus::Submitted)
        ->and(AuditEvent::query()->where('action', 'job_report.reviewed')->exists())->toBeFalse()
        // Administrators keep read access for oversight.
        ->and($admin->can('view', $report))->toBeTrue();

    $this->actingAs($admin, 'web')->get('/?view=reports')
        ->assertInertia(fn ($page) => $page->where('capabilities.review_job_report', false));
});

it('keeps job reports out of the administrator workspace', function (): void {
    $admin = createReportUser(RoleName::SystemAdministrator);
    $manager = createReportUser(RoleName::OperationsManager);

    $this->actingAs($admin, 'web')->get('/?view=reports')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('navigation', fn ($navigation): bool => ! collect($navigation)->contains('id', 'reports'))
            ->where('initial_section', 'overview'));

    $this->actingAs($manager, 'web')->get('/?view=reports')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('navigation', fn ($navigation): bool => collect($navigation)->contains('id', 'reports')));
});

it('does not let administrators file job reports', function (): void {
    $admin = createReportUser(RoleName::SystemAdministrator);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    actingAsFieldApp($admin)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'started_at' => now()->subHour()->toIso8601String(),
            'ended_at' => now()->toIso8601String(),
            'work_summary' => 'Filed by an administrator.',
        ])
        ->assertForbidden();

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'started_at' => now()->subHour(),
        'ended_at' => now(),
        'work_summary' => 'Needs rework',
        'status' => JobReportStatus::Rejected,
        'submitted_at' => now(),
    ]);

    expect(JobReport::query()->count())->toBe(1);
});

it('lists the administrator\'s own exports on the audit trail', function (): void {
    $admin = createReportUser(RoleName::SystemAdministrator);

    $this->actingAs($admin, 'web')->get('/?view=audit')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('initial_section', 'audit')
            ->loadDeferredProps('workspace-audit', fn ($section) => $section->has('reportExports')));
});
