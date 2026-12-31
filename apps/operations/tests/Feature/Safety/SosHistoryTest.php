<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Queue::fake();
    $this->travelTo(Carbon::parse('2026-12-30 04:00:00', 'UTC'));
    $this->manager = historyPerson(RoleName::OperationsManager, 'Mara Manager');
    $this->worker = historyPerson(RoleName::CraneOperator, 'Omar Operator');
});

function historyPerson(RoleName $role, string $name): User
{
    $user = User::factory()->create(['name' => $name, 'phone' => '+639170000111', 'is_active' => true]);
    $user->syncRoles([$role->value]);

    return $user;
}

/** @param array<string, mixed> $attributes */
function closedSos(object $test, array $attributes = []): SosIncident
{
    $at = $attributes['received_at'] ?? now()->subHours(2);

    return SosIncident::factory()->create([
        'reporter_id' => $test->worker->id,
        'status' => SosIncidentStatus::Resolved,
        'received_at' => $at,
        'device_activated_at' => $at,
        'resolved_at' => Carbon::parse($at)->addMinutes(10),
        'resolved_by' => $test->manager->id,
        'resolution_code' => 'worker_safe',
        ...$attributes,
    ]);
}

function sosHistoryJob(object $test, string $reference): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Client', 'title' => 'Lift', 'site' => 'Yard',
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Accepted, 'version' => 1,
        'created_by' => $test->manager->id,
    ]);
}

function historyUnit(string $code): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => $code, 'name' => 'Mobile crane '.$code, 'kind' => 'equipment', 'subtype' => 'Mobile Crane', 'status' => 'ready_for_service',
    ]);
}

/** @param array<string, mixed> $attributes */
function historyRepeat(SosIncident $incident, array $attributes): void
{
    SosIncidentRepeat::query()->create([
        'sos_incident_id' => $incident->id, 'command_id' => (string) Str::uuid(),
        'category' => SosIncidentCategory::Unclassified,
        'device_activated_at' => $incident->received_at, 'received_at' => $incident->received_at,
        ...$attributes,
    ]);
}

/** @param array<string, mixed> $query */
function sosHistory(object $test, array $query = [], ?User $user = null): TestResponse
{
    return $test->actingAs($user ?? $test->manager)
        ->getJson('/operations/sos-incidents?'.http_build_query(['scope' => 'history', ...$query]));
}

/** @return list<string> */
function historyIds(TestResponse $response): array
{
    return array_column($response->assertOk()->json('data'), 'id');
}

it('is for people who may view SOS, and nobody else', function (): void {
    closedSos($this);

    $this->getJson('/operations/sos-incidents?scope=history')->assertUnauthorized();
    sosHistory($this, user: $this->worker)->assertForbidden();
    sosHistory($this, user: historyPerson(RoleName::SystemAdministrator, 'Sid Admin'))->assertOk()->assertJsonPath('meta.total', 1);
    sosHistory($this)->assertOk()->assertJsonPath('meta.total', 1);
});

it('leaves the answer without a scope as it was', function (): void {
    SosIncident::factory()->create(['reporter_id' => $this->worker->id]);

    $answer = $this->actingAs($this->manager)->getJson('/operations/sos-incidents')->assertOk()->json();

    expect(array_keys($answer))->toBe(['data'])
        ->and($answer['data'][0])->toHaveKeys(['reporter', 'delivery_state', 'version']);
});

it('pages past incidents 25 at a time, newest closed first', function (): void {
    $ids = [];
    foreach (range(1, 30) as $hours) {
        $ids[] = closedSos($this, ['received_at' => now()->subHours($hours)])->id;
    }
    SosIncident::factory()->create(['reporter_id' => $this->worker->id]);

    sosHistory($this)->assertOk()
        ->assertJsonPath('meta', ['current_page' => 1, 'last_page' => 2, 'per_page' => 25, 'total' => 30, 'from' => 1, 'to' => 25])
        ->assertJsonPath('counts', ['all' => 30, 'active' => 0, 'resolved' => 30, 'cancelled' => 0]);
    expect(historyIds(sosHistory($this)))->toBe(array_slice($ids, 0, 25))
        ->and(historyIds(sosHistory($this, ['page' => 2])))->toBe(array_slice($ids, 25));
});

