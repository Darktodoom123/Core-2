<?php

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Queries\AssetCandidateQuery;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Rental\Models\RentalOperatorAssignment;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['name' => 'Hint manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->start = CarbonImmutable::now()->addDays(5)->startOfHour();
    $this->end = $this->start->addHours(6);
});

/** @param list<string> $credentials */
function hintOperator(string $name, array $credentials, string $availability = 'available'): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    $user->personnelProfile()->create(['availability_status' => $availability]);
    foreach ($credentials as $kind) {
        $user->personnelCredentials()->create([
            'kind' => $kind, 'credential_number' => $kind.$user->id, 'credential_type' => 'NC II', 'status' => 'active',
            'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(),
        ]);
    }

    return $user;
}

function hintAsset(string $code, string $kind, AssetStatus $status = AssetStatus::Available): OperationalAsset
{
    return OperationalAsset::query()->create(['code' => $code, 'name' => $code, 'kind' => $kind, 'status' => $status]);
}

function hintJob(User $creator, CarbonImmutable $start, CarbonImmutable $end, string $reference = 'HINT-1'): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Hint client', 'title' => 'Hint work', 'site' => 'Manila', 'priority' => 'routine',
        'status' => 'scheduled', 'scheduled_start' => $start, 'scheduled_end' => $end, 'created_by' => $creator->id,
    ]);
}

/** @param array<string, mixed> $query */
function hintFor(User $viewer, array $query): TestResponse
{
    return test()->actingAs($viewer)->getJson('/operations/dispatch-availability?'.http_build_query($query));
}

/** @return array<string, int> what the assign pickers offer, by requested type */
function hintPickerTotals(DispatchJob $job): array
{
    $total = static fn (string $resource, string $type): int => app($resource === 'assets' ? AssetCandidateQuery::class : PersonnelCandidateQuery::class)
        ->page($job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => $resource, 'type' => $type, 'eligible_only' => 1]))
        ->pagination['total'];

    $totals = [];
    foreach (ListDispatchCandidatesRequest::personnelTypes() as $type) {
        $totals[$type] = $total('personnel', $type);
    }
    foreach (ListDispatchCandidatesRequest::assetTypes() as $type) {
        $totals[$type] = $total('assets', $type);
    }

    return $totals;
}

it('counts exactly what the assign pickers offer for the same window', function (): void {
    $busy = hintOperator('Busy Both', ['operator_certification', 'driver_license']);
    hintOperator('Free Both', ['operator_certification', 'driver_license']);
    hintOperator('Free Operator', ['operator_certification']);
    hintOperator('No Papers', []);
    hintOperator('On Leave', ['operator_certification', 'driver_license'], 'on_leave');
    $suspended = hintOperator('Suspended', ['operator_certification']);
    $suspended->forceFill(['suspended_at' => now()])->save();
    $booked = hintAsset('MC-1', 'mobile_crane');
    hintAsset('MC-2', 'mobile_crane');
    hintAsset('MC-3', 'mobile_crane', AssetStatus::UnderMaintenance);
    hintAsset('CR-1', 'crane');
    hintAsset('TRK-1', 'truck');
    $other = hintJob($this->manager, $this->start->addHour(), $this->end->addHour(), 'HINT-OTHER');
    $other->personnelAssignments()->create(['user_id' => $busy->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $this->manager->id]);
    $other->assetAssignments()->create(['operational_asset_id' => $booked->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $this->manager->id]);
    $before = [DispatchJob::query()->count(), DB::table('audit_events')->count()];

    $data = hintFor($this->manager, ['starts_at' => $this->start->toIso8601String(), 'ends_at' => $this->end->toIso8601String()])
        ->assertOk()->json('data');

    expect($data['personnel'])->toBe([
        'driver' => ['free' => 1, 'total' => 5],
        'crane_operator' => ['free' => 2, 'total' => 5],
    ])->and($data['assets'])->toBe([
        'truck' => ['label' => 'Truck', 'free' => 1, 'not_ready' => 1, 'total' => 1],
        'vehicle' => ['label' => 'Vehicle', 'free' => 0, 'not_ready' => 0, 'total' => 0],
        'crane' => ['label' => 'Crane', 'free' => 2, 'not_ready' => 2, 'total' => 4],
        'mobile_crane' => ['label' => 'Mobile Crane', 'free' => 1, 'not_ready' => 1, 'total' => 3],
        'tower_crane' => ['label' => 'Tower Crane', 'free' => 0, 'not_ready' => 0, 'total' => 0],
        'equipment' => ['label' => 'Equipment', 'free' => 0, 'not_ready' => 0, 'total' => 0],
    ])->and($data['starts_at'])->toBe($this->start->utc()->toIso8601String())
        ->and([DispatchJob::query()->count(), DB::table('audit_events')->count()])->toBe($before);

    $free = array_map(static fn (array $count): int => $count['free'], [...$data['personnel'], ...$data['assets']]);
    expect($free)->toBe(hintPickerTotals(hintJob($this->manager, $this->start, $this->end)));
});

