<?php

declare(strict_types=1);

use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['name' => 'Maria Manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->manager->givePermissionTo(PermissionName::AssignmentsOverride->value);
    $this->ramon = replacementWorker('Ramon');
    $this->relief = replacementWorker('Rosa');
    $this->job = replacementJob($this->manager, 'SHIFT-1', $this->ramon);
});

function replacementWorker(string $name): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    $user->personnelProfile()->create(['availability_status' => 'available']);
    $user->personnelCredentials()->create([
        'kind' => 'driver_license', 'credential_number' => 'DL-'.$user->id, 'credential_type' => 'Professional', 'status' => 'active',
        'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(),
    ]);

    return $user;
}

function replacementJob(User $manager, string $reference, User $worker, string $status = 'working'): DispatchJob
{
    $job = DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Client', 'title' => 'Haul', 'site' => 'Taguig', 'priority' => 'routine', 'status' => $status,
        'scheduled_start' => now()->subHour(), 'scheduled_end' => now()->addHours(4), 'created_by' => $manager->id, 'version' => 1,
    ]);
    $job->personnelAssignments()->create(['user_id' => $worker->id, 'assignment_type' => 'driver', 'assigned_by' => $manager->id, 'response_status' => 'accepted']);

    return $job;
}

function replacementShift(User $user, ?DispatchJob $job, ShiftStatus $status = ShiftStatus::ACTIVE): OperatorShift
{
    return OperatorShift::query()->create(['user_id' => $user->id, 'dispatch_job_id' => $job?->id, 'status' => $status, 'started_at' => now()->subHours(2)]);
}

/** @return array<string, mixed> */
function replacementPayload(): array
{
    return [
        'version' => 1, 'reason' => 'Relief', 'end_personnel_assignment_ids' => [test()->job->personnelAssignments()->sole()->id],
        'personnel' => [['user_id' => test()->relief->id, 'assignment_type' => 'driver']],
    ];
}

/** @return list<array<string, mixed>>|null */
function replacementNotice(User $actor): ?array
{
    test()->actingAs($actor)->post('/operations/dispatch-jobs/'.test()->job->id.'/reassign', replacementPayload())->assertSessionHasNoErrors();

    return session('flash')['open_shifts'] ?? null;
}

it('names the replaced person whose shift is still open, with a way to their hours, and leaves the shift alone', function (?string $on, ShiftStatus $status): void {
    $shift = replacementShift($this->ramon, $on === null ? null : $this->job, $status);
    $before = $shift->fresh()->getAttributes();

    expect(replacementNotice($this->manager))->toBe([[
        'user_id' => $this->ramon->id, 'name' => 'Ramon',
        'hours_url' => "/?view=reports&report=hours&operator_id={$this->ramon->id}&days=all", 'can_close' => true,
    ]])
        ->and(session('flash')['message'])->toBe('Assignments were updated for SHIFT-1.')
        ->and($shift->fresh()->getAttributes())->toBe($before);
    $this->get("/?view=reports&report=hours&operator_id={$this->ramon->id}&days=all")->assertOk();
})->with([['this job', ShiftStatus::ACTIVE], [null, ShiftStatus::ON_BREAK], ['this job', ShiftStatus::LOCKED_OUT]]);

it('says nothing when no shift is open', function (): void {
    replacementShift($this->ramon, $this->job, ShiftStatus::COMPLETED);
    replacementShift($this->relief, null);

    expect(replacementNotice($this->manager))->toBeNull()->and(session('flash'))->not->toHaveKey('open_shifts');
});

it('leaves out a shift on another job only while the person still works there', function (string $case, bool $isNamed): void {
    $other = replacementJob($this->manager, 'SHIFT-2', $this->ramon, $case === 'finished' ? 'completed' : 'working');
    replacementShift($this->ramon, $other);
    match ($case) {
        'left it' => $other->personnelAssignments()->update(['active_until' => now()->subMinute()]),
        'someone else is on it' => $other->personnelAssignments()->update(['user_id' => User::factory()->create()->id]),
        'archived' => $other->delete(),
        default => null,
    };

    expect(replacementNotice($this->manager) !== null)->toBe($isNamed);
})->with([['still on it', false], ['left it', true], ['someone else is on it', true], ['archived', true], ['finished', true]]);

