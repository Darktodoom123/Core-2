<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification as AppNotification;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('allows system administrator to emergency force-abort a dispatch and release all resources', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $driver = User::factory()->create();
    $driver->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-01',
        'name' => '50T Tadano Hydraulic Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-EMERG-001',
        'title' => 'Structural Lift at Port Area',
        'client' => 'Harbor Corp',
        'site' => 'Manila South Harbor Berth 4',
        'priority' => DispatchPriority::Emergency,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 1,
    ]);

    // Active personnel assignment
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHours(2),
    ]);

    // Active asset assignment
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHours(2),
    ]);

    // Perform emergency abort
    $response = $this->actingAs($admin)
        ->postJson("/operations/admin/dispatch-jobs/{$job->id}/emergency-abort", [
            'reason' => 'Severe thunderstorm and gale force wind warning issued by PAGASA.',
        ])
        ->assertOk();

    // Verify job status
    $refreshedJob = $job->refresh();
    expect($refreshedJob->status)->toBe(DispatchStatus::Cancelled);
    expect($refreshedJob->cancellation_reason)->toContain('EMERGENCY ADMIN OVERRIDE');
    expect($refreshedJob->cancelled_by)->toBe($admin->id);

    // Verify personnel assignment released
    $personnelAssignment = DispatchPersonnelAssignment::query()->where('dispatch_job_id', $job->id)->first();
    expect($personnelAssignment->active_until)->not->toBeNull();

    // Verify asset assignment released and asset marked Available
    $assetAssignment = DispatchAssetAssignment::query()->where('dispatch_job_id', $job->id)->first();
    expect($assetAssignment->active_until)->not->toBeNull();
    expect($asset->refresh()->status)->toBe(AssetStatus::Available);
});

it('allows system administrator to enforce safety recall lockdown on an operational asset', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'TRUCK-99',
        'name' => 'Isuzu Heavy Articulated Prime Mover',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);

    $response = $this->actingAs($admin)
        ->postJson("/operations/admin/assets/{$asset->id}/safety-lockdown", [
            'reason' => 'Hydraulic brake line pressure loss detected during routine inspection.',
        ])
        ->assertOk();

    expect($asset->refresh()->status)->toBe(AssetStatus::Unavailable);
});

it('answers an Inertia safety lockdown form with a redirect and a success notice instead of JSON', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-07',
        'name' => 'XCMG 25T Truck Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $this->actingAs($manager)
        ->from('/?view=assets')
        ->withHeaders(['X-Inertia' => 'true', 'X-Requested-With' => 'XMLHttpRequest'])
        ->post("/operations/admin/assets/{$asset->id}/safety-lockdown", [
            'reason' => 'Hydraulic oil leak on the boom lift cylinder.',
        ])
        ->assertRedirect('/?view=assets')
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Asset CRANE-07 placed on Emergency Safety Lockdown. Assignment eligibility revoked.',
        ]);

    expect($asset->refresh()->status)->toBe(AssetStatus::Unavailable);
});

it('denies emergency overrides to unauthorized roles', function (): void {
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-02',
        'name' => 'Liebherr 100T',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $this->actingAs($operator)
        ->postJson("/operations/admin/assets/{$asset->id}/safety-lockdown", [
            'reason' => 'Unauthorized attempt',
        ])
        ->assertForbidden();
});

it('exposes safety_lockdown_asset in workspace capabilities strictly to system admin, operations manager, or system configure permission', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $driver = User::factory()->create();
    $driver->syncRoles([RoleName::CraneOperator->value]);

    $customUser = User::factory()->create();
    $customUser->givePermissionTo(PermissionName::SystemConfigure->value);

    expect(OperationsWorkspaceViewModel::capabilities($admin)['safety_lockdown_asset'])->toBeTrue();
    expect(OperationsWorkspaceViewModel::capabilities($manager)['safety_lockdown_asset'])->toBeTrue();
    expect(OperationsWorkspaceViewModel::capabilities($customUser)['safety_lockdown_asset'])->toBeTrue();
    expect(OperationsWorkspaceViewModel::capabilities($driver)['safety_lockdown_asset'])->toBeFalse();

    $this->actingAs($admin)
        ->get('/operations?section=assets')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('workspace')
            ->where('capabilities.safety_lockdown_asset', true)
        );

    // Operators have no web workspace at all.
    $this->actingAs($driver)
        ->get('/operations?section=assets')
        ->assertRedirect(route('login'));
});

