<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('keeps imported Core 3 assets assignable through the normal dispatch workflow', function () {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);
    $driver = User::factory()->create();
    $driver->syncRoles([RoleName::CraneOperator->value]);
    $driver->personnelCredentials()->create([
        'kind' => 'driver_license',
        'credential_number' => 'CORE3-DL-101',
        'credential_type' => 'professional',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
        'status' => 'active',
    ]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CORE3-TRK-202',
        'name' => 'Imported Core 3 Truck',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);
    clearDispatchAsset($asset);
    $job = DispatchJob::query()->create([
        'reference' => 'CORE3-DSP-202',
        'client' => 'Core 3 Handoff Client',
        'title' => 'Imported asset assignment',
        'site' => 'Operations Yard',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $dispatcher->id,
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/dispatch-jobs/{$job->id}/assignments", [
            'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
            'assets' => [['operational_asset_id' => $asset->id, 'assignment_type' => 'truck']],
        ])
        ->assertRedirect("/operations/dispatch-jobs/{$job->id}");

    $this->assertDatabaseHas('dispatch_asset_assignments', [
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'truck',
    ]);
    $this->assertDatabaseHas('operational_assets', [
        'id' => $asset->id,
        'code' => 'CORE3-TRK-202',
    ]);
});

it('requires reasons and safety checks when updating asset status', function () {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-50',
        'name' => 'Mobile Crane 50',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    // Updating status without a reason fails validation
    $this->actingAs($manager)->post("/operations/assets/{$asset->id}/status", [
        'status' => AssetStatus::Unavailable->value,
        'reason' => '',
    ])->assertSessionHasErrors(['reason']);

    // Changing to ReadyForService fails if no passing inspection exists
    $this->actingAs($manager)->post("/operations/assets/{$asset->id}/status", [
        'status' => AssetStatus::ReadyForService->value,
        'reason' => 'Routine availability check',
    ])->assertSessionHasErrors(['status']);

    // Once a passing inspection is completed, status transition to ReadyForService succeeds
    $asset->inspections()->create([
        'technician_id' => $manager->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['boom' => true],
        'completed_at' => now(),
    ]);

    $this->withHeader('Referer', '/?view=assets')->actingAs($manager)->post("/operations/assets/{$asset->id}/status", [
        'status' => AssetStatus::ReadyForService->value,
        'reason' => 'Passed safety verification',
    ])->assertRedirect('/?view=assets')->assertSessionHas('flash');

    expect($asset->refresh()->status)->toBe(AssetStatus::ReadyForService);
    $this->assertDatabaseHas('audit_events', [
        'action' => 'asset.status_updated',
        'reason' => 'Passed safety verification',
    ]);
});

it('records inspection submissions and updates status on non-passing outcomes', function () {
    $technician = User::factory()->create();
    $technician->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'TRK-202',
        'name' => 'Service Truck 2',
        'kind' => 'truck',
        'status' => AssetStatus::Available,
    ]);

    $this->withHeader('Referer', '/?view=assets')->actingAs($technician)->post("/operations/assets/{$asset->id}/inspections", [
        'type' => 'pre_operation',
        'result' => 'failed',
        'checklist' => ['brakes' => false, 'tires' => true],
        'findings' => 'Brake pad wear beyond limit.',
    ])->assertRedirect('/?view=assets')->assertSessionHas('flash');

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderInspection);
    $this->assertDatabaseHas('inspections', [
        'operational_asset_id' => $asset->id,
        'result' => 'failed',
        'technician_id' => $technician->id,
    ]);
    $this->assertDatabaseHas('audit_events', [
        'action' => 'asset.inspected',
        'actor_id' => $technician->id,
    ]);
});