it('counts the free units the picker marks as not ready to be sent', function (): void {
    $inspected = hintAsset('MC-READY', 'mobile_crane');
    $inspected->inspections()->create([
        'technician_id' => $this->manager->id, 'type' => 'daily_safety', 'result' => 'passed', 'checklist' => ['ok' => true], 'completed_at' => now()->subDay(),
    ]);
    hintAsset('MC-UNINSPECTED', 'mobile_crane');
    hintAsset('MC-WORKSHOP', 'mobile_crane', AssetStatus::UnderMaintenance);

    $data = hintFor($this->manager, ['starts_at' => $this->start->toIso8601String(), 'ends_at' => $this->end->toIso8601String()])->assertOk()->json('data');
    $offered = app(AssetCandidateQuery::class)->page(
        hintJob($this->manager, $this->start, $this->end),
        ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'assets', 'type' => 'mobile_crane', 'eligible_only' => 1]),
    )->data;

    expect($data['assets']['mobile_crane'])->toBe(['label' => 'Mobile Crane', 'free' => 2, 'not_ready' => 1, 'total' => 3])
        ->and(count(array_filter($offered, static fn (array $row): bool => $row['activation_constraints'] !== [])))->toBe(1)
        ->and($data['personnel']['crane_operator'])->toBe(['free' => 0, 'total' => 0]);
});

it('counts people and units out on a rental that has no dispatch as taken', function (): void {
    $operator = hintOperator('Rented Operator', ['operator_certification']);
    $unit = hintAsset('MC-RENT', 'mobile_crane');
    $client = Client::query()->create(['code' => 'HINT-CL', 'company_name' => 'Rental client', 'status' => 'active']);
    $rental = RentalReservation::query()->create([
        'reference' => 'RN-HINT-1', 'client_id' => $client->id, 'created_by' => $this->manager->id, 'status' => 'reserved',
        'start_date' => $this->start->toDateString(), 'end_date' => $this->end->addDay()->toDateString(),
        'fulfillment_mode' => 'pickup', 'total_cents' => 100,
    ]);
    $item = $rental->items()->create(['operational_asset_id' => $unit->id, 'quantity' => 1, 'rate_cents' => 100, 'line_total_cents' => 100]);
    RentalOperatorAssignment::query()->create([
        'rental_reservation_id' => $rental->id, 'rental_reservation_item_id' => $item->id, 'user_id' => $operator->id,
        'operator_type' => 'crane_operator', 'assigned_by' => $this->manager->id,
        'active_from' => $this->start->subHour(), 'active_until' => $this->end->addDay(),
    ]);

    $data = hintFor($this->manager, ['starts_at' => $this->start->toIso8601String(), 'ends_at' => $this->end->toIso8601String()])
        ->assertOk()->json('data');
    $offered = hintPickerTotals(hintJob($this->manager, $this->start, $this->end));

    expect($data['personnel']['crane_operator'])->toBe(['free' => 0, 'total' => 1])
        ->and($data['assets']['mobile_crane']['free'])->toBe(0)
        ->and($offered['crane_operator'])->toBe(0)
        ->and($offered['mobile_crane'])->toBe(0);
});

