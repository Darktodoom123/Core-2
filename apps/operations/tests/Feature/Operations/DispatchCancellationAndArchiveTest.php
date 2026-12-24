<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function createTestUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function createTestJob(User $creator, DispatchStatus $status = DispatchStatus::Draft): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'JOB-'.uniqid(),
        'client' => 'Acme Corporation',
        'title' => 'Structural Crane Support',
        'site' => 'Makati City',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(6),
        'priority' => DispatchPriority::Routine,
        'status' => $status,
        'created_by' => $creator->id,
        'version' => 1,
    ]);
}

it('allows authorized user to cancel a job with a required reason and closes active assignments', function () {
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $driver = createTestUser(RoleName::CraneOperator);
    $asset = OperationalAsset::query()->create([
        'code' => 'TR-99',
        'name' => 'Heavy Hauler',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);

    $job = createTestJob($dispatcher, DispatchStatus::Dispatched);

    $personnelAssignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHour(),
        'active_until' => null,
    ]);

    $assetAssignment = DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'truck',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHour(),
        'active_until' => null,
    ]);

    $response = $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$job->id}/cancel", [
        'reason' => 'Client emergency cancellation request',
        'version' => 1,
    ]);

    $response->assertRedirect("/operations/dispatch-jobs/{$job->id}");
    $response->assertSessionHas('flash.tone', 'warning');

    $job->refresh();
    expect($job->status)->toBe(DispatchStatus::Cancelled)
        ->and($job->cancelled_by)->toBe($dispatcher->id)
        ->and($job->cancellation_reason)->toBe('Client emergency cancellation request')
        ->and($job->version)->toBe(2);

    expect($personnelAssignment->fresh()->active_until)->not->toBeNull()
        ->and($assetAssignment->fresh()->active_until)->not->toBeNull();

    $audit = AuditEvent::query()
        ->where('subject_type', (new DispatchJob)->getMorphClass())
        ->where('subject_id', $job->id)
        ->where('action', 'dispatch.cancelled')
        ->latest('id')
        ->first();

    expect($audit)->not->toBeNull()
        ->and($audit->reason)->toBe('Client emergency cancellation request')
        ->and($audit->actor_id)->toBe($dispatcher->id);
});

it('rejects cancellation without a reason', function () {
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $job = createTestJob($dispatcher, DispatchStatus::Scheduled);

    $response = $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$job->id}/cancel", [
        'reason' => '   ',
        'version' => 1,
    ]);

    $response->assertSessionHasErrors(['reason']);
    expect($job->fresh()->status)->toBe(DispatchStatus::Scheduled);
});

it('prevents cancellation of completed or already cancelled jobs', function () {
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $completedJob = createTestJob($dispatcher, DispatchStatus::Completed);
    $cancelledJob = createTestJob($dispatcher, DispatchStatus::Cancelled);

    $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$completedJob->id}/cancel", [
        'reason' => 'Trying to cancel completed job',
        'version' => 1,
    ])->assertSessionHasErrors(['status']);

    $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$cancelledJob->id}/cancel", [
        'reason' => 'Trying to cancel cancelled job again',
        'version' => 1,
    ])->assertSessionHasErrors(['status']);
});

it('prevents unauthorized user from cancelling a job', function () {
    $driver = createTestUser(RoleName::CraneOperator);
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $job = createTestJob($dispatcher, DispatchStatus::Scheduled);

    $this->actingAs($driver)->post("/operations/dispatch-jobs/{$job->id}/cancel", [
        'reason' => 'Unauthorized driver attempt',
        'version' => 1,
    ])->assertForbidden();
});

it('restricts reopen, archive, and restore to their administrative capabilities', function () {
    $driver = createTestUser(RoleName::CraneOperator);
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $manager = createTestUser(RoleName::OperationsManager);
    $cancelledJob = createTestJob($dispatcher, DispatchStatus::Cancelled);
    $draftJob = createTestJob($dispatcher, DispatchStatus::Draft);

    $this->actingAs($driver)->post("/operations/dispatch-jobs/{$cancelledJob->id}/reopen", [
        'reason' => 'Unauthorized reopen',
        'version' => 1,
    ])->assertForbidden();

    $this->actingAs($manager)->post("/operations/dispatch-jobs/{$draftJob->id}/archive", [
        'reason' => 'Unauthorized archive',
    ])->assertForbidden();

    $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$draftJob->id}/restore", [
        'reason' => 'Unauthorized restore',
    ])->assertForbidden();

    expect($cancelledJob->fresh()->status)->toBe(DispatchStatus::Cancelled)
        ->and($draftJob->fresh()->trashed())->toBeFalse();
});

it('rejects cancellation when the optimistic version is stale', function () {
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $job = createTestJob($dispatcher, DispatchStatus::Draft);

    $response = $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$job->id}/cancel", [
        'reason' => 'Stale attempt',
        'version' => 999,
    ]);

    $response->assertSessionHasErrors(['version']);
    expect($job->fresh()->status)->toBe(DispatchStatus::Draft);
});

