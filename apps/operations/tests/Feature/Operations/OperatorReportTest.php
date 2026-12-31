<?php

declare(strict_types=1);

use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

const OPERATOR_REPORT = '/operations/reports/operators?from=2026-10-19&to=2026-10-25';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-24 12:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
    $this->ana = ReportFixtures::user(RoleName::CraneOperator, 'Ana Cruz');
    $this->ben = ReportFixtures::user(RoleName::CraneOperator, 'Ben Dela Rosa');
});

afterEach(fn () => Carbon::setTestNow());

function operatorCredential(User $user, string $name, string $expiresAt, string $status = 'active', string $kind = 'driver_license'): void
{
    PersonnelCredential::query()->create([
        'user_id' => $user->id, 'kind' => $kind, 'credential_number' => 'N01-SECRET-'.uniqid(), 'credential_type' => $name,
        'issued_at' => '2024-01-01', 'expires_at' => $expiresAt, 'status' => $status,
    ]);
}

/** Two operators with jobs, a decline, a replaced crew member, long days and qualifications about to end. */
function operatorReportWeek(User $manager, User $ana, User $ben): void
{
    $done = ReportFixtures::job($manager, 'DONE', '2026-10-19 08:00', '2026-10-19 16:00', DispatchStatus::Completed, '2026-10-19 15:00');
    $open = ReportFixtures::job($manager, 'OPEN', '2026-10-23 08:00', '2026-10-23 16:00');
    $before = ReportFixtures::job($manager, 'BEFORE', '2026-10-18 23:30', '2026-10-19 04:00');
    ReportFixtures::crew($done, $ana);
    ReportFixtures::crew($open, $ana);
    ReportFixtures::crew($before, $ana);
    ReportFixtures::crew($done, $ben);
    ReportFixtures::crew($open, $ben, ['response_status' => 'rejected', 'active_until' => ReportFixtures::at('2026-10-20 09:00')]);
    ReportFixtures::crew(ReportFixtures::job($manager, 'REPLACED', '2026-10-22 08:00'), $ben, ['active_until' => ReportFixtures::at('2026-10-21 09:00')]);

    ReportFixtures::shift($ana, null, [
        [DutyStatus::OPERATING, '2026-10-19 06:00', '2026-10-19 13:00'],
        [DutyStatus::ON_BREAK, '2026-10-19 13:00', '2026-10-19 14:00'],
        [DutyStatus::DRIVING, '2026-10-19 14:00', '2026-10-19 16:00'],
        [DutyStatus::STANDBY, '2026-10-19 16:00', '2026-10-19 16:30'],
    ]);
    ReportFixtures::shift($ana, null, [[DutyStatus::OPERATING, '2026-10-20 06:00', '2026-10-20 16:00']]);
    // Still running at noon on the 24th: six hours so far.
    ReportFixtures::shift($ana, null, [[DutyStatus::OPERATING, '2026-10-24 06:00', null]]);
    ReportFixtures::shift($ana, null, [[DutyStatus::OPERATING, '2026-10-18 23:30', '2026-10-19 01:30']]);
    ReportFixtures::shift($ben, null, [[DutyStatus::OPERATING, '2026-10-19 00:30', '2026-10-19 02:30']], ShiftStatus::LOCKED_OUT);

    operatorCredential($ana, 'Driver licence', '2026-10-23');
    operatorCredential($ana, 'Crane certificate', '2026-11-23');
    operatorCredential($ana, 'First aid', '2026-11-24');
    operatorCredential($ana, 'Old licence', '2025-01-01', 'superseded');
}