it('ignores the dispatch being rescheduled and nothing else', function (): void {
    $crew = hintOperator('Own Crew', ['operator_certification']);
    $unit = hintAsset('MC-1', 'mobile_crane');
    $own = hintJob($this->manager, $this->start, $this->end, 'HINT-OWN');
    $own->personnelAssignments()->create(['user_id' => $crew->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $this->manager->id]);
    $own->assetAssignments()->create(['operational_asset_id' => $unit->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $this->manager->id]);
    $window = ['starts_at' => $this->start->addHour()->toIso8601String(), 'ends_at' => $this->end->addHour()->toIso8601String()];

    hintFor($this->manager, $window)->assertOk()
        ->assertJsonPath('data.personnel.crane_operator.free', 0)->assertJsonPath('data.assets.mobile_crane.free', 0);
    hintFor($this->manager, [...$window, 'exclude_job' => $own->id])->assertOk()
        ->assertJsonPath('data.personnel.crane_operator.free', 1)->assertJsonPath('data.assets.mobile_crane.free', 1);

    $other = hintJob($this->manager, $this->start, $this->end, 'HINT-OTHER');
    $other->assetAssignments()->create(['operational_asset_id' => $unit->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $this->manager->id]);
    hintFor($this->manager, [...$window, 'exclude_job' => $own->id])->assertOk()->assertJsonPath('data.assets.mobile_crane.free', 0);

    expect($own->refresh()->scheduled_start->equalTo($this->start))->toBeTrue();
    hintFor($this->manager, [...$window, 'exclude_job' => 999999])->assertNotFound();
});

it('names nobody', function (): void {
    hintOperator('Very Private Name', ['operator_certification']);

    $response = hintFor($this->manager, ['starts_at' => $this->start->toIso8601String(), 'ends_at' => $this->end->toIso8601String()])->assertOk();

    expect($response->getContent())->not->toContain('Private')
        ->and(array_keys($response->json('data')))->toBe(['starts_at', 'ends_at', 'personnel', 'assets']);
});

it('is only for people who create dispatches or see assignments', function (): void {
    $window = ['starts_at' => $this->start->toIso8601String(), 'ends_at' => $this->end->toIso8601String()];
    $this->getJson('/operations/dispatch-availability?'.http_build_query($window))->assertUnauthorized();

    hintFor(hintOperator('Operator', ['operator_certification']), $window)->assertForbidden();

    $planner = User::factory()->create();
    $planner->syncRoles([]);
    hintFor($planner, $window)->assertForbidden();
    $planner->givePermissionTo(PermissionName::DispatchCreate->value);
    hintFor($planner, $window)->assertOk();
    // Creating alone does not open a dispatch this person may not see.
    hintFor($planner, [...$window, 'exclude_job' => hintJob($this->manager, $this->start, $this->end)->id])->assertNotFound();
});

it('refuses an unusable window', function (array $query, string $field): void {
    hintFor($this->manager, $query)->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    [[], 'starts_at'],
    [['starts_at' => '2027-01-01T00:00:00Z'], 'ends_at'],
    [['starts_at' => 'tomorrow', 'ends_at' => 'next week'], 'starts_at'],
    [['starts_at' => '2027-01-02T00:00:00Z', 'ends_at' => '2027-01-02T00:00:00Z'], 'ends_at'],
    [['starts_at' => '2027-01-02T00:00:00Z', 'ends_at' => '2027-01-01T00:00:00Z'], 'ends_at'],
    [['starts_at' => '2027-01-01T00:00:00Z', 'ends_at' => '2027-02-01T00:00:01Z'], 'ends_at'],
    [['starts_at' => '2027-01-01T00:00:00Z', 'ends_at' => '2027-01-02T00:00:00Z', 'exclude_job' => 'abc'], 'exclude_job'],
]);

it('keeps its query count fixed as people and equipment grow', function (): void {
    $count = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        hintFor($this->manager, ['starts_at' => $this->start->toIso8601String(), 'ends_at' => $this->end->toIso8601String()])->assertOk();
        $queries = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $queries;
    };
    hintOperator('First', ['operator_certification']);
    hintAsset('G-0', 'truck');
    $count();
    $few = $count();
    for ($index = 1; $index <= 20; $index++) {
        hintOperator("Grown {$index}", ['operator_certification', 'driver_license']);
        hintAsset("G-{$index}", 'mobile_crane');
    }

    expect($count())->toBe($few);
});

