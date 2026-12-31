<?php

declare(strict_types=1);

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Queries\AssetCandidateQuery;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CredentialSummary;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\ViewModels\GptWorkspaceViewModel;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\Support\AssignmentFixtures as Fix;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo(Fix::at('2026-12-28 17:00'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = Fix::manager();
    $this->actingAs($this->manager);
});

/** @return array<string, mixed>|null */
function crewCandidate(DispatchJob $job, User $person, array $filters = []): ?array
{
    $request = ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel', ...$filters]);

    return collect(app(PersonnelCandidateQuery::class)->page($job->refresh(), $request)->data)->firstWhere('id', $person->id);
}

/** @return array<string, mixed> */
function unitCandidate(DispatchJob $job, OperationalAsset $unit): array
{
    $request = ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'assets']);

    return collect(app(AssetCandidateQuery::class)->page($job, $request)->data)->firstWhere('id', $unit->id);
}

function wordingUnit(string $code, AssetStatus $status): OperationalAsset
{
    return OperationalAsset::query()->create(['code' => $code, 'name' => "Crane {$code}", 'kind' => 'mobile_crane', 'status' => $status]);
}

it('writes a certificate name from a slug and leaves human text alone', function (?string $type, ?string $name): void {
    expect(CredentialSummary::name($type))->toBe($name);
})->with([
    ['TESDA NC-II Mobile Crane Operation', 'TESDA NC-II Mobile Crane Operation'],
    ['tesda_nc_ii_mobile_crane', 'TESDA NC II Mobile Crane'],
    ['mobile-crane', 'Mobile Crane'],
    ['Mobile crane operator', 'Mobile crane operator'],
    ['rigging', 'Rigging'],
    ['  ', null],
    [null, null],
]);

it('names the same certificate the same way in the picker, the saved crew and a suggestion', function (): void {
    $operator = Fix::operator('Noel Castillo', credentials: ['operator_certification' => ['credential_type' => 'tesda_nc_ii', 'expires_at' => '2027-01-05']]);
    $job = Fix::job($this->manager, 'DSP-CERT', '2026-12-30 08:00', '2026-12-30 12:00');
    $expected = ['name' => 'TESDA NC II', 'kind_label' => 'Operator certification', 'status' => 'valid', 'expires_at' => '2027-01-05', 'expires_soon' => true];

    $candidate = crewCandidate($job, $operator);
    $suggestion = new GptRecommendation(['purpose' => 'dispatch_assignment', 'status' => 'pending_review', 'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id,
        'recommendation' => ['proposed_personnel' => [['user_id' => $operator->id, 'assignment_type' => 'crane_operator'], ['user_id' => $operator->id, 'assignment_type' => 'driver']]]]);
    $suggested = GptWorkspaceViewModel::gptRecommendations(collect([$suggestion]))[0]['proposed_personnel'];
    Fix::assign($job, $operator);
    $saved = $this->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps('job.personnel_assignments.0.credential');

    expect($candidate['credential'])->toMatchArray($expected)
        ->and($candidate['warnings'][0]['message'])->toBe('TESDA NC II expires 5 Jan 2027 (within 30 days).')
        ->and($saved)->toMatchArray($expected)
        ->and($suggested[0]['credential'])->toMatchArray($expected)
        ->and($suggested[1]['credential'])->toMatchArray(['name' => null, 'kind_label' => 'Driver license', 'status' => 'missing', 'expires_at' => null]);
});

it('judges a certificate at the scheduled start of a late job and only cautions that it expired since', function (): void {
    $operator = Fix::operator('Late Paper', credentials: ['operator_certification' => ['credential_type' => 'tesda_nc_ii', 'expires_at' => '2026-12-27']]);
    $late = Fix::job($this->manager, 'DSP-LATE', '2026-12-26 08:00', '2026-12-29 12:00');

    expect(crewCandidate($late, $operator))
        ->eligible->toBeTrue()
        ->reasons->toBe([])
        ->credential->toMatchArray(['status' => 'valid', 'expires_at' => '2026-12-27', 'expires_soon' => false])
        ->warnings->toBe([['code' => 'credential_expired_since_start', 'severity' => 'warning', 'message' => 'TESDA NC II expired 27 Dec 2026.']]);

    $this->post("/operations/dispatch-jobs/{$late->id}/assignments", [
        'version' => $late->refresh()->version, 'personnel' => [['user_id' => $operator->id, 'assignment_type' => 'crane_operator']],
    ])->assertSessionHasNoErrors();
    expect($late->personnelAssignments()->where('user_id', $operator->id)->exists())->toBeTrue();
});