it('sums the jobs, hours and long days of each operator', function (): void {
    operatorReportWeek($this->manager, $this->ana, $this->ben);

    $data = $this->actingAs($this->manager)->getJson(OPERATOR_REPORT)->assertOk()->json('data');

    expect($data['rows'])->toBe([
        [
            'operator_id' => $this->ana->id, 'name' => 'Ana Cruz', 'is_active' => true, 'jobs_assigned' => 2, 'jobs_completed' => 1, 'declines' => 0,
            'shifts' => 3, 'operating_minutes' => 1500, 'on_duty_minutes' => 1530, 'days_at_warning' => 2, 'days_at_cap' => 1,
            'qualifications' => [
                ['name' => 'Driver licence', 'expires_at' => '2026-10-23', 'is_expired' => true],
                ['name' => 'Crane certificate', 'expires_at' => '2026-11-23', 'is_expired' => false],
            ],
            'has_credential' => true,
            // The helper records every paper as a driver licence; this one is not yet due.
            'licence' => ['expires_at' => '2026-11-24'],
            'credential_issue' => null,
        ],
        [
            'operator_id' => $this->ben->id, 'name' => 'Ben Dela Rosa', 'is_active' => true, 'jobs_assigned' => 1, 'jobs_completed' => 1, 'declines' => 1,
            'shifts' => 1, 'operating_minutes' => 120, 'on_duty_minutes' => 120, 'days_at_warning' => 0, 'days_at_cap' => 1, 'qualifications' => [],
            'has_credential' => false,
            'licence' => null,
            'credential_issue' => null,
        ],
    ])->and($data['totals'])->toBe([
        // Two jobs had a listed operator; one of them had two, and counts once.
        'operators' => 2, 'jobs_assigned' => 2, 'jobs_completed' => 1, 'declines' => 1, 'shifts' => 4, 'operating_minutes' => 1620,
        'on_duty_minutes' => 1650, 'days_at_warning' => 2, 'days_at_cap' => 2, 'operators_with_expired' => 1, 'operators_with_expiring' => 1,
        'operators_without_credential' => 1,
    ]);
});

it('says who has no certificate or licence recorded, on screen and in the file', function (): void {
    operatorCredential($this->ana, 'Tower crane NC II', '2028-01-01', 'active', 'operator_certification');
    operatorCredential($this->ben, 'Old crane ticket', '2028-01-01', 'revoked', 'operator_certification');
    $cora = ReportFixtures::user(RoleName::CraneOperator, 'Cora Driver');
    operatorCredential($cora, 'LTO professional', '2027-05-01');
    operatorCredential($cora, 'LTO professional', '2028-09-30');
    $dan = ReportFixtures::user(RoleName::CraneOperator, 'Dan Driver');
    PersonnelCredential::query()->create([
        'user_id' => $dan->id, 'kind' => 'driver_license', 'credential_number' => 'N02-SECRET', 'credential_type' => 'LTO professional',
        'issued_at' => '2024-01-01', 'expires_at' => null, 'status' => 'active',
    ]);
    // A medical paper is neither a certificate nor a licence.
    operatorCredential($this->ben, 'First aid', '2028-01-01', 'active', 'medical');
    operatorCredential(ReportFixtures::user(RoleName::CraneOperator, 'Eve Newhire'), 'First aid', '2028-01-01', 'active', 'medical');

    $data = $this->actingAs($this->manager)->getJson(OPERATOR_REPORT)->assertOk()->json('data');
    $filters = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25'];
    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::OperatorSummary, $filters);

    // Ben's certificate was revoked: on record, but not one Assign would take.
    expect(array_column($data['rows'], 'has_credential', 'name'))->toBe(['Ana Cruz' => true, 'Ben Dela Rosa' => true, 'Cora Driver' => true, 'Dan Driver' => true, 'Eve Newhire' => false])
        ->and(array_column($data['rows'], 'credential_issue', 'name'))->toBe([
            'Ana Cruz' => null, 'Ben Dela Rosa' => 'Operator certification is not active', 'Cora Driver' => null, 'Dan Driver' => null, 'Eve Newhire' => null,
        ])
        ->and(array_column($data['rows'], 'licence', 'name'))->toBe([
            'Ana Cruz' => null, 'Ben Dela Rosa' => null, 'Cora Driver' => ['expires_at' => '2028-09-30'], 'Dan Driver' => ['expires_at' => null], 'Eve Newhire' => null,
        ])
        ->and($data['totals']['operators_without_credential'])->toBe(1)
        ->and(array_column($rows, 'Qualification on Record', 'Operator'))->toBe([
            'Ana Cruz' => 'Recorded', 'Ben Dela Rosa' => 'Operator certification is not active',
            'Cora Driver' => 'Driver licence only, valid until 2028-09-30', 'Dan Driver' => 'Driver licence only, no expiry recorded',
            'Eve Newhire' => 'None recorded',
        ])
        ->and(ReportFixtures::exportTotals($this->manager, ReportExportType::OperatorSummary, $filters)['Operators with no certificate or licence recorded'])->toBe(1);
});