it('cautions about a decline of another job today, on a job that runs today, within what the viewer may see', function (): void {
    $this->travelTo(CarbonImmutable::parse('2026-11-13 06:00', 'Asia/Manila')->utc());
    $today = now()->toImmutable()->addHours(6);
    $job = hintJob($this->manager, $today, $today->addHours(3));
    $other = hintJob($this->manager, $today->addHours(5), $today->addHours(7), 'HINT-OTHER');
    $declined = hintOperator('Aaron Declined', ['operator_certification']);
    $yesterday = hintOperator('Bea Yesterday', ['operator_certification']);
    hintOperator('Zed Willing', ['operator_certification']);
    foreach ([[$declined, now()->subHour(), 'Sick today'], [$yesterday, now()->subDay(), 'Was sick']] as [$person, $at, $reason]) {
        $other->personnelAssignments()->create([
            'user_id' => $person->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $this->manager->id, 'response_status' => 'rejected',
            'responded_at' => $at, 'response_reason' => $reason, 'active_until' => $at,
        ]);
    }
    $people = function (User $viewer, DispatchJob $for, array $filters = []) {
        $request = ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel', ...$filters]);
        $request->setUserResolver(static fn (): User => $viewer);

        return collect(app(PersonnelCandidateQuery::class)->page($for, $request)->data);
    };
    $caution = ['code' => 'declined_today', 'severity' => 'warning', 'message' => 'Declined HINT-OTHER today: Sick today'];

    foreach ([[], ['eligible_only' => 1]] as $filters) {
        $rows = $people($this->manager, $job, $filters);
        expect($rows->pluck('name')->all())->toBe(['Bea Yesterday', 'Zed Willing', 'Aaron Declined'])
            ->and($rows->firstWhere('name', 'Aaron Declined')['warnings'])->toContain($caution)
            ->and($rows->firstWhere('name', 'Aaron Declined')['eligible'])->toBeTrue()
            ->and($rows->firstWhere('name', 'Bea Yesterday')['warnings'])->toBe([]);
    }
    // Paged by the database, the cautioned person is still last.
    expect($people($this->manager, $job, ['per_page' => 1, 'page' => 3])->pluck('name')->all())->toBe(['Aaron Declined']);

    // Not about another day, and not to someone who may only see their own.
    $tomorrow = hintJob($this->manager, $today->addDay(), $today->addDay()->addHours(3), 'HINT-TOMORROW');
    expect($people($this->manager, $tomorrow)->firstWhere('name', 'Aaron Declined')['warnings'])->toBe([]);

    $limited = User::factory()->create(['name' => 'Limited viewer']);
    $limited->syncRoles([]);
    $limited->givePermissionTo([PermissionName::DispatchViewAll->value, PermissionName::AssignmentsViewOwn->value]);
    expect($people($limited, $job)->firstWhere('name', 'Aaron Declined')['warnings'])->toBe([]);
});

it('marks a person who declined this job in the picker, keeps them selectable and lists them last', function (): void {
    $job = hintJob($this->manager, $this->start, $this->end);
    $declined = hintOperator('Aaron Declined', ['operator_certification']);
    hintOperator('Zed Willing', ['operator_certification']);
    hintOperator('Blocked Person', []);
    foreach ([['Old reason', 3], ['Sick today', 1]] as [$reason, $hoursAgo]) {
        $job->personnelAssignments()->create([
            'user_id' => $declined->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $this->manager->id, 'response_status' => 'rejected',
            'responded_at' => now()->subHours($hoursAgo), 'response_reason' => $reason, 'active_until' => now()->subHours($hoursAgo),
        ]);
    }
    $rows = fn (DispatchJob $for, array $filters = []): array => app(PersonnelCandidateQuery::class)
        ->page($for, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel', ...$filters]))->data;

    foreach ([[], ['eligible_only' => 1]] as $filters) {
        $people = collect($rows($job, $filters));
        expect($people->where('eligible', true)->pluck('name')->values()->all())->toBe(['Zed Willing', 'Aaron Declined'])
            ->and($people->firstWhere('name', 'Aaron Declined')['declined_this_job'])->toBe([
                'reason' => 'Sick today', 'responded_at' => now()->subHour()->toIso8601String(),
            ])
            ->and($people->firstWhere('name', 'Zed Willing')['declined_this_job'])->toBeNull();
    }
    // The last page, not the first, holds the person who declined.
    expect($rows($job, ['per_page' => 1, 'page' => 1])[0]['name'])->not->toBe('Aaron Declined')
        ->and($rows($job, ['per_page' => 1, 'page' => 3])[0]['name'])->toBe('Aaron Declined');

    $elsewhere = hintJob($this->manager, $this->start->addDays(3), $this->end->addDays(3), 'HINT-ELSEWHERE');
    expect(collect($rows($elsewhere))->firstWhere('name', 'Aaron Declined')['declined_this_job'])->toBeNull();

    $this->actingAs($this->manager)->post("/operations/dispatch-jobs/{$job->id}/assignments", [
        'personnel' => [['user_id' => $declined->id, 'assignment_type' => 'crane_operator']], 'version' => $job->refresh()->version,
    ])->assertSessionHasNoErrors();
});