it('handles maintenance order creation and verified release after post-repair passing inspection', function () {
    $technician = User::factory()->create();
    $technician->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-77',
        'name' => 'Tower Crane 77',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    // Open blocking maintenance
    $this->withHeader('Referer', '/?view=assets')->actingAs($technician)->post("/operations/assets/{$asset->id}/maintenance", [
        'defect' => 'Winch motor noise',
        'dispatch_blocking' => true,
        'remarks' => 'Requires replacement bearing',
    ])->assertRedirect('/?view=assets')->assertSessionHas('flash');

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);
    $workOrder = MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->first();
    expect($workOrder->dispatch_blocking)->toBeTrue();

    // Release before passing inspection should fail
    $this->actingAs($technician)->post("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Replaced winch motor bearing'],
        'parts' => ['BRG-900'],
    ])->assertSessionHasErrors(['inspection']);

    // Inspection BEFORE repair should not count for post-repair release
    $asset->inspections()->create([
        'technician_id' => $technician->id,
        'type' => 'pre_operation',
        'result' => 'passed',
        'checklist' => ['check' => true],
        'completed_at' => $workOrder->created_at->subMinute(),
    ]);

    $this->actingAs($technician)->post("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Replaced winch motor bearing'],
        'parts' => ['BRG-900'],
    ])->assertSessionHasErrors(['inspection']);

    // Complete repair
    $this->actingAs($technician)->post("/operations/maintenance/{$workOrder->id}/complete", [
        'work_performed' => ['Replaced winch motor bearing'],
    ])->assertRedirect()->assertSessionHas('flash');

    $workOrder->update(['parts' => ['BRG-900']]);

    // Inspection AFTER repair allows successful release
    $asset->inspections()->create([
        'technician_id' => $technician->id,
        'type' => 'post_repair',
        'result' => 'passed',
        'checklist' => ['winch' => true],
        'completed_at' => now(),
    ]);

    $this->withHeader('Referer', '/?view=assets')->actingAs($technician)->post("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Replaced winch motor bearing'],
        'remarks' => 'Tested under load, fully operational.',
    ])->assertRedirect('/?view=assets')->assertSessionHas('flash');

    expect($workOrder->refresh()->released_at)->not->toBeNull();
    // A release that sends no parts keeps the ones recorded with the repair.
    expect($workOrder->parts)->toBe(['BRG-900']);
    expect($workOrder->release_verified_by)->toBe($technician->id);
    expect($asset->refresh()->status)->toBe(AssetStatus::ReadyForService);
    $this->assertDatabaseHas('audit_events', [
        'action' => 'maintenance.released',
        'actor_id' => $technician->id,
    ]);
});

it('prevents unsafe assets from being assessed as eligible for dispatch assignment', function () {
    $eligibility = app(DispatchResourceEligibility::class);

    $creator = User::factory()->create();
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-TEST-001',
        'client' => 'Test Client',
        'title' => 'Test Dispatch Job',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $creator->id,
        'version' => 1,
    ]);

    // Asset with under_maintenance status
    $asset1 = OperationalAsset::query()->create([
        'code' => 'TRK-505',
        'name' => 'Unsafe Truck',
        'kind' => 'truck',
        'status' => AssetStatus::UnderMaintenance,
    ]);

    $assessment1 = $eligibility->asset($asset1, 'truck', $job);
    expect($assessment1['eligible'])->toBeFalse();
    expect($assessment1['reasons'])->toContain('Out of service: under maintenance.');
});