it('judges a certificate or licence as Assign does, for the same people', function (): void {
    operatorCredential($this->ana, 'Tower crane NC II', '2028-01-01', 'active', 'operator_certification');
    operatorCredential($this->ben, 'Old crane ticket', '2028-01-01', 'revoked', 'operator_certification');
    $casey = ReportFixtures::user(RoleName::CraneOperator, 'Casey Mendoza');
    operatorCredential($casey, 'Demo qualification', '2027-12-30');
    $eve = ReportFixtures::user(RoleName::CraneOperator, 'Eve Newhire');
    $fay = ReportFixtures::user(RoleName::CraneOperator, 'Fay Lapsed');
    operatorCredential($fay, 'LTO professional', '2026-10-01');

    $rows = collect($this->actingAs($this->manager)->getJson(OPERATOR_REPORT)->assertOk()->json('data.rows'))->keyBy('name');
    $assign = fn (User $user): array => app(DispatchResourceEligibility::class)->standing($user->fresh());

    foreach ([$this->ana, $this->ben, $casey, $eve, $fay] as $user) {
        expect($rows[$user->name]['has_credential'])->toBe($assign($user)['reason'] !== 'No operator certification or driver licence recorded');
    }
    expect($assign($casey)['roles'][1]['eligible'])->toBeTrue()
        ->and($rows['Casey Mendoza'])->toMatchArray(['licence' => ['expires_at' => '2027-12-30'], 'credential_issue' => null])
        ->and($rows['Ben Dela Rosa']['credential_issue'])->toBe($assign($this->ben)['reason'])
        // Said by the list of expired papers, not twice.
        ->and($assign($fay)['reason'])->toBe('Driver licence expired 1 Oct 2026')
        ->and($rows['Fay Lapsed']['credential_issue'])->toBeNull()
        ->and($rows['Fay Lapsed']['qualifications'][0]['is_expired'])->toBeTrue();
});

it('lists the people a link is about first', function (string $first, array $names): void {
    operatorCredential($this->ana, 'Tower crane NC II', '2028-01-01', 'active', 'operator_certification');
    operatorCredential($this->ben, 'Expired paper', '2026-10-01', 'active', 'medical');
    operatorCredential(ReportFixtures::user(RoleName::CraneOperator, 'Cora Lim'), 'Soon licence', '2026-11-01');

    $rows = $this->actingAs($this->manager)->getJson(OPERATOR_REPORT."&first={$first}")->assertOk()->json('data.rows');

    expect(array_column($rows, 'name'))->toBe($names);
})->with([
    'expired' => ['expired', ['Ben Dela Rosa', 'Ana Cruz', 'Cora Lim']],
    'expiring' => ['expiring', ['Cora Lim', 'Ana Cruz', 'Ben Dela Rosa']],
    'no certificate or licence' => ['none', ['Ben Dela Rosa', 'Ana Cruz', 'Cora Lim']],
]);

it('refuses an unknown order', function (): void {
    $this->actingAs($this->manager)->getJson(OPERATOR_REPORT.'&first=licence_number')->assertUnprocessable();
});

