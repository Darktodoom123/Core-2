<?php

declare(strict_types=1);

use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Support\WorkspaceRecordData;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo(Carbon::parse('2026-12-01 10:00:00', 'Asia/Manila'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['name' => 'Roster manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

/**
 * @param  list<array{0: string, 1?: array<string, mixed>}>  $credentials
 * @param  array<string, mixed>  $attributes
 */
function rosterOperator(string $name, ?string $availability, array $credentials = [], array $attributes = []): User
{
    $user = User::factory()->create(['name' => $name, ...$attributes]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    if ($availability !== null) {
        $user->personnelProfile()->create(['availability_status' => $availability]);
    }
    foreach ($credentials as $index => $credential) {
        $user->personnelCredentials()->create([
            'kind' => $credential[0],
            'credential_number' => "ROSTER-{$user->id}-{$index}",
            'credential_type' => 'Roster credential',
            'status' => 'active',
            ...($credential[1] ?? []),
        ]);
    }

    return $user;
}

/** @return array<string, array<string, mixed>> keyed by name */
function rosterFor(User $viewer): array
{
    $users = app(WorkspaceRecordData::class)->fetchDispatchResourceUsers($viewer);

    return collect(OperationsWorkspaceViewModel::dispatchResourceUsers($users))->keyBy('name')->all();
}

function rosterReadiness(User $viewer, User $operator): array
{
    return rosterFor($viewer)[$operator->name]['readiness'];
}

it('tells Today who cannot be assigned, with the same answer as the roster', function (): void {
    rosterOperator('Ready Person', 'available', [['operator_certification']]);
    rosterOperator('Leave Person', 'on_leave', [['operator_certification']]);
    rosterOperator('No Credential', 'available');

    $held = [];
    $this->actingAs($this->manager)->get('/')->assertInertia(function (Assert $page) use (&$held): void {
        $page->reloadOnly('crewStanding', function (Assert $partial) use (&$held): void {
            $partial->where('crewStanding.total', 3);
            $held = $partial->toArray()['props']['crewStanding']['held'];
        });
    });

    $roster = array_filter(rosterFor($this->manager), static fn (array $row): bool => in_array($row['readiness']['state'], ['blocked', 'unavailable'], true));

    expect(array_column($held, 'reason', 'name'))->toBe([
        'Leave Person' => 'On leave',
        'No Credential' => 'No operator certification or driver licence recorded',
    ])->and(array_column($held, 'name'))->toBe(array_keys($roster));
});

it('blocks an operator with no credential of any kind', function (): void {
    $operator = rosterOperator('No Credential', 'available');

    expect(rosterReadiness($this->manager, $operator))
        ->state->toBe('blocked')
        ->reason->toBe('No operator certification or driver licence recorded')
        ->roles->toBe([
            ['type' => 'crane_operator', 'label' => 'Crane operator', 'eligible' => false, 'reason' => 'No operator certification recorded'],
            ['type' => 'driver', 'label' => 'Driver', 'eligible' => false, 'reason' => 'No driver licence recorded'],
        ]);
});

it('marks a certified available operator ready and names what they can be assigned as', function (): void {
    $operator = rosterOperator('Certified', 'available', [['operator_certification']]);

    $readiness = rosterReadiness($this->manager, $operator);

    expect($readiness)->state->toBe('ready')->reason->toBeNull()
        ->and(array_column($readiness['roles'], 'eligible', 'type'))->toBe(['crane_operator' => true, 'driver' => false]);
});

it('does not call an operator ready when availability is not recorded or not available', function (): void {
    $unrecorded = rosterOperator('Unrecorded', null, [['operator_certification']]);
    $assigned = rosterOperator('Marked Assigned', 'assigned', [['driver_license']]);

    expect(rosterReadiness($this->manager, $unrecorded))
        ->state->toBe('check')->reason->toBe('Availability not recorded')
        ->and(rosterReadiness($this->manager, $assigned))
        ->state->toBe('check')->reason->toBe('Availability recorded as assigned');
});

it('blocks credentials that are expired, inactive or not yet valid and says which', function (): void {
    $expired = rosterOperator('Expired', 'available', [['operator_certification', ['expires_at' => '2026-11-12']]]);
    $revoked = rosterOperator('Revoked', 'available', [['driver_license', ['status' => 'revoked']]]);
    $future = rosterOperator('Future', 'available', [['operator_certification', ['issued_at' => '2026-12-02']]]);
    $lastDay = rosterOperator('Last Day', 'available', [['operator_certification', ['expires_at' => '2026-12-01']]]);

    expect(rosterReadiness($this->manager, $expired))
        ->state->toBe('blocked')->reason->toBe('Operator certification expired 12 Nov 2026')
        ->and(rosterReadiness($this->manager, $revoked))
        ->state->toBe('blocked')->reason->toBe('Driver licence is not active')
        ->and(rosterReadiness($this->manager, $future))
        ->state->toBe('blocked')->reason->toBe('Operator certification is not valid yet')
        ->and(rosterReadiness($this->manager, $lastDay))
        ->state->toBe('ready');
});

it('judges credential dates against the Manila calendar day', function (): void {
    $this->travelTo(Carbon::parse('2026-12-02 01:00:00', 'Asia/Manila'));
    $operator = rosterOperator('Past Midnight', 'available', [['operator_certification', ['expires_at' => '2026-12-01']]]);

    expect(rosterReadiness($this->manager, $operator))->state->toBe('blocked');
});

it('reports leave and unavailability, and blocks suspended or inactive accounts', function (): void {
    $leave = rosterOperator('Leave', 'on_leave', [['operator_certification']]);
    $unavailable = rosterOperator('Unavailable', 'unavailable', [['operator_certification']]);
    $suspended = rosterOperator('Suspended', 'available', [['operator_certification']], ['suspended_at' => now()]);
    $inactive = rosterOperator('Inactive', 'available', [['operator_certification']], ['is_active' => false]);

    expect(rosterReadiness($this->manager, $leave))->state->toBe('unavailable')->reason->toBe('On leave')
        ->and(rosterReadiness($this->manager, $unavailable))->state->toBe('unavailable')->reason->toBe('Unavailable')
        ->and(rosterReadiness($this->manager, $suspended))->state->toBe('blocked')->reason->toBe('Account is suspended')
        ->and(rosterReadiness($this->manager, $inactive))->state->toBe('blocked')->reason->toBe('Account is inactive');
});

it('lists Operators only, even when another role holds a credential', function (): void {
    $this->manager->personnelProfile()->create(['availability_status' => 'available']);
    $this->manager->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'MANAGER-CERT',
        'credential_type' => 'Roster credential',
        'status' => 'active',
    ]);
    $admin = User::factory()->create(['name' => 'Roster admin']);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    rosterOperator('Only Operator', 'available');

    expect(array_keys(rosterFor($this->manager)))->toBe(['Only Operator']);
});

it('agrees with the assignment picker for every state on a job without conflicts', function (): void {
    rosterOperator('Ready', 'available', [['operator_certification'], ['driver_license']]);
    rosterOperator('Check', null, [['operator_certification']]);
    rosterOperator('Assigned', 'assigned', [['driver_license']]);
    rosterOperator('Leave', 'on_leave', [['operator_certification']]);
    rosterOperator('Unavailable', 'unavailable', [['driver_license']]);
    rosterOperator('Missing', 'available');
    rosterOperator('Expired', 'available', [['operator_certification', ['expires_at' => '2026-11-12']]]);
    rosterOperator('Suspended', 'available', [['operator_certification']], ['suspended_at' => now()]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ROSTER-1',
        'client' => 'Test client',
        'title' => 'Roster agreement',
        'site' => 'Test site',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(5),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'version' => 1,
        'created_by' => $this->manager->id,
    ]);
    $eligibility = app(DispatchResourceEligibility::class);
    $users = app(WorkspaceRecordData::class)->fetchDispatchResourceUsers($this->manager);

    expect($users)->toHaveCount(8);
    foreach ($users as $user) {
        foreach ($eligibility->standing($user)['roles'] as $role) {
            expect($role['eligible'])->toBe(
                $eligibility->personnel($user->fresh(), $role['type'], $job)['eligible'],
                "{$user->name} as {$role['type']}",
            );
        }
    }
});

it('keeps the roster payload free of personal data and its query count flat', function (): void {
    rosterOperator('First', 'available', [['operator_certification']]);
    $count = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        rosterFor($this->manager->fresh());
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    };
    rosterFor($this->manager);
    $single = $count();

    foreach (range(2, 8) as $number) {
        rosterOperator("Operator {$number}", 'available', [['driver_license']]);
    }

    expect($count())->toBe($single);
    expect(rosterFor($this->manager)['First'])->not->toHaveKeys(['email', 'phone', 'username', 'employee_number', 'credentials'])
        ->and(json_encode(rosterFor($this->manager)))->not->toContain('ROSTER-');
});
