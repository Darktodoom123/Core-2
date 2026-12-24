<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Planning\Models\ProjectAllocation;
use App\Modules\Dispatch\Planning\Models\ProjectPhase;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportCsvWriter;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Jobs\GenerateReportExportJob;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\Support\CsvFormulaGuard;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Carbon\CarbonInterface;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function secPost(User $user, string $uri, array $data = []): TestResponse
{
    app('auth')->forgetGuards();
    $token = $user->createToken('sec-test')->plainTextToken;

    return test()->withToken($token)->postJson($uri, $data);
}

function secGet(User $user, string $uri): TestResponse
{
    app('auth')->forgetGuards();
    $token = $user->createToken('sec-test')->plainTextToken;

    return test()->withToken($token)->getJson($uri);
}

function secUser(?RoleName $role, string $name = 'Test User', bool $active = true): User
{
    /** @var User $user */
    $user = User::factory()->create(['name' => $name, 'is_active' => $active]);
    if ($role !== null) {
        $user->syncRoles([$role->value]);
    }

    return $user;
}

function secAsset(string $code = 'SEC-CRN-1'): OperationalAsset
{
    /** @var OperationalAsset $asset */
    $asset = OperationalAsset::query()->create([
        'code' => $code,
        'name' => 'Security Test Crane '.$code,
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    return $asset;
}

function secJob(User $creator, string $reference = 'DSP-SEC-1', DispatchStatus $status = DispatchStatus::Working): DispatchJob
{
    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Acme',
        'title' => 'Security test lift',
        'site' => 'Pier 1',
        'priority' => DispatchPriority::Routine,
        'status' => $status,
        'version' => 1,
        'created_by' => $creator->id,
    ]);

    return $job;
}

it('requires field-operator permission on handover claim and unit link requests and enforces designated relief_user_id', function (): void {
    $outgoing = secUser(RoleName::CraneOperator, 'Outgoing');
    $designatedRelief = secUser(RoleName::CraneOperator, 'Designated Relief');
    $otherOperator = secUser(RoleName::CraneOperator, 'Other Operator');
    foreach ([$designatedRelief, $otherOperator] as $reliefCandidate) {
        $reliefCandidate->personnelCredentials()->create([
            'kind' => 'operator_certification',
            'credential_number' => 'SEC-OP-'.$reliefCandidate->id,
            'credential_type' => 'TESDA',
            'status' => 'active',
            'issued_at' => now()->subYear(),
            'expires_at' => now()->addYear(),
        ]);
    }
    $manager = secUser(RoleName::OperationsManager, 'Ops Manager');
    $admin = secUser(RoleName::SystemAdministrator, 'Sys Admin');

    $crane = secAsset('HO-SEC-1');
    $job = secJob($outgoing, 'DSP-HO-SEC-1');

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $outgoing->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $outgoing->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $crane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $outgoing->id,
    ]);

    $init = secPost($outgoing, "/api/v1/dispatch-jobs/{$job->id}/handover/initiate", [
        'relief_user_id' => $designatedRelief->id,
    ])->assertOk();

    $pin = (string) $init->json('data.pin');
    expect($pin)->toMatch('/^\d{4}$/');

    foreach ([$manager, $admin, secUser(null, 'No Role')] as $unauthorized) {
        secPost($unauthorized, "/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $pin])->assertForbidden();
        secPost($unauthorized, '/api/v1/equipment-handovers/claim', ['asset_code' => $crane->code, 'pin' => $pin])->assertForbidden();
        secPost($unauthorized, '/api/v1/unit-link', ['operational_asset_id' => $crane->id, 'dispatch_job_id' => $job->id])->assertForbidden();
    }

    // Wrong relief operator cannot claim a designated handover via either endpoint
    secPost($otherOperator, "/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $pin])->assertForbidden();
    secPost($otherOperator, '/api/v1/equipment-handovers/claim', ['asset_code' => $crane->code, 'pin' => $pin])->assertForbidden();

    // Designated relief operator succeeds
    secPost($designatedRelief, '/api/v1/equipment-handovers/claim', ['asset_code' => $crane->code, 'pin' => $pin])->assertOk();
});

