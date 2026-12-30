<?php

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function deskJobsUser(RoleName $role = RoleName::OperationsManager): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

/** @param array<string, mixed> $attributes */
function deskJobsFixture(User $creator, array $attributes = []): DispatchJob
{
    return DispatchJob::query()->create(array_merge([
        'reference' => 'DESK-'.Str::random(12),
        'client' => 'Dispatch client',
        'title' => 'Dispatch work',
        'site' => 'Manila',
        'status' => 'completed',
        'priority' => 'routine',
        'scheduled_start' => '2026-09-05 01:00:00',
        'scheduled_end' => '2026-09-05 05:00:00',
        'created_by' => $creator->id,
    ], $attributes));
}

it('paginates the full history deterministically and finds records beyond the workspace limit', function (): void {
    $user = deskJobsUser();
    $old = deskJobsFixture($user, ['reference' => 'OLDER-THAN-100', 'updated_at' => now()->subYear()]);
    for ($index = 0; $index < 101; $index++) {
        deskJobsFixture($user);
    }
    $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?view=history')
        ->assertOk()->assertJsonCount(25, 'jobs')->assertJsonPath('total', 102)
        ->assertJsonPath('current_page', 1)->assertJsonPath('last_page', 5)->assertJsonPath('per_page', 25);
    $this->getJson('/operations/dispatch-desk/jobs?view=history&page=5')
        ->assertOk()->assertJsonCount(2, 'jobs')->assertJsonPath('jobs.1.id', $old->id);
    $this->getJson('/operations/dispatch-desk/jobs?view=history&q=OLDER-THAN-100')
        ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('jobs.0.id', $old->id);
    $this->getJson('/operations/dispatch-desk/jobs?view=history&page=6')
        ->assertOk()->assertJsonCount(0, 'jobs')->assertJsonPath('total', 102);
});

it('searches reference title client site and source reference before paginating', function (string $field): void {
    $user = deskJobsUser();
    $match = deskJobsFixture($user, [$field => 'Needle value']);
    deskJobsFixture($user);
    $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?view=history&q=needle')
        ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('jobs.0.id', $match->id);
})->with(['reference', 'title', 'client', 'site', 'source_reference']);

it('filters source and excludes archived records', function (): void {
    $user = deskJobsUser();
    $manual = deskJobsFixture($user);
    $rental = deskJobsFixture($user, ['source_type' => 'rental_reservation']);
    deskJobsFixture($user, ['source_type' => 'service_request']);
    deskJobsFixture($user)->delete();
    $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?view=history&source=manual')
        ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('jobs.0.id', $manual->id);
    $this->getJson('/operations/dispatch-desk/jobs?view=history&source=rental_reservation')
        ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('jobs.0.id', $rental->id);
});

it('uses strict interval overlap and includes only fully undated preparation work', function (): void {
    $user = deskJobsUser();
    $inside = deskJobsFixture($user, ['status' => 'scheduled']);
    $undated = deskJobsFixture($user, ['status' => 'draft', 'scheduled_start' => null, 'scheduled_end' => null]);
    deskJobsFixture($user, ['status' => 'working', 'scheduled_start' => null, 'scheduled_end' => null]);
    deskJobsFixture($user, ['status' => 'draft', 'scheduled_start' => null]);
    deskJobsFixture($user, ['status' => 'scheduled', 'scheduled_start' => '2026-09-04 20:00:00', 'scheduled_end' => '2026-09-05 00:00:00']);
    deskJobsFixture($user, ['status' => 'scheduled', 'scheduled_start' => '2026-09-06 00:00:00', 'scheduled_end' => '2026-09-06 02:00:00']);
    deskJobsFixture($user);
    $query = http_build_query(['view' => 'schedule', 'ends_after' => '2026-09-05T08:00:00+08:00', 'starts_before' => '2026-09-06T08:00:00+08:00']);
    $response = $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?'.$query)->assertOk()->assertJsonPath('total', 2);
    expect(array_column($response->json('jobs'), 'id'))->toEqualCanonicalizing([$inside->id, $undated->id]);
});

it('filters in-progress work independently of schedule dates', function (): void {
    $user = deskJobsUser();
    $working = deskJobsFixture($user, ['status' => 'working']);
    deskJobsFixture($user, ['status' => 'draft']);
    deskJobsFixture($user);
    $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?view=in-progress')
        ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('jobs.0.id', $working->id);
});

