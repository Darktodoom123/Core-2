<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\Support\AssignmentFixtures as Fix;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo(Fix::at('2026-12-28 10:00'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = Fix::manager();
    $this->actingAs($this->manager);
    $this->operator = Fix::operator('Noel Castillo');
    $this->crew = static fn (int $operators, int $drivers = 0): array => ['resource_requirements' => ['personnel' => ['crane_operator' => $operators, 'driver' => $drivers]]];
});

function openJobsUrl(User $person): string
{
    return "/operations/dispatch-resources/operators/{$person->id}/open-jobs";
}

/** @return array<string, mixed> */
function personnelPrefill(int $jobId, string $query): mixed
{
    return test()->get("/operations/dispatch-jobs/{$jobId}?assign=1&{$query}")->assertOk()->inertiaProps('personnel_prefill');
}

it('lists jobs still short of crew, the ones this person fits first, soonest first', function (): void {
    $busy = Fix::job($this->manager, 'DSP-BUSY', '2026-12-29 08:00', '2026-12-29 12:00', ($this->crew)(1));
    Fix::assign($busy, $this->operator);
    $clash = Fix::job($this->manager, 'DSP-CLASH', '2026-12-29 09:00', '2026-12-29 11:00', ($this->crew)(1));
    $later = Fix::job($this->manager, 'DSP-LATER', '2027-01-03 08:00', '2027-01-03 12:00', ['status' => DispatchStatus::Draft]);
    $soon = Fix::job($this->manager, 'DSP-SOON', '2026-12-30 08:00', '2026-12-30 12:00', ($this->crew)(2, 1));
    Fix::assign($soon, Fix::operator('Someone Else'));
    $full = Fix::job($this->manager, 'DSP-FULL', '2026-12-30 08:00', '2026-12-30 12:00', ($this->crew)(1));
    Fix::assign($full, Fix::operator('Another One'));
    Fix::job($this->manager, 'DSP-UNDATED', values: ($this->crew)(1));
    Fix::job($this->manager, 'DSP-PAST', '2026-12-27 08:00', '2026-12-27 12:00', ($this->crew)(1));
    Fix::job($this->manager, 'DSP-RUNNING', '2026-12-28 08:00', '2026-12-28 18:00', [...($this->crew)(1), 'status' => DispatchStatus::Working]);

    $response = $this->getJson(openJobsUrl($this->operator))->assertOk();

    expect($response->json('data.*.reference'))->toBe(['DSP-SOON', 'DSP-LATER', 'DSP-CLASH'])
        ->and($response->json('total'))->toBe(3)
        ->and($response->json('data.0'))->toBe([
            'id' => $soon->id, 'reference' => 'DSP-SOON', 'title' => 'Work DSP-SOON', 'client' => 'Client Co', 'site' => 'Taguig yard',
            'starts_at' => Fix::at('2026-12-30 08:00')->toIso8601String(), 'ends_at' => Fix::at('2026-12-30 12:00')->toIso8601String(),
            'needs' => '1 crane operator and 1 driver', 'eligible' => true, 'reason' => null, 'assignment_type' => 'crane_operator',
        ])
        ->and($response->json('data.1'))->toMatchArray(['id' => $later->id, 'needs' => 'Crew', 'eligible' => true])
        ->and($response->json('data.2'))->toMatchArray(['id' => $clash->id, 'needs' => '1 crane operator', 'eligible' => false, 'reason' => 'Schedule overlaps dispatch DSP-BUSY.']);
});

it('offers the role the person can take, and says why when only another role is needed', function (): void {
    $driver = Fix::operator('Driver Only', credentials: ['driver_license' => []]);
    Fix::job($this->manager, 'DSP-BOTH', '2026-12-30 08:00', '2026-12-30 12:00', ($this->crew)(1, 2));
    Fix::job($this->manager, 'DSP-CRANE', '2026-12-31 08:00', '2026-12-31 12:00', ($this->crew)(1));

    $data = $this->getJson(openJobsUrl($driver))->assertOk()->json('data');

    expect($data[0])->toMatchArray(['reference' => 'DSP-BOTH', 'assignment_type' => 'driver', 'eligible' => true, 'needs' => '1 crane operator and 2 drivers'])
        ->and($data[1])->toMatchArray(['reference' => 'DSP-CRANE', 'assignment_type' => 'crane_operator', 'eligible' => false, 'reason' => 'Operator certification is missing.']);
});