it('filters by outcome while the counts still cover every outcome', function (): void {
    $resolved = closedSos($this);
    $cancelled = closedSos($this, ['status' => SosIncidentStatus::Cancelled, 'resolved_at' => null, 'cancelled_at' => now()]);
    $open = SosIncident::factory()->create(['reporter_id' => $this->worker->id]);
    $closedCounts = ['all' => 2, 'active' => 0, 'resolved' => 1, 'cancelled' => 1];

    sosHistory($this, ['outcome' => 'cancelled'])->assertJsonPath('counts', $closedCounts)->assertJsonPath('meta.total', 1);
    expect(historyIds(sosHistory($this, ['outcome' => 'cancelled'])))->toBe([$cancelled->id])
        ->and(historyIds(sosHistory($this, ['outcome' => 'resolved'])))->toBe([$resolved->id])
        ->and(historyIds(sosHistory($this, ['include_open' => 1, 'outcome' => 'active'])))->toBe([$open->id]);
    sosHistory($this, ['include_open' => 1])->assertJsonPath('counts', ['all' => 3, 'active' => 1, 'resolved' => 1, 'cancelled' => 1]);
});

it('searches what the row shows and nothing else', function (): void {
    $job = sosHistoryJob($this, 'DSP-7001');
    $unit = historyUnit('CRN-700');
    $named = closedSos($this, [
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $unit->id,
        'category' => SosIncidentCategory::SiteAccident, 'reference' => 'SOS-ALPHA-1', 'resolution_notes' => 'Hidden words',
    ]);
    $other = closedSos($this, [
        'reporter_id' => historyPerson(RoleName::CraneOperator, 'Pia Cruz')->id,
        'category' => SosIncidentCategory::VehicularAccident, 'reference' => 'SOS-BRAVO-2',
    ]);

    foreach (['alpha-1', 'omar', 'dsp-7001', 'crn-700', 'site accident'] as $term) {
        expect(historyIds(sosHistory($this, ['search' => $term])))->toBe([$named->id], $term);
    }
    expect(historyIds(sosHistory($this, ['search' => 'PIA'])))->toBe([$other->id])
        ->and(historyIds(sosHistory($this, ['search' => 'Hidden words'])))->toBe([])
        ->and(historyIds(sosHistory($this, ['search' => '%'])))->toBe([])
        ->and(historyIds(sosHistory($this, ['search' => '_'])))->toBe([]);
    sosHistory($this, ['search' => 'pia'])->assertJsonPath('counts.all', 1);
});

it('searches the job, unit and reason of the newest press, as the row shows them', function (): void {
    $first = sosHistoryJob($this, 'DSP-OLD');
    $latest = sosHistoryJob($this, 'DSP-NEW');
    $oldUnit = historyUnit('CRN-OLD');
    $incident = closedSos($this, [
        'dispatch_job_id' => $first->id, 'operational_asset_id' => $oldUnit->id,
        'category' => SosIncidentCategory::SiteAccident,
    ]);
    historyRepeat($incident, ['dispatch_job_id' => $latest->id, 'category' => SosIncidentCategory::VehicularAccident]);

    expect(historyIds(sosHistory($this, ['search' => 'dsp-new'])))->toBe([$incident->id])
        ->and(historyIds(sosHistory($this, ['search' => 'vehicular'])))->toBe([$incident->id])
        ->and(historyIds(sosHistory($this, ['search' => 'dsp-old'])))->toBe([])
        ->and(historyIds(sosHistory($this, ['search' => 'site accident'])))->toBe([])
        ->and(historyIds(sosHistory($this, ['search' => 'crn-old'])))->toBe([]);

    historyRepeat($incident, ['dispatch_job_id' => $latest->id, 'operational_asset_id' => historyUnit('CRN-NEW')->id]);

    expect(historyIds(sosHistory($this, ['search' => 'crn-new'])))->toBe([$incident->id]);
    sosHistory($this)
        ->assertJsonPath('data.0.dispatch.reference', 'DSP-NEW')
        ->assertJsonPath('data.0.asset.code', 'CRN-NEW')
        ->assertJsonPath('data.0.repeat_count', 2)
        ->assertJsonCount(3, 'data.0.presses');
});

