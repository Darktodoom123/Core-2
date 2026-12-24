<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchCompletionNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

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
        'reference' => 'DSP-REP-'.uniqid(),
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

function assignReportCrew(DispatchJob $job, User $worker, string $type = 'driver'): void
{
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => $type,
        'assigned_by' => $worker->id,
        'active_from' => now()->subHour(),
    ]);
}

it('saves the completion record from the field app and records audit history', function (): void {
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);

    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Completed hauling transport safely.',
            'remarks' => 'All quiet on site.',
            'signer_name' => 'Engr. Cruz',
            'signer_role' => 'Site engineer',
            'signed_at' => now()->toIso8601String(),
        ])
        ->assertCreated()
        ->assertJsonMissingPath('data.status');

    $report = JobReport::query()->sole();
    expect($report->dispatch_job_id)->toBe($job->id)
        ->and($report->author_id)->toBe($driver->id)
        ->and($report->work_summary)->toBe('Completed hauling transport safely.')
        ->and($report->signer_name)->toBe('Engr. Cruz')
        ->and($report->submitted_at)->not->toBeNull();

    $audit = AuditEvent::query()->where('action', 'job_report.submitted')->sole();
    expect($audit->after['dispatch_job_id'])->toBe($job->id);
});

it('updates the one record when the same job sends it again', function (): void {
    Queue::fake();
    createReportUser(RoleName::OperationsManager);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);

    $send = fn (array $fields) => actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', ['dispatch_job_id' => $job->id, ...$fields])
        ->assertCreated();

    $first = $send(['work_summary' => 'First pass.', 'remarks' => 'Kept on update.'])->json('data.id');
    $second = $send(['work_summary' => 'Corrected summary.'])->json('data.id');

    $report = JobReport::query()->sole();
    expect($second)->toBe($first)
        ->and($report->work_summary)->toBe('Corrected summary.')
        ->and($report->remarks)->toBe('Kept on update.')
        ->and(AuditEvent::query()->where('action', 'job_report.updated')->count())->toBe(1);

    // Managers hear about the record once, not on every correction.
    Queue::assertPushed(
        SendQueuedNotificationJob::class,
        fn (SendQueuedNotificationJob $job): bool => $job->notification instanceof DispatchCompletionNotification,
    );
    Queue::assertPushedTimes(SendQueuedNotificationJob::class, 1);
});

it('refuses a draft instead of publishing it as the final record', function (): void {
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);

    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Draft notes.',
            'is_draft' => true,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('is_draft');

    expect(JobReport::query()->exists())->toBeFalse();
});

it('refuses a completion record from someone not assigned to the job', function (): void {
    $assigned = createReportUser(RoleName::CraneOperator);
    $stranger = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($assigned);
    assignReportCrew($job, $assigned);

    actingAsFieldApp($stranger)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Not my job.',
        ])
        ->assertForbidden();

    expect(JobReport::query()->exists())->toBeFalse();
});

it('has no review step for completion records', function (): void {
    $manager = createReportUser(RoleName::OperationsManager);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'work_summary' => 'Finished work',
        'submitted_at' => now(),
    ]);

    $this->actingAs($manager, 'web')
        ->post("/operations/job-reports/{$report->id}/review", ['status' => 'approved'])
        ->assertNotFound();

    // The record never decides the job's status.
    expect($job->refresh()->status)->toBe(DispatchStatus::Working)
        ->and(OperationsWorkspaceViewModel::capabilities($manager))->not->toHaveKey('review_job_report');
});

it('lets operations managers list completion records and open asset reports', function (): void {
    $manager = createReportUser(RoleName::OperationsManager);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($manager);

    JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $driver->id,
        'work_summary' => 'Driver field report',
        'submitted_at' => now(),
    ]);

    $this->actingAs($manager, 'web')
        ->getJson('/operations/job-reports')
        ->assertOk()
        ->assertJsonFragment(['work_summary' => 'Driver field report']);

    expect(OperationsWorkspaceViewModel::capabilities($manager)['view_asset_reports'])->toBeTrue()
        ->and(OperationsWorkspaceViewModel::capabilities($driver)['view_asset_reports'])->toBeFalse();
});

it('gives crane operators no web navigation and takes their completion records from the field app', function (): void {
    $operator = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($operator);
    assignReportCrew($job, $operator, 'crane_operator');

    expect(OperationsWorkspaceViewModel::navigation($operator))->toBe([]);

    actingAsFieldApp($operator)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Operator field inspection and lift completed.',
            'remarks' => 'Hydraulic pressure test passed.',
        ])
        ->assertCreated();

    expect(JobReport::query()->where('author_id', $operator->id)->sole()->dispatch_job_id)->toBe($job->id);
});

