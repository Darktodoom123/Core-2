<?php

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo(CarbonImmutable::parse('2026-12-28 17:00', 'Asia/Manila'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['name' => 'Caution manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

function cautionOperator(string $name, ?float $hoursToday = null): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    $user->personnelProfile()->create(['availability_status' => 'available']);
    $user->personnelCredentials()->create([
        'kind' => 'operator_certification', 'credential_number' => "OP-{$user->id}", 'credential_type' => 'NC II', 'status' => 'active',
        'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(),
    ]);

    if ($hoursToday !== null) {
        $from = now()->subMinutes((int) round($hoursToday * 60));
        $shift = OperatorShift::query()->create(['user_id' => $user->id, 'status' => ShiftStatus::ACTIVE, 'started_at' => $from]);
        $shift->dutyLogs()->create(['user_id' => $user->id, 'duty_status' => DutyStatus::OPERATING, 'started_at' => $from, 'occurred_at' => $from]);
    }

    return $user;
}

/** @param list<User> $crew */
function cautionJob(User $manager, array $crew, ?CarbonImmutable $start = null, string $status = 'scheduled', float $hours = 4): DispatchJob
{
    $start ??= CarbonImmutable::now()->addHour();
    $job = DispatchJob::query()->create([
        'reference' => 'CAUTION-'.(DispatchJob::query()->count() + 1), 'client' => 'Client', 'title' => 'Lift', 'site' => 'Taguig', 'priority' => 'routine',
        'status' => $status, 'scheduled_start' => $start, 'scheduled_end' => $start->addMinutes((int) ($hours * 60)), 'created_by' => $manager->id,
    ]);
    foreach ($crew as $person) {
        $job->personnelAssignments()->create([
            'user_id' => $person->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $manager->id, 'active_from' => $start, 'response_status' => 'accepted',
        ]);
    }
    $unit = OperationalAsset::query()->create(['code' => "CRN-{$job->id}", 'name' => 'Crane', 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    clearDispatchAsset($unit);
    $job->assetAssignments()->create(['operational_asset_id' => $unit->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $manager->id]);

    return $job;
}

/** @return array{ready: bool, blockers: list<string>, warnings: list<array<string, mixed>>} */
function cautionActivation(User $viewer, DispatchJob $job): array
{
    return test()->actingAs($viewer)->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps('activation');
}

it('warns about hours near the limit and an open SOS without blocking the activation', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.1);
    $fresh = cautionOperator('Noel Castillo', 4);
    SosIncident::factory()->create(['reporter_id' => $tired->id, 'status' => SosIncidentStatus::Acknowledged]);
    SosIncident::factory()->create(['reporter_id' => $fresh->id, 'status' => SosIncidentStatus::Resolved]);
    $job = cautionJob($this->manager, [$tired, $fresh], hours: 0.5);

    $activation = cautionActivation($this->manager, $job);
    $picker = collect(app(PersonnelCandidateQuery::class)->page($job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel']))->data)
        ->firstWhere('name', 'Arturo Domingo')['warnings'];

    expect($activation['ready'])->toBeTrue()
        ->and($activation['blockers'])->toBe([])
        ->and($activation['warnings'])->toBe([
            [
                'user_id' => $tired->id, 'name' => 'Arturo Domingo', 'code' => 'open_sos', 'severity' => 'danger',
                'message' => 'SOS active', 'summary' => 'Arturo Domingo has an active SOS',
            ],
            [
                'user_id' => $tired->id, 'name' => 'Arturo Domingo', 'code' => 'hos_warning_9h', 'severity' => 'warning',
                'message' => 'At 9.1 h of 10 h DOLE-OSHC shift limit today (9 h warning).', 'summary' => 'Arturo Domingo has 9.1 of 10 h today',
            ],
        ])
        ->and($activation['warnings'][1]['message'])->toBe($picker[0]['message']);
});

it('says first who is over the limit, in words about the phone, and still blocks nothing', function (): void {
    $near = cautionOperator('Noel Castillo', 9.1);
    $over = cautionOperator('Arturo Domingo', 12.2);

    $activation = cautionActivation($this->manager, cautionJob($this->manager, [$near, $over], hours: 0.5));

    expect($activation['ready'])->toBeTrue()
        ->and($activation['warnings'][0])->toBe([
            'user_id' => $over->id, 'name' => 'Arturo Domingo', 'code' => 'hos_cap_reached_10h', 'severity' => 'danger',
            'message' => '12.2 of 10 h today: the phone will not let them start work.', 'summary' => 'Arturo Domingo is over the 10 h limit today',
        ])
        ->and(array_column($activation['warnings'], 'code'))->toBe(['hos_cap_reached_10h', 'hos_warning_9h']);
});

it('says as a danger that the job would take someone past the limit, in the words of the picker', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.6);
    $job = cautionJob($this->manager, [], hours: 3);
    $expected = [
        'code' => 'hos_would_pass_10h', 'severity' => 'danger',
        'message' => '9.6 h so far today; this 3 h job would take them to about 12.6 h. The limit is 10 h.',
    ];
    $picker = app(PersonnelCandidateQuery::class)->person($job, $tired->id);

    $this->actingAs($this->manager)->post("/operations/dispatch-jobs/{$job->id}/assignments", [
        'version' => $job->refresh()->version, 'personnel' => [['user_id' => $tired->id, 'assignment_type' => 'crane_operator']],
    ])->assertSessionHasNoErrors();
    $activation = cautionActivation($this->manager, $job);

    expect($picker['eligible'])->toBeTrue()
        ->and($picker['warnings'])->toBe([$expected])
        ->and($activation['ready'])->toBeTrue()
        ->and($activation['warnings'])->toBe([[
            'user_id' => $tired->id, 'name' => 'Arturo Domingo', ...$expected,
            'summary' => 'Arturo Domingo would pass the 10 h limit today (about 12.6 h)',
        ]]);
});

it('keeps the danger on a running job for a replacement who has not accepted yet', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.6);
    $accepted = cautionOperator('Noel Castillo', 9.6);
    $job = cautionJob($this->manager, [$tired, $accepted], CarbonImmutable::now()->subHour(), 'working');
    $job->personnelAssignments()->where('user_id', $tired->id)->update(['response_status' => 'pending']);

    expect(array_column(cautionActivation($this->manager, $job)['warnings'], 'message', 'user_id'))->toBe([
        $tired->id => '9.6 h so far today; the 3 h left of this job would take them to about 12.6 h. The limit is 10 h.',
    ]);
});