it('blocks a certificate that had already expired when the late job was to start', function (): void {
    $operator = Fix::operator('Long Expired', credentials: ['operator_certification' => ['expires_at' => '2026-12-25']]);
    $late = Fix::job($this->manager, 'DSP-LATE', '2026-12-26 08:00', '2026-12-29 12:00');

    expect(crewCandidate($late, $operator))
        ->eligible->toBeFalse()
        ->credential->toMatchArray(['status' => 'expired', 'expires_soon' => false])
        ->warnings->toBe([])
        ->reasons->toBe(['Operator certification expired 25 Dec 2026.']);
});

it('judges certificates on the stored date of the job and says when one ends before it', function (): void {
    $operator = Fix::operator('Ends Before', credentials: ['operator_certification' => ['expires_at' => '2026-12-29']]);
    $early = Fix::job($this->manager, 'DSP-EARLY', '2026-12-30 00:30', '2026-12-30 05:00');
    $job = Fix::job($this->manager, 'DSP-DAY', '2026-12-30 09:00', '2026-12-30 12:00');

    // 00:30 on 30 December in Manila is stored as 29 December (UTC), the date the rule compares.
    expect(crewCandidate($early, $operator)['eligible'])->toBeTrue()
        ->and(crewCandidate($job, $operator)['reasons'])->toBe(['Operator certification expires 29 Dec 2026, before this job starts.']);
});

it('returns hours with their day and cautions only for that day or the open shift', function (): void {
    $tired = Fix::operator('Arturo Domingo');
    Fix::onDuty($tired, 9.8);
    $today = Fix::job($this->manager, 'DSP-TODAY', '2026-12-28 20:00', '2026-12-28 22:00');
    $tomorrow = Fix::job($this->manager, 'DSP-TOMORROW', '2026-12-29 01:30', '2026-12-29 04:00');
    $afterMidnight = Fix::job($this->manager, 'DSP-MIDNIGHT', '2026-12-29 00:30', '2026-12-29 01:15');

    expect(crewCandidate($today, $tired))
        ->hos_summary->toMatchArray(['day' => '2026-12-28', 'hours_elapsed' => 9.8, 'dole_warning' => true])
        ->hos_applies_to_job->toBeTrue()
        ->and(crewCandidate($today, $tired)['warnings'])->toBe([[
            'code' => 'hos_would_pass_10h', 'severity' => 'danger',
            'message' => '9.8 h so far today; this 2 h job would take them to about 11.8 h. The limit is 10 h.',
        ]])
        ->and(array_column(crewCandidate($afterMidnight, $tired)['warnings'], 'code'))->toBe(['hos_would_pass_10h'])
        ->and(crewCandidate($tomorrow, $tired))
        ->hos_summary->toMatchArray(['day' => '2026-12-28', 'hours_elapsed' => 9.8])
        ->hos_applies_to_job->toBeFalse()
        ->warnings->toBe([]);
});

it('lists people over the limit after everyone else who can be assigned, on every page', function (): void {
    $over = Fix::operator('Arturo Domingo');
    Fix::onDuty($over, 12.2);
    $declined = Fix::operator('Bea Declined');
    Fix::operator('Carlo Reyes');
    Fix::operator('Zeny Cruz');
    $today = Fix::job($this->manager, 'DSP-TODAY', '2026-12-28 20:00', '2026-12-28 22:00');
    $tomorrow = Fix::job($this->manager, 'DSP-TOMORROW', '2026-12-29 08:00', '2026-12-29 12:00');
    Fix::decline($today, $declined);
    $names = fn (DispatchJob $job, array $filters): array => array_column(app(PersonnelCandidateQuery::class)->page(
        $job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel', ...$filters]),
    )->data, 'name');
    $last = ['Carlo Reyes', 'Zeny Cruz', 'Bea Declined', 'Arturo Domingo'];

    expect($names($today, []))->toBe($last)
        ->and($names($today, ['eligible_only' => 1]))->toBe($last)
        ->and($names($tomorrow, []))->toBe(['Arturo Domingo', 'Bea Declined', 'Carlo Reyes', 'Zeny Cruz'])
        ->and(crewCandidate($today, $over))
        ->eligible->toBeTrue()
        ->warnings->toBe([['code' => 'hos_cap_reached_10h', 'severity' => 'danger', 'message' => '12.2 of 10 h today: the phone will not let them start work.']]);

    foreach (range(1, 25) as $n) {
        Fix::operator(sprintf('Crew %02d', $n));
    }
    expect($names($today, ['per_page' => 25]))->not->toContain('Arturo Domingo')
        ->and($names($today, ['per_page' => 25, 'page' => 2]))->toContain('Arturo Domingo');
});