it('takes from and to as Manila days of the time the list shows, when SOS was received', function (): void {
    $justAfterMidnight = closedSos($this, ['received_at' => Carbon::parse('2026-12-09 16:30:00', 'UTC')]);
    $justBefore = closedSos($this, ['received_at' => Carbon::parse('2026-12-09 15:30:00', 'UTC')]);
    $sentLate = closedSos($this, [
        'device_activated_at' => Carbon::parse('2026-12-08 02:00:00', 'UTC'),
        'received_at' => Carbon::parse('2026-12-11 02:00:00', 'UTC'),
    ]);

    expect(historyIds(sosHistory($this, ['from' => '2026-12-10', 'to' => '2026-12-10'])))->toBe([$justAfterMidnight->id])
        ->and(historyIds(sosHistory($this, ['from' => '2026-12-09', 'to' => '2026-12-09'])))->toBe([$justBefore->id])
        ->and(historyIds(sosHistory($this, ['from' => '2026-12-11', 'to' => '2026-12-11'])))->toBe([$sentLate->id]);
    sosHistory($this, ['from' => '2026-12-10'])->assertJsonPath('counts.all', 2);
});

it('refuses input it does not understand', function (array $query, string $field): void {
    sosHistory($this, $query)->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    'unknown outcome' => [['outcome' => 'escalated'], 'outcome'],
    'open outcome without open incidents' => [['outcome' => 'active'], 'outcome'],
    'not a day' => [['from' => 'yesterday'], 'from'],
    'days back to front' => [['from' => '2026-12-10', 'to' => '2026-12-09'], 'to'],
    'long search' => [['search' => str_repeat('a', 101)], 'search'],
    'search as a list' => [['search' => ['a']], 'search'],
    'page zero' => [['page' => 0], 'page'],
    'include_open not yes or no' => [['include_open' => 'maybe'], 'include_open'],
]);

it('shows no phone number, and a place only inside 30 days', function (): void {
    $point = ['latitude' => 14.6, 'longitude' => 120.98, 'accuracy_metres' => 8];
    $recent = closedSos($this, [...$point, 'location_captured_at' => now()->subDays(29)]);
    $old = closedSos($this, [...$point, 'received_at' => now()->subDays(31), 'location_captured_at' => now()->subDays(31)]);

    $answer = sosHistory($this)->assertOk();
    $rows = collect($answer->json('data'))->keyBy('id');

    expect($answer->getContent())->not->toContain('639170000111')
        ->and($rows[$recent->id]['location']['latitude'])->toEqual(14.6)
        ->and($rows[$old->id]['location'])->toBeNull()
        ->and($rows[$old->id]['location_pruned_at'])->not->toBeNull()
        ->and($rows[$old->id]['can_resolve'])->toBeFalse();
});

it('asks the database as often for eight incidents as for two', function (): void {
    $add = function (int $number): void {
        $incident = closedSos($this, [
            'dispatch_job_id' => sosHistoryJob($this, "DSP-{$number}")->id,
            'operational_asset_id' => historyUnit("CRN-{$number}")->id,
            'latitude' => 14 + $number / 100, 'longitude' => 120.9, 'location_captured_at' => now()->subHour(),
        ]);
        historyRepeat($incident, ['dispatch_job_id' => $incident->dispatch_job_id]);
    };
    $queries = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        sosHistory($this, ['search' => 'dsp'])->assertOk();
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    };
    $add(1);
    $add(2);
    sosHistory($this)->assertOk();
    $two = $queries();
    foreach (range(3, 8) as $number) {
        $add($number);
    }

    expect($queries())->toBe($two);
});