it('counts a place left by a decline on a job without a crew plan', function (): void {
    $job = Fix::job($this->manager, 'DSP-DECLINED', '2026-12-30 08:00', '2026-12-30 12:00');
    Fix::assign($job, Fix::operator('Stays On'));
    Fix::decline($job, Fix::operator('Said No', credentials: ['driver_license' => []]), 'driver');

    $driver = Fix::operator('Driver', credentials: ['driver_license' => []]);

    expect($this->getJson(openJobsUrl($driver))->json('data.0'))->toMatchArray(['reference' => 'DSP-DECLINED', 'needs' => '1 driver', 'assignment_type' => 'driver', 'eligible' => true]);
});

it('returns at most 20 jobs and the real total, with a flat number of queries', function (): void {
    $add = fn (int $n) => Fix::job($this->manager, "DSP-N{$n}", '2026-12-30 08:00', '2026-12-30 12:00', ($this->crew)(1));
    $add(1);
    $one = Fix::queries(fn () => $this->getJson(openJobsUrl($this->operator))->assertOk());
    array_map($add, range(2, 23));

    expect(Fix::queries(fn () => $this->getJson(openJobsUrl($this->operator))->assertOk()))->toBe($one);
    $this->getJson(openJobsUrl($this->operator))->assertJsonCount(20, 'data')->assertJsonPath('total', 23);
});

it('is for people who may assign, and only about operators', function (): void {
    $this->getJson(openJobsUrl($this->manager))->assertNotFound();
    $this->getJson('/operations/dispatch-resources/operators/999999/open-jobs')->assertNotFound();
    $this->getJson('/operations/dispatch-resources/operators/abc/open-jobs')->assertNotFound();
    $this->actingAs($this->operator)->getJson(openJobsUrl($this->operator))->assertForbidden();
    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo(PermissionName::AssignmentsCreate->value);
    $this->actingAs($this->manager->fresh())->getJson(openJobsUrl($this->operator))->assertForbidden();
});

it('hands the picker the chosen person without assigning anyone', function (): void {
    $job = Fix::job($this->manager, 'DSP-PICK', '2026-12-30 08:00', '2026-12-30 12:00', ($this->crew)(1));

    $prefill = personnelPrefill($job->id, "personnel={$this->operator->id}&assignment_type=crane_operator");

    expect($prefill['notice'])->toBeNull()
        ->and($prefill['person'])->toMatchArray(['id' => $this->operator->id, 'name' => 'Noel Castillo', 'assignment_type' => 'crane_operator', 'eligible' => true, 'warnings' => []])
        ->toHaveKeys(['hos_summary', 'on_job_now', 'declined_this_job', 'credential'])
        ->and($job->personnelAssignments()->count())->toBe(0);
});

it('says plainly why the chosen person is not ticked', function (): void {
    $job = Fix::job($this->manager, 'DSP-PICK', '2026-12-30 08:00', '2026-12-30 12:00', ($this->crew)(1));
    $notice = fn (User $person, string $type = 'crane_operator'): array => personnelPrefill($job->id, "personnel={$person->id}&assignment_type={$type}");
    $suspended = Fix::operator('Sam Suspended');
    $suspended->forceFill(['suspended_at' => now()])->save();

    expect($notice($this->operator, 'driver'))->toBe(['person' => null, 'notice' => 'Noel Castillo was not ticked. Driver license is missing.'])
        ->and($notice($suspended))->toBe(['person' => null, 'notice' => 'Sam Suspended was not ticked. Account is Suspended.'])
        ->and($notice($this->manager))->toBe(['person' => null, 'notice' => 'That person cannot be assigned to a dispatch.']);

    Fix::assign($job, $this->operator);
    expect($notice($this->operator)['notice'])->toBe('Noel Castillo is already on this dispatch.')
        ->and($notice(Fix::operator('Too Late'))['notice'])->toBe('Too Late was not ticked. This dispatch already has every crane operator it needs.');

    $job->update(['status' => DispatchStatus::Dispatched]);
    expect($notice(Fix::operator('Even Later'))['notice'])->toBe('Crew cannot be added to this dispatch now. Use Reassign to change it.');
});

it('ignores a personnel value that is not one person, and never tells an operator about a colleague', function (): void {
    $job = Fix::job($this->manager, 'DSP-PICK', '2026-12-30 08:00', '2026-12-30 12:00');

    expect(personnelPrefill($job->id, "personnel[]={$this->operator->id}"))->toBeNull()
        ->and(personnelPrefill($job->id, 'personnel=abc'))->toBeNull()
        ->and(personnelPrefill($job->id, 'personnel=99999999999999999999999'))->toBeNull()
        ->and(personnelPrefill($job->id, "personnel={$this->operator->id}&assignment_type[]=driver")['person']['assignment_type'])->toBe('crane_operator');

    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo(PermissionName::AssignmentsViewAll->value);
    $this->actingAs($this->manager->fresh());
    expect(personnelPrefill($job->id, "personnel={$this->operator->id}"))->toBeNull();
});