it('adds the planned length of the job to the hours so far, and only what is known', function (): void {
    $tired = Fix::operator('Arturo Domingo');
    Fix::onDuty($tired, 7);
    $codes = fn (DispatchJob $job): array => array_column(crewCandidate($job, $tired)['warnings'], 'code');

    expect($codes(Fix::job($this->manager, 'DSP-FITS', '2026-12-28 18:00', '2026-12-28 21:00')))->toBe([])
        ->and(crewCandidate(Fix::job($this->manager, 'DSP-LONG', '2026-12-28 18:00', '2026-12-28 21:30'), $tired)['warnings'][0]['message'])
        ->toBe('7.0 h so far today; this 3.5 h job would take them to about 10.5 h. The limit is 10 h.')
        ->and($codes(Fix::job($this->manager, 'DSP-NEXTDAY', '2026-12-29 08:00', '2026-12-29 17:00')))->toBe([])
        // Work hours per day are not recorded for a job over several days.
        ->and($codes(Fix::job($this->manager, 'DSP-DAYS', '2026-12-28 18:00', '2026-12-31 17:00')))->toBe([])
        ->and($codes(Fix::job($this->manager, 'DSP-OPEN')))->toBe([]);
});

it('counts only what is left of a job that is being worked on', function (): void {
    $fresh = Fix::operator('Noel Castillo');
    Fix::onDuty($fresh, 5);
    $tired = Fix::operator('Arturo Domingo');
    Fix::onDuty($tired, 8.5);
    $running = Fix::job($this->manager, 'DSP-RUN', '2026-12-28 08:00', '2026-12-28 19:00', ['status' => DispatchStatus::Working]);
    $overdue = Fix::job($this->manager, 'DSP-OVERDUE', '2026-12-28 08:00', '2026-12-28 16:00', ['status' => DispatchStatus::Working]);

    expect(crewCandidate($running, $fresh)['warnings'])->toBe([])
        ->and(crewCandidate($running, $tired)['warnings'][0]['message'])
        ->toBe('8.5 h so far today; the 2 h left of this job would take them to about 10.5 h. The limit is 10 h.')
        ->and(crewCandidate($overdue, $tired)['warnings'])->toBe([]);
});

it('lists people the job would take past the limit and people with an open SOS after everyone else', function (): void {
    $wouldPass = Fix::operator('Arturo Domingo');
    Fix::onDuty($wouldPass, 9.6);
    $inSos = Fix::operator('Bea Alarm');
    SosIncident::factory()->create(['reporter_id' => $inSos->id]);
    $over = Fix::operator('Abel Over');
    Fix::onDuty($over, 12.2);
    Fix::operator('Carlo Reyes');
    Fix::operator('Zeny Cruz');
    $today = Fix::job($this->manager, 'DSP-TODAY', '2026-12-28 18:00', '2026-12-28 21:00');
    $names = function (array $filters, ?User $viewer) use ($today): array {
        $request = ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel', ...$filters]);
        $request->setUserResolver(static fn (): ?User => $viewer);

        return array_column(app(PersonnelCandidateQuery::class)->page($today, $request)->data, 'name');
    };
    $order = ['Carlo Reyes', 'Zeny Cruz', 'Arturo Domingo', 'Bea Alarm', 'Abel Over'];

    expect($names([], $this->manager))->toBe($order)
        ->and($names(['eligible_only' => 1], $this->manager))->toBe($order)
        ->and($names(['per_page' => 2, 'page' => 2], $this->manager))->toBe(['Arturo Domingo', 'Bea Alarm'])
        ->and($names(['per_page' => 2, 'page' => 2, 'eligible_only' => 1], $this->manager))->toBe(['Arturo Domingo', 'Bea Alarm']);

    // The order must not give away an SOS to someone who may not see it.
    Role::findByName(RoleName::OperationsManager->value)->revokePermissionTo(PermissionName::SosView->value);
    expect($names([], $this->manager->fresh()))->toBe(['Bea Alarm', 'Carlo Reyes', 'Zeny Cruz', 'Arturo Domingo', 'Abel Over']);
});