it('cautions that more is assigned than the job asks for, and lets it go out', function (): void {
    $job = cautionJob($this->manager, [cautionOperator('Noel Castillo'), cautionOperator('Dina Cruz')]);
    $job->update(['resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['mobile_crane' => 1]]]);
    $extra = OperationalAsset::query()->create(['code' => 'TRK-EXTRA', 'name' => 'Truck', 'kind' => 'truck', 'status' => AssetStatus::Available]);
    clearDispatchAsset($extra);
    $job->assetAssignments()->create(['operational_asset_id' => $extra->id, 'assignment_type' => 'truck', 'assigned_by' => $this->manager->id]);

    $activation = cautionActivation($this->manager, $job);

    expect($activation['ready'])->toBeTrue()
        ->and($activation['warnings'])->toBe([
            ['user_id' => null, 'name' => '', 'code' => 'extra_crew', 'severity' => 'warning',
                'message' => '2 crane operators are assigned; the job asks for 1', 'summary' => '2 crane operators are assigned; the job asks for 1'],
            ['user_id' => null, 'name' => '', 'code' => 'extra_equipment', 'severity' => 'warning',
                'message' => '1 truck is assigned; the job asks for none', 'summary' => '1 truck is assigned; the job asks for none'],
        ]);

    $this->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->refresh()->version])->assertSessionHasNoErrors();
    expect(cautionActivation($this->manager, $job)['warnings'])->toBe([]);
});