it('requires field-operator permission and validates active asset/job assignment on HoS shift endpoints', function (): void {
    $operator = secUser(RoleName::CraneOperator, 'Assigned Op');
    $manager = secUser(RoleName::OperationsManager, 'Ops Manager');
    $admin = secUser(RoleName::SystemAdministrator, 'Sys Admin');
    $assignedAsset = secAsset('HOS-OK-1');
    $otherAsset = secAsset('HOS-BAD-1');
    $assignedJob = secJob($manager, 'DSP-HOS-OK');
    $otherJob = secJob($manager, 'DSP-HOS-BAD');

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $assignedJob->id,
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $assignedJob->id,
        'operational_asset_id' => $assignedAsset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
    ]);

    foreach ([$manager, $admin, secUser(null, 'No Role')] as $unauthorized) {
        secPost($unauthorized, '/api/v1/hos/shifts/start', [])->assertForbidden();
        secPost($unauthorized, '/api/v1/hos/duty-status', ['duty_status' => 'operating'])->assertForbidden();
        secPost($unauthorized, '/api/v1/hos/shifts/certify', ['certification_statement' => 'Accurate duty log.'])->assertForbidden();
    }

    // Unassigned asset or job fails with 422
    secPost($operator, '/api/v1/hos/shifts/start', [
        'operational_asset_id' => $otherAsset->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['operational_asset_id']);

    secPost($operator, '/api/v1/hos/shifts/start', [
        'dispatch_job_id' => $otherJob->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['dispatch_job_id']);

    // Mismatched asset & job (even if user has assigned job, asset belongs to another job) fails 422
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $otherJob->id,
        'operational_asset_id' => $otherAsset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
    ]);
    secPost($operator, '/api/v1/hos/shifts/start', [
        'operational_asset_id' => $otherAsset->id,
        'dispatch_job_id' => $assignedJob->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['operational_asset_id']);

    // Assigned job + asset succeeds, then unassigned duty-status & certify fail 422
    secPost($operator, '/api/v1/hos/shifts/start', [
        'operational_asset_id' => $assignedAsset->id,
        'dispatch_job_id' => $assignedJob->id,
    ])->assertCreated();

    secPost($operator, '/api/v1/hos/duty-status', [
        'duty_status' => 'driving',
        'operational_asset_id' => $otherAsset->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['operational_asset_id']);

    secPost($operator, '/api/v1/hos/shifts/certify', [
        'certification_statement' => 'Certified accurately.',
        'dispatch_job_id' => $otherJob->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['dispatch_job_id']);

    secPost($operator, '/api/v1/hos/shifts/certify', [
        'certification_statement' => 'Certified accurately.',
        'operational_asset_id' => $assignedAsset->id,
        'dispatch_job_id' => $assignedJob->id,
    ])->assertOk();
});

it('allows HoS shift start when operator holds an open UnitLink for the asset', function (): void {
    $operator = secUser(RoleName::CraneOperator, 'Unit Link Op');
    $manager = secUser(RoleName::OperationsManager, 'Manager');
    $crane = secAsset('HOS-LINK-1');
    $job = secJob($manager, 'DSP-HOS-LINK');

    UnitLink::query()->create([
        'operational_asset_id' => $crane->id,
        'user_id' => $operator->id,
        'dispatch_job_id' => $job->id,
        'linked_at' => now(),
    ]);

    secPost($operator, '/api/v1/hos/shifts/start', [
        'operational_asset_id' => $crane->id,
        'dispatch_job_id' => $job->id,
    ])->assertCreated();
});

function secScheduledAssignment(User $operator, User $manager, OperationalAsset $crane, DispatchJob $job, CarbonInterface $activeFrom): void
{
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Accepted,
        'active_from' => $activeFrom,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $crane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
        'active_from' => $activeFrom,
    ]);
}

it('lets an operator start a shift within the early-start window before the scheduled start', function (): void {
    config(['hours_of_service.shift_early_start_minutes' => 180]);
    $operator = secUser(RoleName::CraneOperator, 'Early Op');
    $manager = secUser(RoleName::OperationsManager, 'Manager');
    $crane = secAsset('HOS-EARLY-1');
    $job = secJob($manager, 'DSP-HOS-EARLY', DispatchStatus::Accepted);
    secScheduledAssignment($operator, $manager, $crane, $job, now()->addMinutes(45));

    secPost($operator, '/api/v1/hos/shifts/start', [
        'operational_asset_id' => $crane->id,
        'dispatch_job_id' => $job->id,
    ])->assertCreated();
});