it('tells what else a person is booked on that day', function (): void {
    $operator = Fix::operator('Booked Twice');
    $free = Fix::operator('Free Person');
    $job = Fix::job($this->manager, 'DSP-THIS', '2026-12-30 13:00', '2026-12-30 16:00');
    $morning = Fix::job($this->manager, 'DSP-MORNING', '2026-12-30 09:00', '2026-12-30 12:00');
    foreach ([$morning, $job, Fix::job($this->manager, 'DSP-OTHERDAY', '2026-12-31 09:00', '2026-12-31 12:00'),
        Fix::job($this->manager, 'DSP-CANCELLED', '2026-12-30 07:00', '2026-12-30 08:00', ['status' => DispatchStatus::Cancelled])] as $booked) {
        Fix::assign($booked, $operator);
    }

    expect(crewCandidate($job, $operator))
        ->jobs_that_day->toBe([[
            'job_id' => $morning->id, 'reference' => 'DSP-MORNING',
            'starts_at' => $morning->scheduled_start->toIso8601String(), 'ends_at' => $morning->scheduled_end->toIso8601String(),
            'status' => ['value' => 'scheduled', 'label' => 'Scheduled'],
        ]])
        ->jobs_that_day_total->toBe(1)
        ->and(crewCandidate($job, $free))->jobs_that_day->toBe([])->jobs_that_day_total->toBe(0);

    foreach (range(1, 5) as $hour) {
        Fix::assign(Fix::job($this->manager, "DSP-H{$hour}", "2026-12-30 0{$hour}:00", "2026-12-30 0{$hour}:30"), $operator);
    }
    expect(crewCandidate($job, $operator))
        ->jobs_that_day_total->toBe(6)
        ->and(array_column(crewCandidate($job, $operator)['jobs_that_day'], 'reference'))->toBe(['DSP-H1', 'DSP-H2', 'DSP-H3', 'DSP-H4', 'DSP-H5']);
});

it('covers every Manila day of a job that runs past midnight', function (): void {
    $operator = Fix::operator('Night Crew');
    $night = Fix::job($this->manager, 'DSP-NIGHT', '2026-12-29 22:00', '2026-12-30 02:00');
    Fix::assign(Fix::job($this->manager, 'DSP-NEXTDAY', '2026-12-30 15:00', '2026-12-30 18:00'), $operator);

    expect(array_column(crewCandidate($night, $operator)['jobs_that_day'], 'reference'))->toBe(['DSP-NEXTDAY']);
});

it('does not call someone who is working now plainly available', function (): void {
    $operator = Fix::operator('Working Now');
    $resting = Fix::operator('Resting');
    $now = Fix::job($this->manager, 'DSP-NOW', '2026-12-28 08:00', '2026-12-28 16:00', ['status' => DispatchStatus::EnRoute]);
    Fix::assign($now, $operator);
    $next = Fix::job($this->manager, 'DSP-NEXT', '2026-12-30 08:00', '2026-12-30 12:00');

    expect(crewCandidate($next, $operator))
        ->eligible->toBeTrue()
        ->availability->toBe(['value' => 'on_job_now', 'label' => 'On a job now'])
        ->on_job_now->toMatchArray(['id' => $now->id, 'reference' => 'DSP-NOW'])
        ->and(crewCandidate($next, $resting))->availability->value->toBe('available')->on_job_now->toBeNull();
});

it('keeps the recorded reason for someone on leave who still has a running job', function (): void {
    $operator = Fix::operator('Left Early', 'on_leave');
    Fix::assign(Fix::job($this->manager, 'DSP-NOW', '2026-12-28 08:00', '2026-12-28 16:00', ['status' => DispatchStatus::Working]), $operator);

    expect(crewCandidate(Fix::job($this->manager, 'DSP-NEXT', '2026-12-30 08:00', '2026-12-30 12:00'), $operator)['availability']['value'])->toBe('on_leave');
});