it('matches the Hours report of the same days', function (): void {
    operatorReportWeek($this->manager, $this->ana, $this->ben);
    $row = $this->actingAs($this->manager)->getJson(OPERATOR_REPORT)->assertOk()->json('data.rows.0');

    $hours = $this->getJson("/operations/hos-shifts?from=2026-10-19&to=2026-10-25&operator_id={$this->ana->id}")->assertOk();

    expect($hours->json('meta.total'))->toBe($row['shifts'])
        ->and(array_sum(array_column($hours->json('data'), 'counted_minutes')))->toBe($row['operating_minutes']);
});

it('leaves out former operators unless they worked in the period', function (): void {
    $this->ana->forceFill(['is_active' => false])->save();
    $this->ben->forceFill(['is_active' => false])->save();
    ReportFixtures::shift($this->ben, null, [[DutyStatus::OPERATING, '2026-10-19 08:00', '2026-10-19 09:00']]);

    $rows = $this->actingAs($this->manager)->getJson(OPERATOR_REPORT)->assertOk()->json('data.rows');

    expect(array_column($rows, 'name'))->toBe(['Ben Dela Rosa'])
        ->and($rows[0]['is_active'])->toBeFalse();
});

it('needs the same number of queries for two operators or many', function (): void {
    $this->actingAs($this->manager);
    $this->getJson(OPERATOR_REPORT)->assertOk();
    $few = ReportFixtures::queries(fn () => $this->getJson(OPERATOR_REPORT)->assertOk());
    operatorReportWeek($this->manager, $this->ana, $this->ben);
    foreach (range(1, 30) as $number) {
        ReportFixtures::user(RoleName::CraneOperator, sprintf('Operator %02d', $number));
    }

    $data = null;
    $many = ReportFixtures::queries(function () use (&$data): void {
        $data = $this->getJson(OPERATOR_REPORT.'&page=2')->assertOk()->json('data');
    });
    expect($many)->toBe($few)
        ->and($data['rows'])->toHaveCount(7)
        ->and($data['meta'])->toBe(['current_page' => 2, 'last_page' => 2, 'per_page' => 25, 'total' => 32])
        ->and($data['totals']['shifts'])->toBe(4);
});

it('exports the same operators and totals as the screen, without licence numbers', function (): void {
    operatorReportWeek($this->manager, $this->ana, $this->ben);
    $response = $this->actingAs($this->manager)->getJson(OPERATOR_REPORT)->assertOk();
    $totals = $response->json('data.totals');
    $filters = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25'];
    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::OperatorSummary, $filters);

    expect(array_column($rows, 'Operator'))->toBe(array_column($response->json('data.rows'), 'name'))
        ->and($rows[0]['Expired Qualifications'])->toBe('Driver licence (2026-10-23)')
        ->and($rows[0]['Expiring Within 30 Days'])->toBe('Crane certificate (2026-11-23)')
        ->and(array_values(ReportFixtures::exportTotals($this->manager, ReportExportType::OperatorSummary, $filters)))->toEqual([
            $totals['operators'], $totals['jobs_assigned'], $totals['jobs_completed'], $totals['declines'], $totals['shifts'],
            $totals['operating_minutes'] / 60, $totals['on_duty_minutes'] / 60, $totals['days_at_warning'], $totals['days_at_cap'],
            $totals['operators_with_expired'], $totals['operators_with_expiring'], $totals['operators_without_credential'],
        ])
        ->and($response->getContent())->not->toContain('SECRET')
        ->and(json_encode($rows))->not->toContain('SECRET');
});

it('needs both the dispatch and the assignment permission', function (): void {
    $this->getJson(OPERATOR_REPORT)->assertUnauthorized();
    $this->actingAs($this->ana)->getJson(OPERATOR_REPORT)->assertForbidden();

    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::DispatchViewAll->value);
    $this->actingAs($viewer)->getJson(OPERATOR_REPORT)->assertForbidden();
});