it('computes is_dispatchable strictly requiring passing inspection, available status, and zero blocking work orders', function (): void {
    $technician = User::factory()->create();
    $technician->syncRoles([RoleName::OperationsManager->value]);

    // 1. Available, 0 blocking orders, NO inspection => false
    $assetNoInspection = OperationalAsset::query()->create([
        'code' => 'CRN-NO-INSP',
        'name' => 'Crane Without Inspection',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    // 2. Available, 0 blocking orders, passing inspection => true
    $assetCertified = OperationalAsset::query()->create([
        'code' => 'CRN-CERTIFIED',
        'name' => 'Certified Ready Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $assetCertified->inspections()->create([
        'technician_id' => $technician->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['boom' => true],
        'completed_at' => now(),
    ]);

    // 3. Available, 1 blocking order, passing inspection => false
    $assetBlocked = OperationalAsset::query()->create([
        'code' => 'CRN-BLOCKED',
        'name' => 'Blocked Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $assetBlocked->inspections()->create([
        'technician_id' => $technician->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['boom' => true],
        'completed_at' => now(),
    ]);
    $assetBlocked->maintenanceWorkOrders()->create([
        'defect' => 'Cracked outrigger weld',
        'status' => 'open',
        'dispatch_blocking' => true,
    ]);

    // 4. Unavailable status, passing inspection => false
    $assetUnavailable = OperationalAsset::query()->create([
        'code' => 'CRN-UNAVAILABLE',
        'name' => 'Unavailable Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Unavailable,
    ]);
    $assetUnavailable->inspections()->create([
        'technician_id' => $technician->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['boom' => true],
        'completed_at' => now(),
    ]);

    $assets = OperationalAsset::query()
        ->withCount(['maintenanceWorkOrders as blocking_work_orders_count' => fn ($query) => $query->where('dispatch_blocking', true)->whereNull('released_at')])
        ->with(['inspections', 'maintenanceWorkOrders'])
        ->get();

    $viewModels = collect(OperationsWorkspaceViewModel::assets($assets))->keyBy('code');

    expect($viewModels['CRN-NO-INSP']['is_dispatchable'])->toBeFalse();
    expect($viewModels['CRN-CERTIFIED']['is_dispatchable'])->toBeTrue();
    expect($viewModels['CRN-BLOCKED']['is_dispatchable'])->toBeFalse();
    expect($viewModels['CRN-UNAVAILABLE']['is_dispatchable'])->toBeFalse();
});

it('exposes open dispatch commitments as asset occupancy without changing the fleet status', function () {
    $dispatcher = User::factory()->create();

    $makeAsset = fn (string $code): OperationalAsset => OperationalAsset::query()->create([
        'code' => $code,
        'name' => "Crane {$code}",
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $makeJob = fn (string $reference, DispatchStatus $status, int $startsInHours) => DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Occupancy Client',
        'title' => "Job {$reference}",
        'site' => 'Site A',
        'scheduled_start' => now()->addHours($startsInHours),
        'scheduled_end' => now()->addHours($startsInHours + 4),
        'priority' => DispatchPriority::Routine,
        'status' => $status,
        'created_by' => $dispatcher->id,
    ]);
    $assign = fn (DispatchJob $job, OperationalAsset $asset, array $attributes = []) => DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane',
        'assigned_by' => $dispatcher->id,
        ...$attributes,
    ]);

    $draftAsset = $makeAsset('CRN-DRAFT');
    $assign($makeJob('DSP-OCC-DRAFT', DispatchStatus::Draft, 2), $draftAsset);

    $busyAsset = $makeAsset('CRN-BUSY');
    $assign($makeJob('DSP-OCC-LATER', DispatchStatus::Scheduled, 1), $busyAsset);
    $assign($makeJob('DSP-OCC-LIVE', DispatchStatus::Working, -1), $busyAsset);

    $finishedAsset = $makeAsset('CRN-FINISHED');
    $assign($makeJob('DSP-OCC-DONE', DispatchStatus::Completed, 1), $finishedAsset);
    $assign($makeJob('DSP-OCC-RELEASED', DispatchStatus::Scheduled, 1), $finishedAsset, ['active_until' => now()->subMinute()]);

    $assets = OperationsWorkspaceViewModel::loadDispatchOccupancies(OperationalAsset::query()->get());
    $viewModels = collect(OperationsWorkspaceViewModel::assets($assets))->keyBy('code');

    expect($viewModels['CRN-DRAFT']['status']['value'])->toBe('available')
        ->and($viewModels['CRN-DRAFT']['dispatch_occupancy']['state'])->toBe('tentative')
        ->and($viewModels['CRN-DRAFT']['dispatch_occupancy']['job']['reference'])->toBe('DSP-OCC-DRAFT')
        ->and($viewModels['CRN-BUSY']['dispatch_occupancy']['state'])->toBe('on_job')
        ->and($viewModels['CRN-BUSY']['dispatch_occupancy']['job']['reference'])->toBe('DSP-OCC-LIVE')
        ->and($viewModels['CRN-BUSY']['dispatch_occupancy']['open_jobs_count'])->toBe(2)
        ->and($viewModels['CRN-FINISHED']['dispatch_occupancy'])->toBeNull();
});