it('says in plain words why a unit cannot be used', function (): void {
    $next = Fix::job($this->manager, 'DSP-NEXT', '2026-12-30 08:00', '2026-12-30 12:00');
    $busy = wordingUnit('CRN-BUSY', AssetStatus::Working);
    $running = Fix::job($this->manager, 'DSP-RUN', '2026-12-28 08:00', '2026-12-28 18:00', ['status' => DispatchStatus::Working]);
    $running->assetAssignments()->create(['operational_asset_id' => $busy->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $this->manager->id]);
    $expected = [
        'CRN-BUSY is still out on DSP-RUN; it can be assigned when that job is finished.' => $busy,
        'In use now.' => wordingUnit('CRN-USED', AssetStatus::Assigned),
        'Out of service: under maintenance.' => wordingUnit('CRN-SHOP', AssetStatus::UnderMaintenance),
        'Out of service: waiting for parts.' => wordingUnit('CRN-PARTS', AssetStatus::AwaitingParts),
        'Out of service: being inspected.' => wordingUnit('CRN-CHECK', AssetStatus::UnderInspection),
        'Out of service.' => wordingUnit('CRN-OUT', AssetStatus::Unavailable),
    ];

    foreach ($expected as $reason => $unit) {
        expect(unitCandidate($next, $unit)['reasons'][0])->toBe($reason)
            ->and(app(DispatchResourceEligibility::class)->asset($unit->fresh(), 'mobile_crane', $next)['reasons'][0])->toBe($reason);
    }
});

it('names the unit and its other job in the checks of a saved unit', function (): void {
    $unit = wordingUnit('CRN-BUSY', AssetStatus::Working);
    $next = Fix::job($this->manager, 'DSP-NEXT', '2026-12-30 08:00', '2026-12-30 12:00');
    foreach ([$next, Fix::job($this->manager, 'DSP-RUN', '2026-12-28 08:00', '2026-12-28 18:00', ['status' => DispatchStatus::Working])] as $job) {
        $job->assetAssignments()->create(['operational_asset_id' => $unit->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $this->manager->id]);
    }

    $blockers = $this->get("/operations/dispatch-jobs/{$next->id}")->assertOk()->inertiaProps('activation.blockers');

    expect(implode(' ', $blockers))->toContain('CRN-BUSY is still out on DSP-RUN; it can be assigned when that job is finished.');
});

it('searches people and units literally', function (): void {
    $operator = Fix::operator('Percent 100% Person');
    $job = Fix::job($this->manager, 'DSP-FIND', '2026-12-30 08:00', '2026-12-30 12:00');
    $plain = Fix::operator('Plain Person');

    expect(crewCandidate($job, $operator, ['search' => '100%']))->not->toBeNull()
        ->and(crewCandidate($job, $plain, ['search' => '%']))->toBeNull()
        ->and(crewCandidate($job, $plain, ['search' => 'PLAIN']))->not->toBeNull();
});

it('asks the same number of questions for one candidate and for many', function (): void {
    $job = Fix::job($this->manager, 'DSP-NEXT', '2026-12-30 08:00', '2026-12-30 12:00');
    $add = function (int $n): void {
        $operator = Fix::operator("Operator {$n}");
        $unit = wordingUnit("CRN-{$n}", AssetStatus::Working);
        $running = Fix::job($this->manager, "DSP-RUN{$n}", '2026-12-28 08:00', '2026-12-28 18:00', ['status' => DispatchStatus::Working]);
        Fix::assign($running, $operator);
        $running->assetAssignments()->create(['operational_asset_id' => $unit->id, 'assignment_type' => 'mobile_crane', 'assigned_by' => $this->manager->id]);
    };
    $page = function () use ($job): void {
        app(PersonnelCandidateQuery::class)->page($job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel']));
        app(AssetCandidateQuery::class)->page($job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'assets']));
    };
    $add(1);
    $one = Fix::queries($page);
    array_map($add, range(2, 8));

    expect(Fix::queries($page))->toBe($one);
});
