<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Actions\CertifyAndCompleteShiftAction;
use App\Modules\HoursOfService\Actions\RecordDutyStatusTransitionAction;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Jobs\SweepHosOperatingCapJob;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification as AppNotification;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('registers hos:cap-sweep every minute in the scheduler', function (): void {
    $events = collect(app(Schedule::class)->events())
        ->pluck('description')
        ->all();

    expect($events)->toContain('hos:cap-sweep');
});

it('locks out open active and on_break shifts at 600 minutes, keeps duty log open, audits, and notifies office once', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['name' => 'Cap Sweep Operator', 'is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $shift = OperatorShift::query()->create([
        'user_id' => $operator->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(10),
        'operating_minutes' => 580,
        'driving_minutes' => 0,
    ]);

    $log = OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id,
        'user_id' => $operator->id,
        'duty_status' => DutyStatus::OPERATING,
        'started_at' => now()->subMinutes(25),
        'occurred_at' => now()->subMinutes(25),
        'accepted_at' => now()->subMinutes(25),
    ]);

    app()->call([new SweepHosOperatingCapJob, 'handle']);
    // Second run must be a no-op (no duplicate audit or notification)
    app()->call([new SweepHosOperatingCapJob, 'handle']);

    expect($shift->fresh()->status)->toBe(ShiftStatus::LOCKED_OUT)
        ->and($log->fresh()->ended_at)->toBeNull();

    expect(AuditEvent::query()
        ->where('action', 'hos.shift_locked_out')
        ->where('subject_id', (string) $shift->id)
        ->count())->toBe(1);

    $alerts = AppNotification::query()
        ->where('notifiable_id', $manager->id)
        ->get()
        ->filter(fn (AppNotification $n): bool => ($n->data['event'] ?? null) === 'safety.hos_cap_reached');

    expect($alerts)->toHaveCount(1);
});

it('filters open shifts by live running time in ShiftHistoryQuery and exposes can_force_close', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $admin = User::factory()->create(['is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    $operator = User::factory()->create(['name' => 'Live Running Op', 'is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $liveShift = OperatorShift::query()->create([
        'user_id' => $operator->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(10),
        'operating_minutes' => 520,
        'driving_minutes' => 0,
    ]);

    OperatorDutyLog::query()->create([
        'operator_shift_id' => $liveShift->id,
        'user_id' => $operator->id,
        'duty_status' => DutyStatus::OPERATING,
        'started_at' => now()->subMinutes(85),
        'occurred_at' => now()->subMinutes(85),
        'accepted_at' => now()->subMinutes(85),
    ]);

    $this->actingAs($manager)
        ->getJson('/operations/hos-shifts?flag=near_limit')
        ->assertOk()
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('meta.can_force_close', true)
        ->assertJsonPath('data.0.id', $liveShift->id);

    $this->actingAs($admin)
        ->getJson('/operations/hos-shifts?flag=cap_reached')
        ->assertOk()
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('meta.can_force_close', true)
        ->assertJsonPath('data.0.id', $liveShift->id);
});

it('lets operators go off duty and certify using assets/jobs recorded on their shift after assignment ends while blocking spoofed IDs', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-ENDED-01',
        'name' => 'Ended Assignment Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $unrelatedAsset = OperationalAsset::query()->create([
        'code' => 'CRN-SPOOF-99',
        'name' => 'Unrelated Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ENDED-01',
        'client' => 'Client A',
        'title' => 'Ended Shift Job',
        'site' => 'Site A',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Completed,
        'created_by' => $manager->id,
    ]);

    // Ended assignments
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHours(6),
        'active_until' => now()->subMinutes(10),
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHours(6),
        'active_until' => now()->subMinutes(10),
    ]);

    $shift = OperatorShift::query()->create([
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'dispatch_job_id' => $job->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(4),
    ]);
    OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id,
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'dispatch_job_id' => $job->id,
        'duty_status' => DutyStatus::OPERATING,
        'started_at' => now()->subHours(2),
        'occurred_at' => now()->subHours(2),
        'accepted_at' => now()->subHours(2),
    ]);

    // Spoofed asset rejected even for OFF_DUTY
    expect(fn () => app(RecordDutyStatusTransitionAction::class)->execute(
        user: $operator,
        nextStatus: DutyStatus::OFF_DUTY,
        operationalAssetId: $unrelatedAsset->id,
        dispatchJobId: $job->id,
    ))->toThrow(ValidationException::class);

    // Off-duty using asset/job recorded on shift succeeds
    $completed = app(RecordDutyStatusTransitionAction::class)->execute(
        user: $operator,
        nextStatus: DutyStatus::OFF_DUTY,
        operationalAssetId: $asset->id,
        dispatchJobId: $job->id,
    );
    expect($completed->status)->toBe(ShiftStatus::COMPLETED);

    // Certify completed shift using asset/job recorded on shift succeeds
    $certified = app(CertifyAndCompleteShiftAction::class)->execute(
        user: $operator,
        certificationStatement: 'I certify my duty logs are true and accurate.',
        operationalAssetId: $asset->id,
        dispatchJobId: $job->id,
    );
    expect($certified?->is_certified)->toBeTrue();
});

it('force-closes an open shift without forging certification, releases unit link, and audits', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-FC-01',
        'name' => 'Force Close Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $link = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_at' => now()->subHours(3),
    ]);
    $shift = OperatorShift::query()->create([
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'status' => ShiftStatus::LOCKED_OUT,
        'started_at' => now()->subHours(12),
        'operating_minutes' => 580,
    ]);
    $activeLog = OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id,
        'user_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'duty_status' => DutyStatus::OPERATING,
        'started_at' => now()->subMinutes(30),
        'occurred_at' => now()->subMinutes(30),
        'accepted_at' => now()->subMinutes(30),
    ]);

    // Operator forbidden
    $this->actingAs($operator)
        ->postJson("/operations/hos-shifts/{$shift->id}/force-close", ['reason' => 'Operator attempt'])
        ->assertForbidden();

    // Short reason rejected
    $this->actingAs($manager)
        ->postJson("/operations/hos-shifts/{$shift->id}/force-close", ['reason' => 'short'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('reason');

    // Ended_at before active log rejected
    $this->actingAs($manager)
        ->postJson("/operations/hos-shifts/{$shift->id}/force-close", [
            'reason' => 'Closing stale locked shift',
            'ended_at' => now()->subHours(2)->toIso8601String(),
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('ended_at');

    // Valid force-close
    $this->actingAs($manager)
        ->postJson("/operations/hos-shifts/{$shift->id}/force-close", [
            'reason' => 'Operator phone lost; verified yard exit at gate.',
        ])
        ->assertOk()
        ->assertJsonPath('data.status.value', 'completed')
        ->assertJsonPath('data.is_certified', false)
        ->assertJsonPath('data.operating_minutes', 610);

    expect($activeLog->fresh()->ended_at)->not->toBeNull()
        ->and($shift->fresh()->is_certified)->toBeFalse()
        ->and($shift->fresh()->dutyLogs()->where('duty_status', DutyStatus::OFF_DUTY->value)->where('duration_minutes', 0)->exists())->toBeTrue()
        ->and($link->fresh()->released_at)->not->toBeNull()
        ->and($link->fresh()->release_reason)->toBe(UnitLinkReleaseReason::OfficeOverride);

    $this->assertDatabaseHas('audit_events', [
        'action' => 'hos.shift_force_closed',
        'subject_id' => (string) $shift->id,
        'actor_id' => $manager->id,
    ]);
});