it('includes untruncated assets_total in workspace payload matching database count', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    OperationalAsset::query()->create([
        'code' => 'CRN-AUDIT-01',
        'name' => 'Audit Test Crane 1',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    OperationalAsset::query()->create([
        'code' => 'CRN-AUDIT-02',
        'name' => 'Audit Test Crane 2',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    OperationalAsset::query()->create([
        'code' => 'TRK-AUDIT-01',
        'name' => 'Audit Test Truck 1',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);

    expect(OperationalAsset::query()->count())->toBe(3);

    $this->actingAs($manager)
        ->get('/operations?section=assets')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('workspace')
            ->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
                ->where('assets_total', 3)
                ->has('assets', 3)
            )
        );
});

it('redirects back with success flash when emergency force-abort is submitted via Inertia', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $driver = User::factory()->create();
    $driver->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-INERTIA-01',
        'name' => '50T Hydraulic Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-EMERG-INERTIA-001',
        'title' => 'Port Girder Lift',
        'client' => 'Harbor Corp',
        'site' => 'Berth 7',
        'priority' => DispatchPriority::Emergency,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 1,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);

    $response = $this->actingAs($admin)
        ->from("/operations/dispatch-jobs/{$job->id}")
        ->post("/operations/admin/dispatch-jobs/{$job->id}/emergency-abort", [
            'reason' => 'High wind threshold exceeded at Berth 7.',
        ], ['X-Inertia' => 'true']);

    $response->assertRedirect("/operations/dispatch-jobs/{$job->id}");
    $response->assertSessionHas('flash', [
        'tone' => 'success',
        'message' => 'Dispatch job force-aborted successfully. All assigned personnel and equipment have been released.',
    ]);

    expect($job->refresh()->status)->toBe(DispatchStatus::Cancelled);
    expect($asset->refresh()->status)->toBe(AssetStatus::Available);
});

it('releases unit links and cancels pending handovers on emergency force-abort', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    $driver = User::factory()->create();
    $driver->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-ABORT-UL',
        'name' => 'Abort Unit Link Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ABORT-UL-001',
        'title' => 'Abort Cleanup Job',
        'client' => 'Harbor Corp',
        'site' => 'Berth 2',
        'priority' => DispatchPriority::Emergency,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 1,
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);
    $link = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $driver->id,
        'dispatch_job_id' => null,
        'linked_at' => now()->subHour(),
    ]);
    $handover = EquipmentHandover::query()->create([
        'dispatch_job_id' => $job->id,
        'outgoing_user_id' => $driver->id,
        'asset_code' => $asset->code,
        'handover_token_hash' => hash('sha256', 'abort-token-1'),
        'pin_hash' => hash('sha256', '123456'),
        'payload' => ['note' => 'pending'],
        'expires_at' => now()->addHour(),
    ]);

    $this->actingAs($admin)
        ->postJson("/operations/admin/dispatch-jobs/{$job->id}/emergency-abort", [
            'reason' => 'Sudden squall line crossing port operations.',
        ])
        ->assertOk();

    expect($link->refresh()->released_at)->not->toBeNull()
        ->and($link->release_reason)->toBe(UnitLinkReleaseReason::DispatchCancelled)
        ->and($handover->refresh()->cancelled_at)->not->toBeNull();
});

