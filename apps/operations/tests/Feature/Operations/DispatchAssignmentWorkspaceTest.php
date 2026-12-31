<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function assignmentWorkspaceUser(RoleName $role, string $name): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

function assignmentWorkspaceJob(User $dispatcher, string $reference): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Arcwell',
        'title' => 'Live assignment workspace',
        'site' => 'Quezon City',
        'scheduled_start' => now()->addDays(3)->startOfHour(),
        'scheduled_end' => now()->addDays(3)->startOfHour()->addHours(3),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $dispatcher->id,
    ]);
}

it('shows server-authoritative personnel eligibility, credentials, asset readiness, maintenance, and schedule conflicts', function () {
    $dispatcher = assignmentWorkspaceUser(RoleName::OperationsManager, 'Dispatcher');
    $driver = assignmentWorkspaceUser(RoleName::CraneOperator, 'Available Driver');
    $driver->personnelProfile()->create(['availability_status' => 'available']);
    $driver->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'DL-WORKSPACE',
        'credential_type' => 'mobile_crane',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
        'status' => 'active',
    ]);
    $operator = assignmentWorkspaceUser(RoleName::CraneOperator, 'Expired Operator');
    $operator->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-EXPIRED',
        'credential_type' => 'mobile_crane',
        'issued_at' => now()->subYears(2),
        'expires_at' => now()->subDay(),
        'status' => 'active',
    ]);
    $unavailableDriver = assignmentWorkspaceUser(RoleName::CraneOperator, 'Unavailable Driver');
    $unavailableDriver->personnelProfile()->create(['availability_status' => 'unavailable']);

    $job = assignmentWorkspaceJob($dispatcher, 'CON-5101');
    $conflictingJob = assignmentWorkspaceJob($dispatcher, 'CON-5100');
    $readyTruck = OperationalAsset::query()->create(['code' => 'TR-5101', 'name' => 'Ready Truck', 'kind' => 'truck', 'subtype' => 'low bed', 'rated_capacity' => 25, 'capacity_unit' => 't', 'status' => AssetStatus::ReadyForService]);
    $readyTruck->inspections()->create([
        'technician_id' => $dispatcher->id,
        'type' => 'daily_safety',
        'result' => 'passed',
        'checklist' => ['fixture_readiness' => true],
        'completed_at' => now()->subHour(),
    ]);
    $blockedCrane = OperationalAsset::query()->create(['code' => 'CR-5101', 'name' => 'Blocked Crane', 'kind' => 'crane', 'status' => AssetStatus::Available]);
    $blockedCrane->maintenanceWorkOrders()->create([
        'technician_id' => $unavailableDriver->id,
        'status' => 'open',
        'defect' => 'Hydraulic leak',
        'dispatch_blocking' => true,
    ]);
    $conflictingEquipment = OperationalAsset::query()->create(['code' => 'EQ-5101', 'name' => 'Busy Equipment', 'kind' => 'equipment', 'status' => AssetStatus::Available]);
    $conflictingJob->assetAssignments()->create([
        'operational_asset_id' => $conflictingEquipment->id,
        'assignment_type' => 'equipment',
        'assigned_by' => $dispatcher->id,
        'active_from' => $conflictingJob->scheduled_start,
    ]);

    $this->actingAs($dispatcher)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('dispatch-detail')
            ->where('job.reference', 'CON-5101')
            ->where('capabilities.assign_resources', true)
            ->where('capabilities.view_assignment_candidates', true)
            ->missing('personnel_candidates')
            ->missing('asset_candidates')
            ->loadDeferredProps('dispatch-candidates', fn (Assert $deferred) => $deferred
                ->has('personnel_candidates.data', 3)
                ->where('personnel_candidates.data.0.name', 'Available Driver')
                ->where('personnel_candidates.data.0.assignment_type', 'crane_operator')
                ->where('personnel_candidates.data.0.availability.label', 'Available')
                ->where('personnel_candidates.data.0.credential.status', 'valid')
                ->where('personnel_candidates.data.0.eligible', true)
                ->where('personnel_candidates.data.1.name', 'Expired Operator')
                ->where('personnel_candidates.data.1.credential.status', 'expired')
                ->where('personnel_candidates.data.1.eligible', false)
                ->where('personnel_candidates.data.2.name', 'Unavailable Driver')
                ->where('personnel_candidates.data.2.availability.value', 'unavailable')
                ->where('personnel_candidates.data.2.eligible', false)
                ->has('asset_candidates.data', 3)
                ->where('asset_candidates.data.0.code', 'TR-5101')
                ->where('asset_candidates.data.0.subtype', 'low bed')
                ->where('asset_candidates.data.0.capacity', '25 t')
                ->where('asset_candidates.data.0.readiness.value', 'ready_for_service')
                ->where('asset_candidates.data.0.eligible', true)
                ->where('asset_candidates.data.1.code', 'CR-5101')
                ->where('asset_candidates.data.1.blocking_maintenance_count', 1)
                ->where('asset_candidates.data.1.eligible', false)
                ->where('asset_candidates.data.2.code', 'EQ-5101')
                ->where('asset_candidates.data.2.schedule_conflicts.0.reference', 'CON-5100')
                ->where('asset_candidates.data.2.eligible', false))
        );
});