it('rejects a shift start earlier than the early-start window before the scheduled start', function (): void {
    config(['hours_of_service.shift_early_start_minutes' => 180]);
    $operator = secUser(RoleName::CraneOperator, 'Too Early Op');
    $manager = secUser(RoleName::OperationsManager, 'Manager');
    $crane = secAsset('HOS-EARLY-2');
    $job = secJob($manager, 'DSP-HOS-TOO-EARLY', DispatchStatus::Accepted);
    secScheduledAssignment($operator, $manager, $crane, $job, now()->addMinutes(181));

    secPost($operator, '/api/v1/hos/shifts/start', [
        'dispatch_job_id' => $job->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['dispatch_job_id']);

    secPost($operator, '/api/v1/hos/shifts/start', [
        'operational_asset_id' => $crane->id,
    ])->assertUnprocessable()->assertJsonValidationErrors(['operational_asset_id']);
});

it('enforces positive permission scoping on DispatchJobV2Controller index and show/readiness', function (): void {
    $manager = secUser(RoleName::OperationsManager, 'V2 Manager');
    $assignedOp = secUser(RoleName::CraneOperator, 'Assigned Op');
    $otherOp = secUser(RoleName::CraneOperator, 'Unassigned Op');
    $noRole = secUser(null, 'Custom Roleless');
    $inactiveManager = secUser(RoleName::OperationsManager, 'Inactive Manager', active: false);

    $assignedJob = secJob($manager, 'DSP-V2-ASSIGNED', DispatchStatus::Draft);
    $otherJob = secJob($manager, 'DSP-V2-OTHER', DispatchStatus::Draft);

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $assignedJob->id,
        'source_reference' => $assignedJob->reference,
        'legacy_dispatch_job_id' => $assignedJob->id,
        'created_by' => $manager->id,
        'compatibility_state' => 'v2_command',
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $assignedJob->id,
        'status' => DispatchAttemptStatus::Draft,
        'version' => 1,
        'created_by' => $manager->id,
    ]);
    $planVersion = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Approved,
        'snapshot' => ['mandatory_assignments' => []],
        'content_hash' => hash('sha256', 'sec-v2-plan-'.$attempt->id),
        'created_by' => $manager->id,
    ]);
    DispatchAssignmentOffer::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $planVersion->id,
        'workspace_key' => 'operations',
        'user_id' => $assignedOp->id,
        'assignment_type' => 'crane_operator',
        'status' => DispatchAssignmentOfferStatus::Accepted,
        'version' => 1,
    ]);
    $otherHandoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $otherJob->id,
        'source_reference' => $otherJob->reference,
        'legacy_dispatch_job_id' => $otherJob->id,
        'created_by' => $manager->id,
        'compatibility_state' => 'v2_command',
    ]);
    DispatchExecutionAttempt::query()->create([
        'handoff_id' => $otherHandoff->id,
        'workspace_key' => 'operations',
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $otherJob->id,
        'status' => DispatchAttemptStatus::Draft,
        'version' => 1,
        'created_by' => $manager->id,
    ]);

    // DispatchViewAll sees all jobs
    secGet($manager, '/api/v2/dispatch-jobs')->assertOk()->assertJsonCount(2, 'data');
    secGet($manager, "/api/v2/dispatch-jobs/{$otherJob->id}")->assertOk();

    // DispatchViewAssigned sees only assigned/offered jobs, 403 on unassigned job
    secGet($assignedOp, '/api/v2/dispatch-jobs')->assertOk()->assertJsonCount(1, 'data');
    secGet($assignedOp, "/api/v2/dispatch-jobs/{$assignedJob->id}")->assertOk();
    secGet($assignedOp, "/api/v2/dispatch-jobs/{$otherJob->id}")->assertForbidden();
    secGet($assignedOp, "/api/v2/dispatch-jobs/{$otherJob->id}/readiness")->assertForbidden();

    // Unassigned CraneOperator sees empty index and 403 on individual jobs
    secGet($otherOp, '/api/v2/dispatch-jobs')->assertOk()->assertJsonCount(0, 'data');
    secGet($otherOp, "/api/v2/dispatch-jobs/{$assignedJob->id}")->assertForbidden();

    // Non-dispatch / roleless / inactive users receive 403 everywhere
    foreach ([$noRole, $inactiveManager] as $blocked) {
        secGet($blocked, '/api/v2/dispatch-jobs')->assertForbidden();
        secGet($blocked, "/api/v2/dispatch-jobs/{$assignedJob->id}")->assertForbidden();
        secGet($blocked, "/api/v2/dispatch-jobs/{$assignedJob->id}/readiness")->assertForbidden();
    }
});

it('uses explicit fillable lists instead of guarded id on HoS and Project Planning models', function (): void {
    foreach ([
        OperatorShift::class,
        OperatorDutyLog::class,
        ProjectPlan::class,
        ProjectPhase::class,
        ProjectShift::class,
        ProjectAllocation::class,
    ] as $modelClass) {
        $instance = new $modelClass;
        expect($instance->getFillable())->not->toBeEmpty()
            ->and($instance->getFillable())->not->toContain('id');
    }

    $shift = (new OperatorShift)->fill(['id' => 9999, 'remarks' => 'safe']);
    expect($shift->getAttribute('id'))->toBeNull()
        ->and($shift->remarks)->toBe('safe');
});