it('bumps affected dispatch job and v2 attempt versions, audits, cancels handovers, and notifies office on asset safety lockdown', function (): void {
    $admin = User::factory()->create(['is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    $dispatcher = User::factory()->create(['is_active' => true]);
    $dispatcher->givePermissionTo(PermissionName::DispatchViewAll->value);
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-LOCK-JOB-1',
        'name' => 'Locked Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);
    $spareAsset = OperationalAsset::query()->create([
        'code' => 'CRANE-SPARE-1',
        'name' => 'Spare Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);

    $soloJob = DispatchJob::query()->create([
        'reference' => 'DSP-LOCK-SOLO',
        'title' => 'Solo Asset Job',
        'client' => 'Harbor Corp',
        'site' => 'Berth 9',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 2,
    ]);
    $handoff = DispatchHandoff::query()->create([
        'source_type' => 'manual',
        'source_id' => $soloJob->id,
        'source_reference' => $soloJob->reference,
        'legacy_dispatch_job_id' => $soloJob->id,
        'created_by' => $admin->id,
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $soloJob->id,
        'status' => DispatchAttemptStatus::Working,
        'version' => 4,
        'created_by' => $admin->id,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $soloJob->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);

    $sharedJob = DispatchJob::query()->create([
        'reference' => 'DSP-LOCK-SHARED',
        'title' => 'Shared Asset Job',
        'client' => 'Harbor Corp',
        'site' => 'Berth 10',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 1,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $sharedJob->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $sharedJob->id,
        'operational_asset_id' => $spareAsset->id,
        'assignment_type' => 'support_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);

    $link = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'dispatch_job_id' => $soloJob->id,
        'linked_at' => now()->subHour(),
    ]);
    $handover = EquipmentHandover::query()->create([
        'dispatch_job_id' => $soloJob->id,
        'outgoing_user_id' => $operator->id,
        'asset_code' => $asset->code,
        'handover_token_hash' => hash('sha256', 'lockdown-token-1'),
        'pin_hash' => hash('sha256', '654321'),
        'payload' => ['note' => 'pending'],
        'expires_at' => now()->addHour(),
    ]);

    $this->actingAs($admin)
        ->postJson("/operations/admin/assets/{$asset->id}/safety-lockdown", [
            'reason' => 'Boom cylinder seal rupture confirmed by yard engineer.',
        ])
        ->assertOk();

    expect($asset->refresh()->status)->toBe(AssetStatus::Unavailable)
        ->and($soloJob->refresh()->version)->toBe(3)
        ->and($attempt->refresh()->version)->toBe(5)
        ->and($sharedJob->refresh()->version)->toBe(2)
        ->and($link->refresh()->release_reason)->toBe(UnitLinkReleaseReason::SafetyLockout)
        ->and($handover->refresh()->cancelled_at)->not->toBeNull();

    $soloAudit = AuditEvent::query()
        ->where('action', 'dispatch.asset_locked_down')
        ->where('subject_id', (string) $soloJob->id)
        ->firstOrFail();
    expect($soloAudit->after)->toMatchArray([
        'asset_id' => $asset->id,
        'asset_code' => $asset->code,
        'remaining_active_assets_count' => 0,
    ]);

    $sharedAudit = AuditEvent::query()
        ->where('action', 'dispatch.asset_locked_down')
        ->where('subject_id', (string) $sharedJob->id)
        ->firstOrFail();
    expect($sharedAudit->after)->toMatchArray([
        'asset_id' => $asset->id,
        'asset_code' => $asset->code,
        'remaining_active_assets_count' => 1,
    ]);

    $alerts = AppNotification::query()
        ->where('notifiable_id', $dispatcher->id)
        ->get()
        ->filter(fn (AppNotification $n): bool => ($n->data['event'] ?? null) === 'dispatch.asset_locked_down')
        ->keyBy(fn (AppNotification $n): int => (int) ($n->data['dispatch_job_id'] ?? 0));

    expect($alerts)->toHaveCount(2)
        ->and($alerts[$soloJob->id]->data['urgent'])->toBeTrue()
        ->and($alerts[$soloJob->id]->data['remaining_active_assets_count'])->toBe(0)
        ->and($alerts[$sharedJob->id]->data['urgent'])->toBeFalse()
        ->and($alerts[$sharedJob->id]->data['remaining_active_assets_count'])->toBe(1);
});

it('force-releases an open unit link non-destructively with audit and enforces authorization', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    $overrideUser = User::factory()->create();
    $overrideUser->givePermissionTo(PermissionName::AssignmentsOverride->value);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRANE-FORCE-REL',
        'name' => 'Force Release Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-FORCE-REL-001',
        'title' => 'Active Lift',
        'client' => 'Harbor Corp',
        'site' => 'Berth 3',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'created_by' => $admin->id,
        'version' => 1,
    ]);
    $assignment = DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $admin->id,
        'active_from' => now()->subHour(),
    ]);
    $link = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'dispatch_job_id' => $job->id,
        'linked_at' => now()->subHour(),
    ]);

    // Unauthorized role rejected.
    $this->actingAs($operator)
        ->postJson("/operations/admin/assets/{$asset->id}/release-unit-link", [
            'reason' => 'Operator attempting override',
        ])
        ->assertForbidden();

    // Authorized via assignments.override releases link without touching status or assignment.
    $this->actingAs($overrideUser)
        ->postJson("/operations/admin/assets/{$asset->id}/release-unit-link", [
            'reason' => 'Operator phone battery died during shift handover.',
        ])
        ->assertOk()
        ->assertJsonPath('released', true);

    expect($link->refresh()->released_at)->not->toBeNull()
        ->and($link->release_reason)->toBe(UnitLinkReleaseReason::OfficeOverride)
        ->and($asset->refresh()->status)->toBe(AssetStatus::Working)
        ->and($assignment->refresh()->active_until)->toBeNull();

    $audit = AuditEvent::query()
        ->where('action', 'fleet.unit_link_force_released')
        ->where('subject_id', (string) $asset->id)
        ->sole();
    expect($audit->actor_id)->toBe($overrideUser->id)
        ->and($audit->reason)->toBe('Operator phone battery died during shift handover.');

    // Calling again when no open link exists returns released: false and writes no extra audit event.
    $this->actingAs($admin)
        ->postJson("/operations/admin/assets/{$asset->id}/release-unit-link", [
            'reason' => 'Retry when already released.',
        ])
        ->assertOk()
        ->assertJsonPath('released', false);

    expect(AuditEvent::query()->where('action', 'fleet.unit_link_force_released')->count())->toBe(1);
});