it('gives the same message when a project crew change takes someone off a running shift', function (string $status, bool $isNamed): void {
    foreach ([$this->ramon, $this->relief] as $worker) {
        $worker->personnelCredentials()->create(['kind' => 'operator_certification', 'credential_number' => 'OP-'.$worker->id, 'credential_type' => 'TESDA', 'status' => 'active', 'expires_at' => now()->addYear()]);
    }
    $this->job->update(['status' => $status]);
    $plan = ProjectPlan::query()->create(['source_reference' => 'P-1', 'name' => 'Bridge', 'client' => 'Client', 'site' => 'Taguig', 'status' => 'approved', 'version' => 1, 'approved_version' => 1, 'created_by' => $this->manager->id, 'approved_by' => $this->manager->id, 'approved_at' => now()]);
    $phase = $plan->phases()->create(['name' => 'Haul', 'kind' => 'operations', 'starts_at' => now()->subDay(), 'ends_at' => now()->addMonth(), 'coverage' => ['driver' => 1, 'crane_operator' => 0]]);
    $projectShift = $phase->shifts()->create(['dispatch_job_id' => $this->job->id, 'confirmed_plan_version' => 1])->refresh();
    $shift = replacementShift($this->ramon, $this->job);
    $before = $shift->fresh()->getAttributes();
    $save = fn (User $driver) => $this->actingAs($this->manager)->post("/operations/project-plans/{$plan->id}/shifts/{$projectShift->id}/roster", [
        'version' => $plan->refresh()->version, 'shift_version' => $projectShift->refresh()->version,
        'personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']], 'reason' => 'Relief',
    ])->assertSessionHasNoErrors();

    $save($this->ramon);
    expect(session('flash'))->not->toHaveKey('open_shifts');

    $save($this->relief);
    expect(session('flash')['message'])->toBe('Crew change saved.')
        ->and(session('flash')['open_shifts'] ?? null)->toBe($isNamed ? [[
            'user_id' => $this->ramon->id, 'name' => 'Ramon',
            'hours_url' => "/?view=reports&report=hours&operator_id={$this->ramon->id}&days=all", 'can_close' => true,
        ]] : null)
        ->and($shift->fresh()->getAttributes())->toBe($before);
})->with([['working', true], ['scheduled', false]]);

it('gives no link to someone without the Hours report', function (): void {
    replacementShift($this->ramon, $this->job);
    $actor = User::factory()->create();
    $actor->givePermissionTo([PermissionName::AssignmentsReassign->value, PermissionName::AssignmentsOverride->value, PermissionName::AssignmentsViewAll->value, PermissionName::DispatchViewAll->value]);

    expect(replacementNotice($actor))->toBe([['user_id' => $this->ramon->id, 'name' => 'Ramon', 'hours_url' => null, 'can_close' => false]]);
});

it('tells the approver when the change is applied, not the requester when it is asked for', function (): void {
    replacementShift($this->ramon, $this->job);
    $requester = User::factory()->create();
    $requester->givePermissionTo([PermissionName::AssignmentsReassign->value, PermissionName::AssignmentsViewAll->value, PermissionName::DispatchViewAll->value]);

    expect(replacementNotice($requester))->toBeNull();

    $this->actingAs($this->manager)->post('/operations/approval-requests/'.ApprovalRequest::query()->sole()->id.'/decision', ['status' => 'approved', 'reason' => 'Agreed'])->assertSessionHasNoErrors();
    expect(session('flash')['open_shifts'][0]['user_id'])->toBe($this->ramon->id)
        ->and(OperatorShift::query()->sole()->status)->toBe(ShiftStatus::ACTIVE);
});

it('says nothing when the request is rejected', function (): void {
    replacementShift($this->ramon, $this->job);
    $requester = User::factory()->create();
    $requester->givePermissionTo([PermissionName::AssignmentsReassign->value, PermissionName::AssignmentsViewAll->value, PermissionName::DispatchViewAll->value]);
    replacementNotice($requester);

    $this->actingAs($this->manager)->post('/operations/approval-requests/'.ApprovalRequest::query()->sole()->id.'/decision', ['status' => 'rejected', 'reason' => 'No'])->assertSessionHasNoErrors();
    expect(session('flash'))->not->toHaveKey('open_shifts');
});
