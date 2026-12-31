<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Spatie\Permission\Models\Role;
use Tests\Support\AssignmentFixtures as Fix;

uses(RefreshDatabase::class);

const ROSTER_URL = '/operations/dispatch-resources/operators';

beforeEach(function (): void {
    $this->travelTo(Fix::at('2026-12-28 10:00'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = Fix::manager();
    $this->actingAs($this->manager);
});

/** @return array<string, mixed> */
function rosterRow(string $name, string $query = ''): array
{
    return collect(test()->getJson(ROSTER_URL.$query)->assertOk()->json('data'))->firstWhere('name', $name);
}

it('lists every operator once across pages, blocked first, then ready, check and unavailable', function (): void {
    foreach (range(1, 24) as $number) {
        Fix::operator(sprintf('Ready %02d', $number));
    }
    Fix::operator('Same name');
    Fix::operator('Same name');
    Fix::operator('Zed No Certificate', 'available', []);
    Fix::operator('Ann Unrecorded', null);
    Fix::operator('Ben Leave', 'on_leave');

    $first = $this->getJson(ROSTER_URL)->assertOk();
    $second = $this->getJson(ROSTER_URL.'?page=2')->assertOk();
    $ids = [...$first->json('data.*.id'), ...$second->json('data.*.id')];

    expect($first->json('data'))->toHaveCount(25)
        ->and($first->json('data.0.name'))->toBe('Zed No Certificate')
        ->and($first->json('data.1.name'))->toBe('Ready 01')
        ->and($second->json('data.*.name'))->toBe(['Same name', 'Same name', 'Ann Unrecorded', 'Ben Leave'])
        ->and(array_unique($ids))->toHaveCount(29)
        ->and($first->json('meta'))->toBe([
            'current_page' => 1, 'last_page' => 2, 'per_page' => 25, 'total' => 29, 'from' => 1, 'to' => 25, 'date' => '2026-12-28', 'is_today' => true,
            'search' => null, 'state' => null, 'roster_total' => 29,
        ])
        ->and($first->json('counts'))->toBe(['all' => 29, 'ready' => 26, 'check' => 1, 'unavailable' => 1, 'blocked' => 1]);
});

it('goes to the last page when the asked page no longer exists', function (): void {
    Fix::operator('Only One');

    $this->getJson(ROSTER_URL.'?page=9')->assertOk()->assertJsonPath('meta.current_page', 1)->assertJsonPath('data.0.name', 'Only One');
});

it('filters by state without changing the counts, and counts follow the search', function (): void {
    Fix::operator('Ana Ready');
    Fix::operator('Ana Leave', 'on_leave');
    Fix::operator('Bob Ready');

    $this->getJson(ROSTER_URL.'?state=unavailable')->assertOk()
        ->assertJsonPath('data.*.name', ['Ana Leave'])
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('counts', ['all' => 3, 'ready' => 2, 'check' => 0, 'unavailable' => 1, 'blocked' => 0]);
    $this->getJson(ROSTER_URL.'?search=ana')->assertOk()
        ->assertJsonPath('counts', ['all' => 2, 'ready' => 1, 'check' => 0, 'unavailable' => 1, 'blocked' => 0]);
});

it('says which filters it answered and how many operators there are in all', function (): void {
    Fix::operator('Ana Ready');
    Fix::operator('Ana Leave', 'on_leave');
    Fix::operator('Bob Ready');

    $this->getJson(ROSTER_URL.'?search=%20ana%20&state=unavailable')->assertOk()
        ->assertJsonPath('meta.search', 'ana')
        ->assertJsonPath('meta.state', 'unavailable')
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('meta.roster_total', 3);
    $this->getJson(ROSTER_URL.'?state=all')->assertOk()->assertJsonPath('meta.state', null);
});

it('does not call a certificate expired while it only ends before the chosen day', function (): void {
    Fix::operator('Ends Friday', 'available', ['operator_certification' => ['expires_at' => '2027-01-01']]);
    Fix::operator('Ended Already', 'available', ['operator_certification' => ['expires_at' => '2026-12-20']]);

    expect(rosterRow('Ends Friday', '?date=2027-01-02')['readiness']['reason'])->toBe('Operator certification ends 1 Jan 2027')
        ->and(rosterRow('Ended Already')['readiness']['reason'])->toBe('Operator certification expired 20 Dec 2026');
});

it('searches names and certificates literally', function (): void {
    Fix::operator('Percent 100% Person');
    Fix::operator('Slug Holder', 'available', ['operator_certification' => ['credential_type' => 'tower_crane_operation']]);
    Fix::operator('Old Paper', 'available', ['driver_license' => ['credential_type' => 'Tower crane operation', 'status' => 'revoked']]);

    $names = fn (string $search): array => $this->getJson(ROSTER_URL.'?search='.urlencode($search))->assertOk()->json('data.*.name');

    expect($names('%'))->toBe(['Percent 100% Person'])
        ->and($names('TOWER crane'))->toBe(['Slug Holder'])
        ->and($names('mobile'))->toBe(['Percent 100% Person'])
        ->and($names('_'))->toBe([]);
});

it('shows every open assignment that touches the chosen day', function (): void {
    $operator = Fix::operator('Busy Operator');
    $night = Fix::job($this->manager, 'DSP-NIGHT', '2026-12-29 22:00', '2026-12-30 02:00');
    Fix::assign($night, $operator, 'driver', ['response_status' => 'pending']);
    Fix::assign(Fix::job($this->manager, 'DSP-UNDATED', values: ['status' => DispatchStatus::Draft]), $operator);
    Fix::assign(Fix::job($this->manager, 'DSP-ENDS-AT-MIDNIGHT', '2026-12-29 20:00', '2026-12-30 00:00'), $operator);
    Fix::assign(Fix::job($this->manager, 'DSP-DONE', '2026-12-30 08:00', '2026-12-30 10:00', ['status' => DispatchStatus::Completed]), $operator);
    Fix::assign(Fix::job($this->manager, 'DSP-ENDED', '2026-12-30 08:00', '2026-12-30 10:00'), $operator, values: ['active_until' => now()]);

    $row = rosterRow('Busy Operator', '?date=2026-12-30');

    expect(array_column($row['commitments'], 'reference'))->toBe(['DSP-NIGHT', 'DSP-UNDATED'])
        ->and($row['commitments'][0])->toBe([
            'job_id' => $night->id, 'reference' => 'DSP-NIGHT', 'title' => 'Work DSP-NIGHT', 'site' => 'Taguig yard',
            'starts_at' => Fix::at('2026-12-29 22:00')->toIso8601String(), 'ends_at' => Fix::at('2026-12-30 02:00')->toIso8601String(),
            'status' => ['value' => 'scheduled', 'label' => 'Scheduled'], 'assignment_type' => 'driver', 'assignment_label' => 'Driver',
            'response' => ['value' => 'pending', 'label' => 'Pending response'],
        ])
        ->and($row['has_overlap'])->toBeFalse()
        ->and($row['readiness']['state'])->toBe('ready');
});

it('does not call a double-booked person ready', function (): void {
    $operator = Fix::operator('Double Booked');
    Fix::assign(Fix::job($this->manager, 'DSP-A', '2026-12-30 08:00', '2026-12-30 12:00'), $operator);
    Fix::assign(Fix::job($this->manager, 'DSP-B', '2026-12-30 11:00', '2026-12-30 14:00'), $operator);

    expect(rosterRow('Double Booked', '?date=2026-12-30'))
        ->has_overlap->toBeTrue()
        ->readiness->toMatchArray(['state' => 'check', 'reason' => 'Booked on two jobs at the same time'])
        ->and(rosterRow('Double Booked', '?date=2026-12-31'))->has_overlap->toBeFalse()->readiness->state->toBe('ready');
});

it('says who is on a job now, only for today, even after the planned end', function (): void {
    $operator = Fix::operator('Working Now');
    $job = Fix::job($this->manager, 'DSP-NOW', '2026-12-28 05:00', '2026-12-28 09:00', ['status' => DispatchStatus::Working]);
    Fix::assign($job, $operator);

    expect(rosterRow('Working Now'))
        ->availability->toBe(['value' => 'on_job_now', 'label' => 'On a job now'])
        ->on_job_now->toBe(['id' => $job->id, 'reference' => 'DSP-NOW', 'title' => 'Work DSP-NOW', 'status' => ['value' => 'working', 'label' => 'Working']])
        ->readiness->toMatchArray(['state' => 'check', 'reason' => 'On a job now: DSP-NOW'])
        ->commitments->toHaveCount(1)
        ->and(rosterRow('Working Now', '?date=2026-12-29'))
        ->availability->toBe(['value' => 'available', 'label' => 'Available'])
        ->on_job_now->toBeNull()
        ->readiness->state->toBe('ready');
});

it('judges certificates on the chosen day', function (): void {
    Fix::operator('Expires Friday', 'available', ['operator_certification' => ['expires_at' => '2027-01-01']]);

    expect(rosterRow('Expires Friday')['readiness']['state'])->toBe('ready')
        ->and(rosterRow('Expires Friday')['credential_summaries'][0])->toMatchArray([
            'name' => 'TESDA NC II Mobile Crane Operation', 'kind_label' => 'Operator certification', 'status' => 'valid', 'expires_at' => '2027-01-01', 'expires_soon' => true,
        ])
        ->and(rosterRow('Expires Friday', '?date=2027-01-02')['readiness']['state'])->toBe('blocked')
        ->and(rosterRow('Expires Friday', '?date=2027-01-02')['credential_summaries'][0]['status'])->toBe('expired');
});

it('counts the same people as unassignable as Today does', function (): void {
    Fix::operator('No Certificate', 'available', []);
    Fix::operator('On Leave', 'on_leave');
    $double = Fix::operator('Double Booked');
    Fix::assign(Fix::job($this->manager, 'DSP-A', '2026-12-28 12:00', '2026-12-28 15:00'), $double);
    Fix::assign(Fix::job($this->manager, 'DSP-B', '2026-12-28 13:00', '2026-12-28 16:00'), $double);

    $counts = $this->getJson(ROSTER_URL)->json('counts');

    $this->get('/')->assertInertia(fn (Assert $page) => $page->reloadOnly('crewStanding', fn (Assert $today) => $today
        ->where('crewStanding.total', $counts['all'])
        ->where('crewStanding.held', fn ($held): bool => count($held) === $counts['blocked'] + $counts['unavailable'])));
});

it('sends the first page with the Assign section and reads its filters from the address', function (): void {
    Fix::operator('Ana Ready');
    Fix::operator('Ben Leave', 'on_leave');

    $names = function (string $query) {
        $found = [];
        $this->get("/?view=assign{$query}")->assertOk()->assertInertia(function (Assert $page) use (&$found): void {
            $page->loadDeferredProps('workspace-assign', function (Assert $props) use (&$found): void {
                $found = $props->toArray()['props']['operators'];
            });
        });

        return $found;
    };

    expect($names('')['data'])->toHaveCount(2)
        ->and(array_column($names('&operator_state=unavailable')['data'], 'name'))->toBe(['Ben Leave'])
        ->and(array_column($names('&operator_search=ana')['data'], 'name'))->toBe(['Ana Ready'])
        ->and($names('&operator_date=2026-12-30')['meta']['date'])->toBe('2026-12-30')
        ->and($names('&operator_search[]=x&operator_state[]=x&operator_date=0000-13-99&operator_page[]=2')['data'])->toHaveCount(2);
});

it('refuses bad filters', function (string $query): void {
    $this->getJson(ROSTER_URL.$query)->assertUnprocessable();
})->with(['?search[]=x', '?state[]=ready', '?state=tired', '?date[]=2026-12-28', '?date=28-12-2026', '?date=0000-01-01', '?page[]=2', '?page=0', '?search='.str_repeat('a', 81)]);

it('is for people who may see all assignments, and only signed in', function (): void {
    $this->actingAs(Fix::operator('Nosy Operator'))->getJson(ROSTER_URL)->assertForbidden();
    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo(PermissionName::AssignmentsViewAll->value);
    $this->actingAs($this->manager->fresh())->getJson(ROSTER_URL)->assertForbidden();
    auth()->logout();
    $this->getJson(ROSTER_URL)->assertUnauthorized();
});

it('sends no personal data and asks the same number of questions for one person and for many', function (): void {
    $busy = function (int $number): User {
        $operator = Fix::operator("Operator {$number}");
        Fix::assign(Fix::job($this->manager, "DSP-Q{$number}", '2026-12-28 08:00', '2026-12-28 12:00', ['status' => DispatchStatus::Working]), $operator);
        Fix::onDuty($operator, 3);

        return $operator;
    };
    $busy(1);
    $one = Fix::queries(fn () => $this->getJson(ROSTER_URL)->assertOk());
    array_map($busy, range(2, 12));

    expect(Fix::queries(fn () => $this->getJson(ROSTER_URL)->assertOk()))->toBe($one);

    $body = $this->getJson(ROSTER_URL)->getContent();
    expect($body)->not->toContain('SECRET')->not->toContain('+63 917')->not->toContain('@')
        ->and(json_decode($body, true)['data'][0])->not->toHaveKeys(['email', 'phone', 'username', 'employee_number', 'profile']);
});