it('allows an operations manager to reopen a cancelled job back to draft', function () {
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $manager = createTestUser(RoleName::OperationsManager);

    $job = createTestJob($dispatcher, DispatchStatus::Cancelled);
    $job->update([
        'cancelled_by' => $dispatcher->id,
        'cancellation_reason' => 'Weather warning',
        'version' => 2,
    ]);

    $response = $this->actingAs($manager)->post("/operations/dispatch-jobs/{$job->id}/reopen", [
        'reason' => 'Weather cleared up',
        'version' => 2,
    ]);

    $response->assertRedirect("/operations/dispatch-jobs/{$job->id}");
    $response->assertSessionHas('flash.tone', 'success');

    $job->refresh();
    expect($job->status)->toBe(DispatchStatus::Draft)
        ->and($job->cancelled_by)->toBeNull()
        ->and($job->cancellation_reason)->toBeNull()
        ->and($job->version)->toBe(3);

    $audit = AuditEvent::query()
        ->where('subject_type', (new DispatchJob)->getMorphClass())
        ->where('subject_id', $job->id)
        ->where('action', 'dispatch.reopened')
        ->first();

    expect($audit)->not->toBeNull()
        ->and($audit->actor_id)->toBe($manager->id)
        ->and($audit->reason)->toBe('Weather cleared up');
});

it('prevents reopening jobs that are not cancelled', function () {
    $manager = createTestUser(RoleName::OperationsManager);
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $draftJob = createTestJob($dispatcher, DispatchStatus::Draft);

    $this->actingAs($manager)->post("/operations/dispatch-jobs/{$draftJob->id}/reopen", [
        'reason' => 'Reopening draft',
        'version' => 1,
    ])->assertSessionHasErrors(['status']);
});

it('allows authorized administrative user to archive and restore jobs using soft delete', function () {
    $sysAdmin = createTestUser(RoleName::SystemAdministrator);
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $driver = createTestUser(RoleName::CraneOperator);
    $asset = OperationalAsset::query()->create([
        'code' => 'TR-100',
        'name' => 'Archive Test Truck',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);
    $job = createTestJob($dispatcher, DispatchStatus::Draft);
    $personnelAssignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHour(),
        'active_until' => null,
    ]);
    $assetAssignment = DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'truck',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHour(),
        'active_until' => null,
    ]);

    // Archive
    $response = $this->actingAs($sysAdmin)->post("/operations/dispatch-jobs/{$job->id}/archive", [
        'reason' => 'Archiving obsolete test draft',
    ]);

    $response->assertRedirect('/');
    expect(DispatchJob::query()->where('id', $job->id)->exists())->toBeFalse();
    expect(DispatchJob::withTrashed()->where('id', $job->id)->exists())->toBeTrue();
    expect($personnelAssignment->fresh()->active_until)->not->toBeNull()
        ->and($assetAssignment->fresh()->active_until)->not->toBeNull()
        ->and($job->fresh()->version)->toBe(2);

    $archiveAudit = AuditEvent::query()
        ->where('subject_type', (new DispatchJob)->getMorphClass())
        ->where('subject_id', $job->id)
        ->where('action', 'dispatch.archived')
        ->first();
    expect($archiveAudit)->not->toBeNull();

    // Restore
    $restoreResponse = $this->actingAs($sysAdmin)->post("/operations/dispatch-jobs/{$job->id}/restore", [
        'reason' => 'Restoring mistakenly archived job',
    ]);

    $restoreResponse->assertRedirect("/operations/dispatch-jobs/{$job->id}");
    expect(DispatchJob::query()->where('id', $job->id)->exists())->toBeTrue();
    expect($job->fresh()->version)->toBe(3);

    $restoreAudit = AuditEvent::query()
        ->where('subject_type', (new DispatchJob)->getMorphClass())
        ->where('subject_id', $job->id)
        ->where('action', 'dispatch.restored')
        ->first();
    expect($restoreAudit)->not->toBeNull();
});

it('rolls back archive, assignment closure, and audit history when auditing fails', function () {
    $sysAdmin = createTestUser(RoleName::SystemAdministrator);
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $driver = createTestUser(RoleName::CraneOperator);
    $job = createTestJob($dispatcher, DispatchStatus::Draft);
    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHour(),
        'active_until' => null,
    ]);

    DB::unprepared(<<<'SQL'
        CREATE TRIGGER fail_archive_audit
        BEFORE INSERT ON audit_events
        WHEN NEW.action = 'dispatch.archived'
        BEGIN
            SELECT RAISE(ABORT, 'forced archive audit failure');
        END
        SQL);

    $this->withoutExceptionHandling();

    expect(fn () => $this->actingAs($sysAdmin)
        ->post("/operations/dispatch-jobs/{$job->id}/archive", [
            'reason' => 'Archive rollback test',
        ]))->toThrow(QueryException::class);

    expect($job->fresh()->trashed())->toBeFalse()
        ->and($job->fresh()->version)->toBe(1)
        ->and($assignment->fresh()->active_until)->toBeNull()
        ->and(AuditEvent::query()->where('action', 'dispatch.archived')->exists())->toBeFalse();
});