it('requires authenticated authorized access and scopes jobs and personnel to the viewer', function (): void {
    $this->getJson('/operations/dispatch-desk/jobs?view=history')->assertUnauthorized();
    $unauthorized = User::factory()->create();
    $unauthorized->syncRoles([]);
    $this->actingAs($unauthorized)->getJson('/operations/dispatch-desk/jobs?view=history')->assertForbidden();
    $manager = deskJobsUser();
    $operator = deskJobsUser(RoleName::CraneOperator);
    $other = deskJobsUser(RoleName::CraneOperator);
    $visible = deskJobsFixture($manager);
    deskJobsFixture($manager);
    foreach ([$operator, $other] as $worker) {
        DispatchPersonnelAssignment::query()->create([
            'dispatch_job_id' => $visible->id, 'user_id' => $worker->id,
            'assignment_type' => 'operator', 'assigned_by' => $manager->id,
        ]);
    }
    // Operators see their jobs in the field app; the web desk refuses them.
    $this->actingAs($operator)->getJson('/operations/dispatch-desk/jobs?view=history')->assertForbidden();
    $this->actingAs($manager)->getJson('/operations/dispatch-desk/jobs?view=history')
        ->assertOk()->assertJsonPath('total', 2);
    $this->actingAs($manager)->getJson('/operations/dispatch-desk/jobs?view=history&q=nonexistent')
        ->assertOk()->assertJsonPath('total', 0);
});

it('rejects invalid query parameters', function (array $query, string $field): void {
    $this->actingAs(deskJobsUser())->getJson('/operations/dispatch-desk/jobs?'.http_build_query($query))
        ->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    [['view' => 'unknown'], 'view'],
    [['view' => 'history', 'source' => 'unknown'], 'source'],
    [['view' => 'history', 'page' => 0], 'page'],
    [['view' => 'history', 'q' => ['bad']], 'q'],
    [['view' => 'history', 'q' => str_repeat('a', 201)], 'q'],
    [['view' => 'schedule'], 'ends_after'],
    [['view' => 'schedule', 'attention' => 0], 'ends_after'],
    [['view' => 'schedule', 'attention' => 1, 'ends_after' => '2026-09-06T00:00:00Z'], 'starts_before'],
    [['view' => 'schedule', 'ends_after' => 'tomorrow', 'starts_before' => 'next week'], 'ends_after'],
    [['view' => 'schedule', 'ends_after' => '2026-09-06T00:00:00Z', 'starts_before' => '2026-09-05T00:00:00Z'], 'starts_before'],
]);

it('lists what needs attention on every date, as the desk asks for it', function (): void {
    $user = deskJobsUser();
    $soon = deskJobsFixture($user, ['status' => 'draft', 'scheduled_start' => now()->addDay(), 'scheduled_end' => now()->addDay()->addHours(4)]);
    $far = deskJobsFixture($user, ['status' => 'draft', 'scheduled_start' => now()->addMonths(3), 'scheduled_end' => now()->addMonths(3)->addHours(4)]);

    // Exactly what dispatchSearchParams() sends: an empty search and no dates.
    $response = $this->actingAs($user)
        ->getJson('/operations/dispatch-desk/jobs?view=schedule&q=&source=all&page=1&attention=1')
        ->assertOk();

    expect($response->json('total'))->toBe($response->json('attention_total'))
        ->and(array_column($response->json('jobs'), 'id'))->toEqualCanonicalizing([$soon->id, $far->id]);
});

it('shows a direct dispatch picked for a late local hour on that local day in the schedule', function (): void {
    $user = deskJobsUser();

    // The direct dispatch form picks 22:00-23:30 on 30 Sep in Asia/Manila and
    // posts it with the browser offset applied (localDateTimeToIso).
    $this->actingAs($user)->post('/operations/dispatch-jobs', [
        'client' => 'Offset Client',
        'title' => 'Late crane lift',
        'site' => 'Pasay City',
        'scheduled_start' => '2026-09-30T14:00:00.000Z',
        'scheduled_end' => '2026-09-30T15:30:00.000Z',
        'priority' => 'routine',
        'requirements' => ['Require on-site ground bearing & soil stability check'],
    ])->assertSessionHasNoErrors();

    $job = DispatchJob::query()->where('title', 'Late crane lift')->sole();
    expect($job->scheduled_start->toIso8601String())->toBe('2026-09-30T14:00:00+00:00');

    // The Schedule requests browser-local day bounds as UTC instants.
    $manilaDay = http_build_query(['view' => 'schedule', 'ends_after' => '2026-09-29T16:00:00.000Z', 'starts_before' => '2026-09-30T15:59:59.999Z']);
    $response = $this->getJson('/operations/dispatch-desk/jobs?'.$manilaDay)->assertOk();
    expect(array_column($response->json('jobs'), 'id'))->toContain($job->id);

    $nextManilaDay = http_build_query(['view' => 'schedule', 'ends_after' => '2026-09-30T16:00:00.000Z', 'starts_before' => '2026-10-01T15:59:59.999Z']);
    $response = $this->getJson('/operations/dispatch-desk/jobs?'.$nextManilaDay)->assertOk();
    expect(array_column($response->json('jobs'), 'id'))->not->toContain($job->id);
});