it('releases open unit links on inspection lockout, maintenance open, and status lockout transitions', function (string $path): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-UL-'.strtoupper($path),
        'name' => 'Lockout Unit Link Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $link = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_at' => now(),
    ]);

    if ($path === 'inspection') {
        $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/inspections", [
            'type' => 'safety',
            'result' => 'failed',
            'checklist' => [['id' => 'boom', 'label' => 'Boom crack', 'status' => 'critical']],
        ])->assertCreated();
    } elseif ($path === 'maintenance') {
        $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/maintenance", [
            'defect' => 'Hydraulic cylinder failure',
            'dispatch_blocking' => true,
        ])->assertCreated();
    } else {
        $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/status", [
            'status' => $path,
            'reason' => 'Taken out of service',
        ])->assertOk();
    }

    expect($link->refresh()->released_at)->not->toBeNull()
        ->and($link->release_reason)->toBe(UnitLinkReleaseReason::SafetyLockout);
})->with(['inspection', 'maintenance', 'under_maintenance', 'awaiting_parts', 'unavailable']);

it('rejects status restoration when only a clean DVIR exists or when a clean DVIR masks an unresolved defective DVIR', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-CLEAN-DVIR',
        'name' => 'Clean DVIR Crane',
        'kind' => 'crane',
        'status' => AssetStatus::UnderMaintenance,
    ]);

    DvirInspection::query()->create([
        'user_id' => $manager->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'pre_trip',
        'has_defects' => false,
        'critical_defects_count' => 0,
        'signature_captured' => true,
        'completed_at' => now()->subMinutes(5),
    ]);

    $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/status", [
        'status' => AssetStatus::ReadyForService->value,
        'reason' => 'Clean DVIR only',
    ])->assertUnprocessable()->assertJsonValidationErrors('status');

    Inspection::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $manager->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['boom' => true],
        'completed_at' => now()->subHours(2),
    ]);
    DvirInspection::query()->create([
        'user_id' => $manager->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'post_trip',
        'has_defects' => true,
        'critical_defects_count' => 1,
        'signature_captured' => true,
        'completed_at' => now()->subHour(),
    ]);

    $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/status", [
        'status' => AssetStatus::ReadyForService->value,
        'reason' => 'Clean DVIR after defective DVIR',
    ])->assertUnprocessable()->assertJsonValidationErrors('status');

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);
});

it('cancels pending equipment handovers on maintenance open, critical inspection lockout, and status lockout', function (string $path): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-HO-'.strtoupper($path),
        'name' => 'Handover Lockout Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-HO-'.strtoupper($path),
        'client' => 'Handover Client',
        'title' => 'Handover Test',
        'site' => 'Site H',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'created_by' => $manager->id,
    ]);
    $handover = EquipmentHandover::query()->create([
        'dispatch_job_id' => $job->id,
        'outgoing_user_id' => $operator->id,
        'asset_code' => $asset->code,
        'handover_token_hash' => hash('sha256', 'token-'.$path),
        'pin_hash' => hash('sha256', '1234'),
        'payload' => [],
        'expires_at' => now()->addHour(),
    ]);

    if ($path === 'inspection') {
        $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/inspections", [
            'type' => 'safety',
            'result' => 'failed',
            'checklist' => [['id' => 'boom', 'label' => 'Boom crack', 'status' => 'critical']],
        ])->assertCreated();
    } elseif ($path === 'maintenance') {
        $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/maintenance", [
            'defect' => 'Hydraulic failure',
            'dispatch_blocking' => true,
        ])->assertCreated();
    } else {
        $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/status", [
            'status' => $path,
            'reason' => 'Locked out for safety',
        ])->assertOk();
    }

    expect($handover->fresh()->cancelled_at)->not->toBeNull();
})->with(['inspection', 'maintenance', 'under_maintenance', 'awaiting_parts', 'unavailable']);