it('keeps completion records out of the administrator workspace', function (): void {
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

it('does not let administrators file completion records', function (): void {
    $admin = createReportUser(RoleName::SystemAdministrator);
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);

    actingAsFieldApp($admin)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Filed by an administrator.',
        ])
        ->assertForbidden();

    expect(JobReport::query()->exists())->toBeFalse();
});

it('lists the administrator\'s own exports on the audit trail', function (): void {
    $admin = createReportUser(RoleName::SystemAdministrator);

    $this->actingAs($admin, 'web')->get('/?view=audit')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('initial_section', 'audit')
            ->loadDeferredProps('workspace-audit', fn ($section) => $section->has('reportExports')));
});

it('answers a command sent twice with the first result and changes nothing', function (): void {
    Queue::fake();
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);
    $commandId = (string) Str::uuid();
    $payload = ['dispatch_job_id' => $job->id, 'work_summary' => 'Lift done.', 'recorded_at' => now()->subMinute()->toIso8601String()];

    $first = actingAsFieldApp($driver)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/job-reports', [...$payload, 'command_id' => $commandId])
        ->assertCreated();
    $second = actingAsFieldApp($driver)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/job-reports', [...$payload, 'command_id' => $commandId])
        ->assertCreated();

    expect($second->json('data.id'))->toBe($first->json('data.id'))
        ->and(AuditEvent::query()->where('action', 'job_report.submitted')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'job_report.updated')->exists())->toBeFalse();
});

it('does not let an older version replayed late overwrite a newer one', function (): void {
    Queue::fake();
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);

    $send = fn (string $summary, string $recordedAt) => actingAsFieldApp($driver)->postJson('/api/v1/job-reports', [
        'dispatch_job_id' => $job->id,
        'work_summary' => $summary,
        'recorded_at' => $recordedAt,
        'command_id' => (string) Str::uuid(),
    ]);

    $send('Corrected summary.', now()->subMinutes(5)->toIso8601String())->assertCreated();
    $send('Old offline summary.', now()->subHour()->toIso8601String())
        ->assertOk()
        ->assertJsonPath('applied', false)
        ->assertJsonPath('data.work_summary', 'Corrected summary.');

    $ignored = AuditEvent::query()->where('action', 'job_report.stale_version_ignored')->sole();
    expect(JobReport::query()->sole()->work_summary)->toBe('Corrected summary.')
        ->and($ignored->after['work_summary'])->toBe('Old offline summary.');

    // A newer version still applies.
    $send('Newest summary.', now()->toIso8601String())->assertCreated()->assertJsonPath('applied', true);
    expect(JobReport::query()->sole()->work_summary)->toBe('Newest summary.');
});

it('does not attach the same file twice when a save is sent again', function (): void {
    Queue::fake();
    Storage::fake((string) config('attachments.disk'));
    Storage::fake('local');
    $driver = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);

    $photo = UploadedFile::fake()->image('site.jpg', 40, 40);
    $bytes = (string) file_get_contents($photo->getRealPath());

    foreach ([1, 2] as $attempt) {
        actingAsFieldApp($driver)
            ->post('/api/v1/job-reports', [
                'dispatch_job_id' => $job->id,
                'work_summary' => "Attempt {$attempt}.",
                'command_id' => (string) Str::uuid(),
                'attachments' => [UploadedFile::fake()->createWithContent('site.jpg', $bytes)],
            ], ['Accept' => 'application/json'])
            ->assertCreated();
    }

    expect(JobReport::query()->sole()->attachments()->count())->toBe(1);
});

