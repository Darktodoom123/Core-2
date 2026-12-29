<?php

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->freezeSecond();
    $this->manager = User::factory()->create(['name' => 'Elena Morales']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->noel = User::factory()->create(['name' => 'Noel Castillo']);
    $this->jayson = User::factory()->create(['name' => 'Jayson dela Cruz']);
});

function activityJob(User $manager, string $status): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'ACTIVITY-'.(DispatchJob::query()->count() + 1), 'client' => 'Client', 'title' => 'Lift', 'site' => 'Taguig', 'priority' => 'routine',
        'status' => $status, 'scheduled_start' => now()->subHours(2), 'scheduled_end' => now()->addHours(6), 'created_by' => $manager->id,
    ]);
}

/** A person row as it stands after the change: assigned `$hoursAgo`, then declined, replaced or still on the job. */
function activityCrew(DispatchJob $job, User $person, int $hoursAgo, array $extra = [], string $type = 'crane_operator'): void
{
    $job->personnelAssignments()->create([
        'user_id' => $person->id, 'assignment_type' => $type, 'assigned_by' => $job->created_by, 'active_from' => $job->scheduled_start, ...$extra,
    ])->forceFill(['created_at' => now()->subHours($hoursAgo)])->save();
}

function activityUnit(DispatchJob $job, string $code, int $hoursAgo, array $extra = []): void
{
    $unit = OperationalAsset::query()->create(['code' => $code, 'name' => "{$code} crane", 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $unit->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $job->created_by, ...$extra,
    ])->forceFill(['created_at' => now()->subHours($hoursAgo)])->save();
}

/** @return list<array{string, string|null, string|null}> title, detail and time, newest first */
function activityOf(User $viewer, DispatchJob $job, string $prop): array
{
    $items = test()->actingAs($viewer)->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps($prop);

    return array_map(static fn (array $item): array => [$item['title'], $item['detail'], $item['recorded_at']], $items);
}

it('tells who was assigned, declined, replaced and taken off, with units', function (string $status, string $prop): void {
    $job = activityJob($this->manager, $status);
    $ago = static fn (int $hours): string => now()->subHours($hours)->toIso8601String();
    activityCrew($job, $this->noel, 9, ['response_status' => 'rejected', 'response_reason' => 'sick today', 'responded_at' => now()->subHours(7), 'active_until' => now()->subHours(7)]);
    activityUnit($job, 'CRN-201', 8, ['active_until' => now()->subHours(3)]);
    activityCrew($job, $this->jayson, 6, ['active_until' => now()->subHours(2)]);
    activityCrew($job, $this->noel, 1, type: 'driver');

    expect(activityOf($this->manager, $job, $prop))->toBe([
        ['Noel Castillo assigned as driver', 'By Elena Morales', $ago(1)],
        ['Jayson dela Cruz taken off the job', null, $ago(2)],
        ['CRN-201 taken off the job', null, $ago(3)],
        ['Jayson dela Cruz assigned as crane operator', 'By Elena Morales', $ago(6)],
        ['Noel Castillo declined: sick today', null, $ago(7)],
        ['CRN-201 assigned as mobile crane', 'By Elena Morales', $ago(8)],
        ['Noel Castillo assigned as crane operator', 'By Elena Morales', $ago(9)],
    ]);
})->with([['working', 'execution.activity'], ['scheduled', 'assignment_activity']]);

it('lists an acceptance with the time the crew answered, and none without an answer', function (string $status, string $prop): void {
    $job = activityJob($this->manager, $status);
    activityCrew($job, $this->noel, 9, ['response_status' => 'accepted', 'responded_at' => now()->subHours(2)]);
    activityCrew($job, $this->jayson, 8, ['response_status' => 'pending'], 'driver');

    expect(activityOf($this->manager, $job, $prop))->toBe([
        ['Noel Castillo accepted', null, now()->subHours(2)->toIso8601String()],
        ['Jayson dela Cruz assigned as driver', 'By Elena Morales', now()->subHours(8)->toIso8601String()],
        ['Noel Castillo assigned as crane operator', 'By Elena Morales', now()->subHours(9)->toIso8601String()],
    ]);
})->with([['dispatched', 'execution.activity'], ['scheduled', 'assignment_activity']]);

it('does not call the end of the job a crew change', function (): void {
    $job = activityJob($this->manager, 'working');
    activityCrew($job, $this->jayson, 5, ['active_until' => now()->subMinute()]);
    $job->forceFill(['status' => 'completed', 'completed_at' => now()->subMinute()])->save();

    expect(array_column(activityOf($this->manager, $job, 'execution.activity'), 0))->toBe(['Jayson dela Cruz assigned as crane operator']);
});

it('sends an empty list for a job nobody was ever on', function (): void {
    expect(activityOf($this->manager, activityJob($this->manager, 'draft'), 'assignment_activity'))->toBe([]);
});

it('shows someone who may only see their own assignments their own rows', function (): void {
    $job = activityJob($this->manager, 'working');
    $viewer = User::factory()->create(['name' => 'Own Viewer']);
    $viewer->syncRoles([RoleName::OperationsManager->value]);
    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo(PermissionName::AssignmentsViewAll->value);
    activityCrew($job, $this->noel, 9, ['response_status' => 'rejected', 'response_reason' => 'family matter', 'responded_at' => now()->subHours(7), 'active_until' => now()->subHours(7)]);
    activityUnit($job, 'CRN-201', 8);
    activityCrew($job, $viewer, 6);

    expect(array_column(activityOf($viewer, $job, 'execution.activity'), 0))->toBe(['Own Viewer assigned as crane operator']);
});

it('asks the same number of questions however often the crew changed', function (): void {
    $asked = function (DispatchJob $job): int {
        activityOf($this->manager, $job, 'execution.activity');
        DB::flushQueryLog();
        DB::enableQueryLog();
        activityOf($this->manager, $job, 'execution.activity');
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    };
    $few = activityJob($this->manager, 'working');
    $many = activityJob($this->manager, 'working');
    foreach ([[$few, 1], [$many, 6]] as [$job, $times]) {
        for ($i = 0; $i < $times; $i++) {
            $ended = ['active_until' => now()->subMinutes(5)];
            activityCrew($job, User::factory()->create(), 3, $ended);
            activityUnit($job, "U-{$job->id}-{$i}", 3, $ended);
        }
    }

    expect($asked($many))->toBe($asked($few));
});