it('returns server desk_counts including accepted jobs in in_progress and shares sidebar badges on subpages', function (): void {
    $user = deskJobsUser();
    $accepted = deskJobsFixture($user, ['status' => 'accepted']);
    deskJobsFixture($user, ['status' => 'working']);
    $unassignedDraft = deskJobsFixture($user, ['status' => 'draft']);

    $response = $this->actingAs($user)
        ->getJson('/operations/dispatch-desk/jobs?view=in-progress')
        ->assertOk();

    // All three are past their planned end, so each needs attention once (FR-DSP-053).
    expect($response->json('desk_counts'))->toBe([
        'in_progress' => 2,
        'needs_attention' => 3,
        'needs_assignment' => 1,
    ]);

    // Subpages (dispatch detail and account) receive live sidebar badges from WorkspaceBadgesQuery.
    $detail = $this->actingAs($user)
        ->get("/operations/dispatch-jobs/{$unassignedDraft->id}")
        ->assertOk();
    expect($detail->viewData('page')['props']['badges']['jobs'] ?? null)->toBe(3);

    $account = $this->actingAs($user)
        ->get('/account')
        ->assertOk();
    expect($account->viewData('page')['props']['badges']['jobs'] ?? null)->toBe(3);
    expect($accepted->id)->toBeGreaterThan(0);
});

it('returns every job of a calendar window in one answer while the list still pages', function (): void {
    $user = deskJobsUser();
    for ($index = 0; $index < 30; $index++) {
        deskJobsFixture($user, ['status' => 'scheduled']);
    }
    deskJobsFixture($user, ['status' => 'scheduled', 'scheduled_start' => '2026-11-20 00:00:00', 'scheduled_end' => '2026-11-20 02:00:00']);
    $window = ['view' => 'schedule', 'ends_after' => '2026-08-31T00:00:00+08:00', 'starts_before' => '2026-10-12T00:00:00+08:00'];

    $list = $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?'.http_build_query($window))
        ->assertOk()->assertJsonCount(25, 'jobs')->assertJsonPath('last_page', 2)->assertJsonPath('truncated', false);
    $calendar = $this->getJson('/operations/dispatch-desk/jobs?'.http_build_query([...$window, 'calendar' => 1, 'page' => 2]))
        ->assertOk()->assertJsonCount(30, 'jobs')->assertJsonPath('total', 30)
        ->assertJsonPath('current_page', 1)->assertJsonPath('last_page', 1)->assertJsonPath('truncated', false);

    expect(array_keys($calendar->json()))->toBe(array_keys($list->json()))
        ->and(array_keys($calendar->json('jobs.0')))->toBe(array_keys($list->json('jobs.0')));
});

it('says when a calendar window holds more jobs than one answer carries', function (): void {
    $user = deskJobsUser();
    $row = collect(deskJobsFixture($user, ['status' => 'scheduled'])->getRawOriginal())->except('id')->all();
    foreach (array_chunk(range(1, 500), 50) as $chunk) {
        DispatchJob::query()->insert(array_map(static fn (int $number): array => [...$row, 'reference' => "DESK-BULK-{$number}"], $chunk));
    }

    $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?'.http_build_query([
        'view' => 'schedule', 'calendar' => 1, 'ends_after' => '2026-09-05T00:00:00Z', 'starts_before' => '2026-09-06T00:00:00Z',
    ]))->assertOk()->assertJsonCount(500, 'jobs')->assertJsonPath('total', 501)
        ->assertJsonPath('truncated', true)->assertJsonPath('last_page', 1);
});

it('requires a calendar window of at most six weeks', function (array $query, string $field): void {
    $this->actingAs(deskJobsUser())->getJson('/operations/dispatch-desk/jobs?'.http_build_query(['calendar' => 1, ...$query]))
        ->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    'no window' => [['view' => 'schedule'], 'ends_after'],
    'no window with the attention filter' => [['view' => 'schedule', 'attention' => 1], 'starts_before'],
    'over 42 days' => [['view' => 'schedule', 'ends_after' => '2026-09-01T00:00:00Z', 'starts_before' => '2026-10-13T00:00:01Z'], 'starts_before'],
    'not a calendar view' => [['view' => 'history', 'ends_after' => '2026-09-01T00:00:00Z', 'starts_before' => '2026-09-02T00:00:00Z'], 'calendar'],
]);

it('orders history by the day each job closed, newest first', function (): void {
    $user = deskJobsUser();
    $older = deskJobsFixture($user, ['reference' => 'CLOSED-FIRST']);
    $newer = deskJobsFixture($user, ['reference' => 'CANCELLED-LATER', 'status' => 'cancelled']);
    $older->forceFill(['completed_at' => '2026-09-01 01:00:00', 'updated_at' => '2026-09-20 01:00:00'])->saveQuietly();
    $newer->forceFill(['cancelled_at' => '2026-09-10 01:00:00', 'updated_at' => '2026-09-11 01:00:00'])->saveQuietly();

    $this->actingAs($user)->getJson('/operations/dispatch-desk/jobs?view=history')
        ->assertOk()
        ->assertJsonPath('jobs.0.id', $newer->id)
        ->assertJsonPath('jobs.1.id', $older->id);
});