it('rejects job report submission for non-working non-completed jobs and enforces meter family normalization', function (): void {
    $driver = createReportUser(RoleName::CraneOperator);
    $draftJob = createReportJob($driver);
    $draftJob->update(['status' => DispatchStatus::Draft]);
    assignReportCrew($draftJob, $driver);

    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $draftJob->id,
            'work_summary' => 'Too early.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('dispatch_job_id');

    // Mixed-family assets: truck (odometer) + crane (hour_meter)
    $job = createReportJob($driver);
    assignReportCrew($job, $driver);
    $truck = OperationalAsset::query()->create([
        'code' => 'TRK-MIX-1',
        'name' => 'Mix Truck',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
        'meter_type' => 'odometer',
        'meter_value' => 1000,
    ]);
    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-MIX-1',
        'name' => 'Mix Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
        'meter_type' => 'hour_meter',
        'meter_value' => 50,
    ]);
    $job->assetAssignments()->create(['operational_asset_id' => $truck->id, 'assignment_type' => 'truck', 'assigned_by' => $driver->id, 'active_from' => now()->subHour()]);
    $job->assetAssignments()->create(['operational_asset_id' => $crane->id, 'assignment_type' => 'crane', 'assigned_by' => $driver->id, 'active_from' => now()->subHour()]);

    // meter_type=none skips all meter updates
    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'ending_meter_value' => 99999,
            'meter_type' => 'none',
            'work_summary' => 'No meter update.',
        ])
        ->assertCreated();
    expect((float) $truck->fresh()->meter_value)->toBe(1000.0)
        ->and((float) $crane->fresh()->meter_value)->toBe(50.0);

    // Omitted meter_type with mixed-family assets skips all updates
    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'ending_meter_value' => 88888,
            'work_summary' => 'Omitted meter type.',
        ])
        ->assertCreated();
    expect((float) $truck->fresh()->meter_value)->toBe(1000.0)
        ->and((float) $crane->fresh()->meter_value)->toBe(50.0);

    // engine_hours matches hour_meter (hours family) and skips odometer (distance family)
    actingAsFieldApp($driver)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'ending_meter_value' => 65,
            'meter_type' => 'engine_hours',
            'work_summary' => 'Hours update only.',
        ])
        ->assertCreated();
    expect((float) $truck->fresh()->meter_value)->toBe(1000.0)
        ->and((float) $crane->fresh()->meter_value)->toBe(65.0);
});

it('allows active non-rejected assigned crew to view coworker job reports and blocks rejected crew', function (): void {
    $author = createReportUser(RoleName::CraneOperator);
    $coworker = createReportUser(RoleName::CraneOperator);
    $rejected = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($author);
    assignReportCrew($job, $author);
    assignReportCrew($job, $coworker, 'crane_operator');
    $job->personnelAssignments()->create([
        'user_id' => $rejected->id,
        'assignment_type' => 'driver',
        'assigned_by' => $author->id,
        'response_status' => AssignmentResponse::Rejected,
        'active_from' => now()->subHour(),
    ]);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $author->id,
        'work_summary' => 'Crew shared summary',
        'submitted_at' => now(),
    ]);

    expect($coworker->can('view', $report))->toBeTrue()
        ->and(JobReport::query()->visibleTo($coworker)->pluck('id')->all())->toContain($report->id)
        ->and($rejected->can('view', $report))->toBeFalse()
        ->and($rejected->can('create', $job))->toBeFalse()
        ->and(JobReport::query()->visibleTo($rejected)->exists())->toBeFalse();
});

it('allows an outgoing relief-handover operator to submit a job report while blocking reassigned operators', function (): void {
    $outgoing = createReportUser(RoleName::CraneOperator);
    $relief = createReportUser(RoleName::CraneOperator);
    $reassigned = createReportUser(RoleName::CraneOperator);
    $job = createReportJob($outgoing);

    $job->personnelAssignments()->create([
        'user_id' => $outgoing->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $outgoing->id,
        'active_from' => now()->subHours(4),
        'active_until' => now()->subMinutes(10),
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $reassigned->id,
        'assignment_type' => 'driver',
        'assigned_by' => $outgoing->id,
        'active_from' => now()->subHours(4),
        'active_until' => now()->subMinutes(10),
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $relief->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $outgoing->id,
        'active_from' => now()->subMinutes(10),
    ]);

    EquipmentHandover::query()->create([
        'dispatch_job_id' => $job->id,
        'outgoing_user_id' => $outgoing->id,
        'relief_user_id' => $relief->id,
        'claimed_by' => $relief->id,
        'asset_code' => 'CRN-HO-1',
        'handover_token_hash' => hash('sha256', 'report-handover-token'),
        'pin_hash' => hash('sha256', '123456'),
        'payload' => [],
        'expires_at' => now()->addHour(),
        'claimed_at' => now()->subMinutes(10),
    ]);

    actingAsFieldApp($reassigned)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Reassigned operator report attempt.',
        ])
        ->assertForbidden();

    actingAsFieldApp($outgoing)
        ->postJson('/api/v1/job-reports', [
            'dispatch_job_id' => $job->id,
            'work_summary' => 'Outgoing shift completion report after handover.',
        ])
        ->assertCreated();
});