it('sanitizes CSV formula payloads with leading whitespace and control characters across both writers', function (): void {
    expect(CsvFormulaGuard::sanitize('=1+1'))->toBe("'=1+1")
        ->and(CsvFormulaGuard::sanitize('+cmd'))->toBe("'+cmd")
        ->and(CsvFormulaGuard::sanitize('-1+1'))->toBe("'-1+1")
        ->and(CsvFormulaGuard::sanitize('@SUM(A1)'))->toBe("'@SUM(A1)")
        ->and(CsvFormulaGuard::sanitize('  =HYPERLINK("x")'))->toBe("'  =HYPERLINK(\"x\")")
        ->and(CsvFormulaGuard::sanitize("\t=1"))->toBe("'\t=1")
        ->and(CsvFormulaGuard::sanitize("\r\n+1"))->toBe("'\r\n+1")
        ->and(CsvFormulaGuard::sanitize("\n -cmd"))->toBe("'\n -cmd")
        ->and(CsvFormulaGuard::sanitize("\x00@SUM(1)"))->toBe("'\x00@SUM(1)")
        ->and(CsvFormulaGuard::sanitize("\tplain"))->toBe("'\tplain")
        ->and(CsvFormulaGuard::sanitize("\rplain"))->toBe("'\rplain")
        ->and(CsvFormulaGuard::sanitize("\nplain"))->toBe("'\nplain")
        ->and(CsvFormulaGuard::sanitize(-42.5))->toBe('-42.5')
        ->and(CsvFormulaGuard::sanitize(null))->toBe('')
        ->and(CsvFormulaGuard::sanitize('Normal = text'))->toBe('Normal = text');

    Storage::fake('private');
    config(['filesystems.protected_disk' => 'private']);
    $manager = secUser(RoleName::OperationsManager, 'Export Manager');
    $asset = secAsset('CSV-1');
    $job = secJob($manager, 'DSP-CSV-1');

    JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $manager->id,
        'work_summary' => "   \t=HYPERLINK(\"https://evil.test\")",
    ]);

    $export = ReportExport::query()->create([
        'user_id' => $manager->id,
        'export_type' => ReportExportType::JobReports,
        'format' => 'csv',
        'status' => ReportExportStatus::Queued,
        'expires_at' => now()->addDay(),
    ]);

    GenerateReportExportJob::dispatchSync($export->id);
    $export->refresh();
    expect(Storage::disk('private')->get($export->file_path))->toContain("'   \t=HYPERLINK");

    $writer = new AssetWeeklyReportCsvWriter;
    $weeklyCsv = $writer->write([
        'asset' => ['code' => 'CSV-1', 'name' => 'Crane', 'registration_number' => " \n=cmd", 'baseline_burn_rate' => null],
        'week' => ['start' => '2026-09-21', 'end' => '2026-09-27', 'timezone' => 'Asia/Manila'],
        'generated_at' => '2026-09-27T00:00:00Z',
        'summary' => [
            'jobs' => 1, 'personnel' => 0, 'shifts' => 0, 'on_duty_minutes' => 0, 'operating_minutes' => 0,
            'job_reports' => 0, 'reported_work_minutes' => 0, 'fuel_logs' => 0, 'fuel_litres' => 0,
            'fuel_cost' => null, 'average_burn_rate' => null, 'fuel_anomalies' => 0,
            'inspections' => 0, 'inspections_with_defects' => 0, 'work_orders' => 0,
        ],
        'days' => [],
        'personnel' => [],
        'shifts' => [],
        'fuel' => [],
        'jobs' => [],
        'job_reports' => [],
        'inspections' => [],
        'work_orders' => [],
    ]);
    expect($weeklyCsv)->toContain("' \n=cmd");
});

it('escapes LIKE wildcards in ProjectPlanningController candidates search', function (): void {
    $manager = secUser(RoleName::OperationsManager, 'Plan Manager');
    $literalPercent = secUser(RoleName::CraneOperator, 'Op 100% Ready');
    $normalOp = secUser(RoleName::CraneOperator, 'Normal Operator');

    $plan = ProjectPlan::query()->create([
        'source_reference' => 'SRC-LIKE',
        'name' => 'Plan',
        'client' => 'Client',
        'site' => 'Site',
        'status' => 'draft',
        'version' => 1,
        'created_by' => $manager->id,
    ]);
    $phase = $plan->phases()->create([
        'name' => 'Phase 1',
        'kind' => 'operations',
        'starts_at' => now()->addDay(),
        'ends_at' => now()->addDays(2),
        'coverage' => ['crane_operator' => 1, 'driver' => 0],
    ]);
    $job = secJob($manager, 'DSP-LIKE-1', DispatchStatus::Scheduled);
    $shift = ProjectShift::query()->create([
        'project_phase_id' => $phase->id,
        'dispatch_job_id' => $job->id,
        'version' => 1,
    ]);

    $response = $this->actingAs($manager)
        ->getJson("/operations/project-plans/{$plan->id}/shifts/{$shift->id}/candidates?role=crane_operator&search=%25")
        ->assertOk();

    $ids = collect($response->json('data'))->pluck('id')->all();
    expect($ids)->toBe([$literalPercent->id])
        ->and($ids)->not->toContain($normalOp->id);
});