it('prevents archiving active field jobs directly', function () {
    $sysAdmin = createTestUser(RoleName::SystemAdministrator);
    $dispatcher = createTestUser(RoleName::OperationsManager);
    $activeJob = createTestJob($dispatcher, DispatchStatus::Working);

    $this->actingAs($sysAdmin)->post("/operations/dispatch-jobs/{$activeJob->id}/archive", [
        'reason' => 'Archiving active job',
    ])->assertSessionHasErrors(['status']);

    expect($activeJob->fresh()->trashed())->toBeFalse();
});

it('cancels a dispatch after its resource plan was edited, using the version the page shows', function () {
    $dispatcher = createTestUser(RoleName::OperationsManager);

    $this->actingAs($dispatcher)->post('/operations/dispatch-jobs', [
        'client' => 'Plan Edit Client',
        'title' => 'Cancel after plan edit',
        'site' => 'Cavite',
        'scheduled_start' => now()->addDay()->toIso8601String(),
        'scheduled_end' => now()->addDay()->addHours(4)->toIso8601String(),
        'priority' => 'routine',
        'requirements' => [],
        'resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['crane' => 1]],
    ])->assertRedirect();
    $job = DispatchJob::query()->latest('id')->firstOrFail();

    $this->actingAs($dispatcher)->patch("/operations/dispatch-jobs/{$job->id}/resource-requirements", [
        'resource_requirements' => ['personnel' => ['crane_operator' => 2], 'assets' => ['crane' => 1]],
        'version' => $job->version,
    ])->assertRedirect();

    $edited = $job->fresh();
    expect($edited->version)->toBeGreaterThan($job->version);

    $this->actingAs($dispatcher)->post("/operations/dispatch-jobs/{$job->id}/cancel", [
        'reason' => 'Client postponed after plan change',
        'version' => $edited->version,
    ])->assertRedirect();

    expect($job->fresh()->status)->toBe(DispatchStatus::Cancelled);
});

it('paginates and searches archived dispatches server-side and excludes completed or cancelled approvals', function (): void {
    $sysAdmin = createTestUser(RoleName::SystemAdministrator);
    $manager = createTestUser(RoleName::OperationsManager);

    for ($i = 1; $i <= 30; $i++) {
        $job = DispatchJob::query()->create([
            'reference' => sprintf('ARC-%03d', $i),
            'client' => $i === 30 ? 'Needle % Client' : 'Bulk Client',
            'title' => "Archived Lift {$i}",
            'site' => 'Site Z',
            'priority' => DispatchPriority::Routine,
            'status' => DispatchStatus::Cancelled,
            'cancellation_reason' => $i === 30 ? 'Special cancel reason' : 'Bulk cancel',
            'created_by' => $manager->id,
        ]);
        $job->delete();
    }

    $page1 = $this->actingAs($sysAdmin)
        ->get('/operations?view=archive&archive_page=1')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('initial_section', 'archive')
            ->loadDeferredProps('workspace-archive', fn ($section) => $section
                ->has('archivedJobs', 25)
                ->where('archivedJobs_total', 30)
                ->where('archivedJobs_pagination.current_page', 1)
                ->where('archivedJobs_pagination.last_page', 2)
                ->where('archivedJobs_pagination.per_page', 25)
            )
        );

    $this->actingAs($sysAdmin)
        ->get('/operations?view=archive&archive_search='.urlencode('Needle % Client'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->loadDeferredProps('workspace-archive', fn ($section) => $section
                ->has('archivedJobs', 1)
                ->where('archivedJobs_total', 1)
                ->where('archivedJobs.0.reference', 'ARC-030')
            )
        );

    // Completed and cancelled jobs do not appear in pending approvals
    $completedJob = createTestJob($manager, DispatchStatus::Completed);
    ApprovalRequest::query()->create([
        'kind' => 'reassignment_override',
        'subject_type' => $completedJob->getMorphClass(),
        'subject_id' => $completedJob->id,
        'requested_by' => $manager->id,
        'status' => 'pending',
    ]);
    $activeJob = createTestJob($manager, DispatchStatus::Scheduled);
    ApprovalRequest::query()->create([
        'kind' => 'reassignment_override',
        'subject_type' => $activeJob->getMorphClass(),
        'subject_id' => $activeJob->id,
        'requested_by' => $manager->id,
        'status' => 'pending',
    ]);

    $this->actingAs($manager)
        ->get('/operations?view=approvals')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->loadDeferredProps('workspace-approvals', fn ($section) => $section
                ->has('approvals', 1)
            )
        );

    expect(OperationsWorkspaceViewModel::capabilities($sysAdmin)['edit_project_plan'])->toBeFalse();
});