it('shows the assigned asset subtype and recorded jib length from the equipment catalog', function () {
    $dispatcher = assignmentWorkspaceUser(RoleName::OperationsManager, 'Dispatcher');
    $job = assignmentWorkspaceJob($dispatcher, 'CON-5301');
    $crane = OperationalAsset::query()->create([
        'code' => 'CR-5301',
        'name' => 'Tower Crane',
        'kind' => 'crane',
        'subtype' => 'tower crane',
        'rated_capacity' => 50,
        'capacity_unit' => 't',
        'specifications' => ['jib_length_meters' => 72],
        'status' => AssetStatus::Available,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $crane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $dispatcher->id,
        'active_from' => $job->scheduled_start,
    ]);

    $this->actingAs($dispatcher)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('dispatch-detail')
            ->where('job.asset_assignments.0.subtype', 'tower crane')
            ->where('job.asset_assignments.0.capacity', '50 t')
            ->where('job.asset_assignments.0.jib_length_meters', 72));

    $this->getJson('/operations/dispatch-jobs')
        ->assertOk()
        ->assertJsonPath('data.data.0.asset_assignments.0.subtype', 'tower crane')
        ->assertJsonPath('data.data.0.asset_assignments.0.capacity', '50 t')
        ->assertJsonPath('data.data.0.asset_assignments.0.jib_length_meters', 72);
});

it('surfaces active-shift HoS summaries, expiring credentials, and advisory warnings while preserving BR-ASG-001 eligibility', function () {
    $this->travelTo(Carbon::parse('2026-12-28 14:00', 'Asia/Manila'));
    $dispatcher = assignmentWorkspaceUser(RoleName::OperationsManager, 'Dispatcher');
    $job = assignmentWorkspaceJob($dispatcher, 'CON-5401');
    // Today's hours are evidence only about a job that is today.
    $job->update(['scheduled_start' => now()->addHours(4), 'scheduled_end' => now()->addHours(7)]);

    $cappedOperator = assignmentWorkspaceUser(RoleName::CraneOperator, 'At-Cap Operator');
    $cappedOperator->personnelProfile()->create(['availability_status' => 'available']);
    $cappedOperator->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-EXP-SOON',
        'credential_type' => 'mobile_crane',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addDays(12),
        'status' => 'active',
    ]);
    OperatorShift::query()->create([
        'user_id' => $cappedOperator->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(10),
        'operating_minutes' => 600,
        'driving_minutes' => 0,
        'standby_minutes' => 0,
        'break_minutes' => 0,
    ]);

    $warnedOperator = assignmentWorkspaceUser(RoleName::CraneOperator, 'Nine-Hour Operator');
    $warnedOperator->personnelProfile()->create(['availability_status' => 'available']);
    $warnedOperator->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-LONG-VALID',
        'credential_type' => 'mobile_crane',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addMonths(6),
        'status' => 'active',
    ]);
    OperatorShift::query()->create([
        'user_id' => $warnedOperator->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(9),
        'operating_minutes' => 552,
        'driving_minutes' => 0,
        'standby_minutes' => 0,
        'break_minutes' => 0,
    ]);

    $this->actingAs($dispatcher)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('dispatch-detail')
            ->loadDeferredProps('dispatch-candidates', fn (Assert $deferred) => $deferred
                ->has('personnel_candidates.data', 2)
                ->where('personnel_candidates.data.1.name', 'At-Cap Operator')
                ->where('personnel_candidates.data.1.eligible', true)
                ->where('personnel_candidates.data.1.credential.expires_soon', true)
                ->where('personnel_candidates.data.1.hos_summary.dole_limit_reached', true)
                ->where('personnel_candidates.data.1.hos_summary.hours_elapsed', 10)
                ->where('personnel_candidates.data.1.warnings.0.code', 'hos_cap_reached_10h')
                ->where('personnel_candidates.data.1.warnings.1.code', 'credential_expiring_soon')
                ->where('personnel_candidates.data.0.name', 'Nine-Hour Operator')
                ->where('personnel_candidates.data.0.eligible', true)
                ->where('personnel_candidates.data.0.credential.expires_soon', false)
                ->where('personnel_candidates.data.0.hos_summary.dole_warning', true)
                ->where('personnel_candidates.data.0.hos_summary.dole_limit_reached', false)
                ->where('personnel_candidates.data.0.warnings.0.code', 'hos_would_pass_10h')
                ->where('personnel_candidates.data.0.warnings.0.severity', 'danger'))
        );

    $anotherDay = assignmentWorkspaceJob($dispatcher, 'CON-5402');
    $this->get("/operations/dispatch-jobs/{$anotherDay->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('dispatch-candidates', fn (Assert $deferred) => $deferred
                ->where('personnel_candidates.data.0.hos_summary.hours_elapsed', 10)
                ->where('personnel_candidates.data.0.hos_applies_to_job', false)
                ->has('personnel_candidates.data.0.warnings', 1)
                ->where('personnel_candidates.data.0.warnings.0.code', 'credential_expiring_soon')
                ->has('personnel_candidates.data.1.warnings', 0)));

    // Hours only warn: saving accepts the person the picker cautioned about.
    // The cap itself is enforced when they switch to operating or driving.
    $this->post("/operations/dispatch-jobs/{$job->id}/assignments", [
        'personnel' => [['user_id' => $warnedOperator->id, 'assignment_type' => 'crane_operator']],
        'version' => $job->fresh()->version,
    ])->assertSessionHasNoErrors();
    expect($job->personnelAssignments()->pluck('user_id')->all())->toBe([$warnedOperator->id]);
});