it('says nothing about extra crew when the plan fits or is not recorded', function (?array $plan): void {
    $job = cautionJob($this->manager, [cautionOperator('Noel Castillo'), cautionOperator('Dina Cruz')]);
    $job->update(['resource_requirements' => $plan]);

    expect(cautionActivation($this->manager, $job)['warnings'])->toBe([]);
})->with([
    'no plan' => [null],
    'nothing counted' => [['personnel' => [], 'assets' => []]],
    'plan fits' => [['personnel' => ['crane_operator' => 2], 'assets' => ['mobile_crane' => 1]]],
]);

it('keeps the caution on a sent job until that person accepts', function (): void {
    $over = cautionOperator('Arturo Domingo', 12.2);
    $accepted = cautionOperator('Noel Castillo', 12.2);
    $job = cautionJob($this->manager, [$over, $accepted], status: 'dispatched');
    $job->personnelAssignments()->where('user_id', $over->id)->update(['response_status' => 'pending']);

    expect(array_column(cautionActivation($this->manager, $job)['warnings'], 'user_id'))->toBe([$over->id]);

    $job->personnelAssignments()->where('user_id', $over->id)->update(['response_status' => 'accepted']);
    expect(cautionActivation($this->manager, $job)['warnings'])->toBe([]);
});

it('leaves today hours out for a job on another day but keeps the open SOS', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.6);
    SosIncident::factory()->create(['reporter_id' => $tired->id]);

    // More than 8 hours from now, so the shift open now does not reach it.
    $warnings = cautionActivation($this->manager, cautionJob($this->manager, [$tired], CarbonImmutable::parse('2026-12-29 01:30', 'Asia/Manila')))['warnings'];

    expect(array_column($warnings, 'code'))->toBe(['open_sos']);
});

it('says nothing about a job that already runs', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.6);

    expect(cautionActivation($this->manager, cautionJob($this->manager, [$tired], status: 'working'))['warnings'])->toBe([]);
});

it('tells someone who may only see their own assignments nothing about a colleague', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.6);
    $viewer = cautionOperator('Noel Castillo', 9.2);
    $viewer->syncRoles([RoleName::OperationsManager->value]);
    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo(PermissionName::AssignmentsViewAll->value);
    SosIncident::factory()->create(['reporter_id' => $tired->id]);
    SosIncident::factory()->create(['reporter_id' => $viewer->id]);
    $job = cautionJob($this->manager, [$tired, $viewer]);

    $warnings = cautionActivation($viewer, $job)['warnings'];

    expect(array_unique(array_column($warnings, 'user_id')))->toBe([$viewer->id])
        ->and(json_encode($warnings))->not->toContain('Arturo');
});

it('activates a job whose crew only has cautions', function (): void {
    $tired = cautionOperator('Arturo Domingo', 9.6);
    $job = cautionJob($this->manager, [$tired]);

    $this->actingAs($this->manager)->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->refresh()->version])->assertSessionHasNoErrors();

    expect($job->refresh()->status->value)->toBe('dispatched');
});

it('asks the same number of questions for one person and for many', function (): void {
    $count = function (DispatchJob $job): int {
        cautionActivation($this->manager, $job);
        DB::flushQueryLog();
        DB::enableQueryLog();
        cautionActivation($this->manager, $job);
        $asked = collect(DB::getQueryLog())->filter(static fn (array $query): bool => preg_match('/"(operator_shifts|sos_incidents)"/', $query['query']) === 1)->count();
        DB::disableQueryLog();

        return $asked;
    };
    $one = cautionJob($this->manager, [cautionOperator('One', 9.5)]);
    $many = cautionJob($this->manager, array_map(static fn (int $i): User => cautionOperator("Many {$i}", 9.5), range(1, 5)));

    expect($count($many))->toBe($count($one));
});
