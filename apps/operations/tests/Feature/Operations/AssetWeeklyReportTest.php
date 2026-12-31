<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Queries\CalculateHosClocksQuery;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    // Wednesday 2026-09-23 10:00 Manila; week = Mon 21 – Sun 27 Sep.
    Carbon::setTestNow(Carbon::parse('2026-09-23 02:00:00', 'UTC'));
});

afterEach(fn () => Carbon::setTestNow());

function assetWeeklyUser(RoleName $role, string $name): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

/** @return array{manager: User, operator: User, asset: OperationalAsset, job: DispatchJob} */
function seedAssetWeek(): array
{
    $manager = assetWeeklyUser(RoleName::OperationsManager, 'Maria Manager');
    $operator = assetWeeklyUser(RoleName::CraneOperator, 'Oscar Operator');

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-77',
        'name' => '70T Mobile Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
        'baseline_burn_rate' => 12,
        'burn_rate_unit' => 'litres_per_hour',
    ]);
    $otherAsset = OperationalAsset::query()->create(['code' => 'TRK-01', 'name' => 'Truck', 'kind' => 'truck', 'status' => AssetStatus::Working]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-WK-1',
        'client' => 'Metro Rail',
        'title' => 'Girder lift',
        'site' => 'Pier 4',
        'status' => DispatchStatus::Dispatched,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => Carbon::parse('2026-09-22 00:00:00', 'UTC'),
        'scheduled_end' => Carbon::parse('2026-09-22 08:00:00', 'UTC'),
        'created_by' => $manager->id,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane', 'assigned_by' => $manager->id,
        'active_from' => Carbon::parse('2026-09-22 00:00:00', 'UTC'),
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'user_id' => $operator->id,
        'assignment_type' => 'operator', 'assigned_by' => $manager->id,
        'active_from' => Carbon::parse('2026-09-22 00:00:00', 'UTC'),
    ]);

    // 6h shift on this crane, plus a 2h shift on another asset the same week.
    OperatorShift::query()->create([
        'user_id' => $operator->id, 'operational_asset_id' => $asset->id, 'dispatch_job_id' => $job->id,
        'status' => ShiftStatus::COMPLETED,
        'started_at' => Carbon::parse('2026-09-22 00:00:00', 'UTC'),
        'ended_at' => Carbon::parse('2026-09-22 06:00:00', 'UTC'),
        'operating_minutes' => 300,
    ]);
    OperatorShift::query()->create([
        'user_id' => $operator->id, 'operational_asset_id' => $otherAsset->id,
        'status' => ShiftStatus::COMPLETED,
        'started_at' => Carbon::parse('2026-09-24 00:00:00', 'UTC'),
        'ended_at' => Carbon::parse('2026-09-24 02:00:00', 'UTC'),
    ]);

    $request = FuelRequest::query()->create([
        'reference' => 'FUEL-WK-1', 'requester_id' => $operator->id,
        'operational_asset_id' => $asset->id, 'dispatch_job_id' => $job->id,
        'quantity_litres' => 80, 'fuel_type' => 'diesel', 'purpose' => 'Lift day',
        'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $request->id, 'recorded_by' => $manager->id,
        'quantity_litres' => 75.5, 'price_per_litre' => 62.40, 'total_cost' => 4711.20,
        'fuel_station' => 'Petron EDSA', 'effective_burn_rate' => 12.6, 'is_anomaly' => false,
        'recorded_at' => Carbon::parse('2026-09-22 01:00:00', 'UTC'),
    ]);
    // Last week's log (on its own 1:1 fuel request) must not leak into this week.
    $lastWeekRequest = FuelRequest::query()->create([
        'reference' => 'FUEL-WK-0', 'requester_id' => $operator->id,
        'operational_asset_id' => $asset->id, 'dispatch_job_id' => $job->id,
        'quantity_litres' => 999, 'fuel_type' => 'diesel', 'purpose' => 'Prior week lift',
        'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $lastWeekRequest->id, 'recorded_by' => $manager->id,
        'quantity_litres' => 999, 'total_cost' => 1, 'recorded_at' => Carbon::parse('2026-09-15 01:00:00', 'UTC'),
    ]);

    JobReport::query()->create([
        'dispatch_job_id' => $job->id, 'author_id' => $operator->id,
        'work_summary' => 'Set two girders on pier 4',
        'started_at' => Carbon::parse('2026-09-22 00:30:00', 'UTC'),
        'ended_at' => Carbon::parse('2026-09-22 05:00:00', 'UTC'),
        'submitted_at' => Carbon::parse('2026-09-22 06:00:00', 'UTC'),
    ]);

    return compact('manager', 'operator', 'asset', 'job');
}

it('builds the asset week from recorded fuel, shifts, personnel and job reports only', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();

    $response = $this->actingAs($manager)
        ->getJson('/operations/reports/asset-weekly?asset_id='.$asset->id.'&week=2026-09-25')
        ->assertOk();

    $report = $response->json('report');

    expect($response->json('assets.*.code'))->toContain('CRN-77')
        ->and($report['week']['start'])->toBe('2026-09-21')
        ->and($report['week']['end'])->toBe('2026-09-27')
        ->and($report['currency'])->toBe('PHP')
        ->and($report['summary']['jobs'])->toBe(1)
        ->and($report['summary']['fuel_logs'])->toBe(1)
        ->and($report['summary']['fuel_litres'])->toEqual(75.5)
        ->and($report['summary']['fuel_cost'])->toEqual(4711.2)
        ->and($report['summary']['on_duty_minutes'])->toBe(360)
        ->and($report['summary']['reported_work_minutes'])->toBe(270)
        ->and($report['personnel'])->toHaveCount(1)
        ->and($report['personnel'][0]['name'])->toBe('Oscar Operator')
        ->and($report['personnel'][0]['minutes_on_asset'])->toBe(360)
        ->and($report['personnel'][0]['week_on_duty_minutes'])->toBe(480)
        ->and($report['personnel'][0]['week_shifts'])->toBe(2)
        ->and($report['days'][1]['operators'])->toBe(['Oscar Operator'])
        ->and($report['days'][1]['jobs'])->toBe(['DSP-WK-1'])
        ->and($report['job_reports'][0]['duration_minutes'])->toBe(270);
});

it('reports missing data as null instead of inventing values', function (): void {
    $manager = assetWeeklyUser(RoleName::OperationsManager, 'Maria Manager');
    $asset = OperationalAsset::query()->create(['code' => 'IDLE-1', 'name' => 'Idle crane', 'kind' => 'crane', 'status' => AssetStatus::Working]);

    $report = $this->actingAs($manager)
        ->getJson('/operations/reports/asset-weekly?asset_id='.$asset->id)
        ->assertOk()
        ->json('report');

    expect($report['summary']['fuel_cost'])->toBeNull()
        ->and($report['summary']['average_burn_rate'])->toBeNull()
        ->and($report['summary']['jobs'])->toBe(0)
        ->and($report['personnel'])->toBe([]);
});

it('downloads a real CSV with peso-labelled numeric money columns', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();

    $response = $this->actingAs($manager)
        ->get('/operations/reports/asset-weekly/'.$asset->id.'/download?format=csv&week=2026-09-21')
        ->assertOk()
        ->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
        ->assertDownload('asset-crn-77-week-2026-09-21.csv');

    $csv = $response->getContent();

    expect($csv)->toStartWith("\xEF\xBB\xBF")
        ->toContain('Total Cost (PHP)')
        ->toContain('4711.2')
        ->toContain('Oscar Operator')
        ->toContain('Personnel')
        ->not->toContain('$')
        ->not->toContain('999');
    expect(AuditEvent::query()->where('action', 'report.asset_weekly.downloaded')->exists())->toBeTrue();
});

it('downloads a real PDF document', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();

    $response = $this->actingAs($manager)
        ->get('/operations/reports/asset-weekly/'.$asset->id.'/download?format=pdf&week=2026-09-21')
        ->assertOk()
        ->assertHeader('Content-Type', 'application/pdf');

    expect(substr($response->getContent(), 0, 5))->toBe('%PDF-')
        ->and(strlen($response->getContent()))->toBeGreaterThan(2000);
});

it('blocks asset reports for users without fleet or reporting access', function (): void {
    ['operator' => $operator, 'asset' => $asset] = seedAssetWeek();

    $this->actingAs($operator)
        ->getJson('/operations/reports/asset-weekly?asset_id='.$asset->id)
        ->assertForbidden();
    // Operators have no web workspace, so the download page sends them to sign-in.
    $this->actingAs($operator)
        ->get('/operations/reports/asset-weekly/'.$asset->id.'/download?format=pdf')
        ->assertRedirect(route('login'));
});

it('downloads job report PDFs only for reports the viewer may see', function (): void {
    ['manager' => $manager, 'job' => $job] = seedAssetWeek();
    $report = JobReport::query()->where('dispatch_job_id', $job->id)->firstOrFail();
    $stranger = User::factory()->create(['name' => 'Stranger']);

    $single = $this->actingAs($manager)->get('/operations/job-reports/'.$report->id.'/pdf')
        ->assertOk()
        ->assertHeader('Content-Type', 'application/pdf');
    expect(substr($single->getContent(), 0, 5))->toBe('%PDF-');

    $packet = $this->actingAs($manager)->get('/operations/job-reports/packet.pdf?ids[]='.$report->id)
        ->assertOk();
    expect(substr($packet->getContent(), 0, 5))->toBe('%PDF-');

    $this->actingAs($stranger)->get('/operations/job-reports/'.$report->id.'/pdf')->assertForbidden();
    $this->actingAs($stranger)->get('/operations/job-reports/packet.pdf?ids[]='.$report->id)->assertNotFound();
});

/** Parses the CSV Summary-style "label,value" rows into a map, ignoring the BOM. */
function assetWeeklyCsvValues(string $csv): array
{
    $text = preg_replace('/^\xEF\xBB\xBF/', '', $csv) ?? $csv;
    $values = [];

    foreach (preg_split('/\r\n|\n/', $text) ?: [] as $line) {
        $cells = str_getcsv($line, ',', '"', '');

        if (count($cells) >= 2) {
            $values[$cells[0]] = $cells[1];
        }
    }

    return $values;
}

it('adds weekly utilization to the report summary', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();

    $summary = $this->actingAs($manager)
        ->getJson('/operations/reports/asset-weekly?asset_id='.$asset->id.'&week=2026-09-21')
        ->assertOk()
        ->json('report.summary');

    expect($summary['scheduled_minutes'])->toBe(480)
        ->and($summary['utilized_minutes'])->toBe(300)
        ->and($summary['utilization_percent'])->toEqual(62.5)
        ->and($summary['utilization_capped'])->toBeFalse();
});

it('writes utilization rows into the CSV summary', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();

    $csv = $this->actingAs($manager)
        ->get('/operations/reports/asset-weekly/'.$asset->id.'/download?format=csv&week=2026-09-21')
        ->assertOk()
        ->getContent();

    $values = assetWeeklyCsvValues($csv);

    expect($values['Scheduled Hours on Asset'])->toBe('8')
        ->and($values['In-Use Hours (Operating + Driving)'])->toBe('5')
        ->and($values['Utilization (%)'])->toBe('62.5');
});

it('shows No scheduled time when the asset had no assigned time', function (): void {
    $manager = assetWeeklyUser(RoleName::OperationsManager, 'Maria Manager');
    $asset = OperationalAsset::query()->create(['code' => 'IDLE-2', 'name' => 'Idle crane', 'kind' => 'crane', 'status' => AssetStatus::Working]);

    $summary = $this->actingAs($manager)
        ->getJson('/operations/reports/asset-weekly?asset_id='.$asset->id.'&week=2026-09-21')
        ->assertOk()
        ->json('report.summary');

    expect($summary['scheduled_minutes'])->toBe(0)
        ->and($summary['utilization_percent'])->toBeNull();

    $values = assetWeeklyCsvValues($this->actingAs($manager)
        ->get('/operations/reports/asset-weekly/'.$asset->id.'/download?format=csv&week=2026-09-21')
        ->assertOk()
        ->getContent());

    expect($values['Utilization (%)'])->toBe('No scheduled time');
});

it('caps utilization at 100 when recorded use exceeds assigned time', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();
    // 500 operating + 100 driving = 600 minutes used against 480 minutes assigned.
    OperatorShift::query()->where('operational_asset_id', $asset->id)->update([
        'operating_minutes' => 500,
        'driving_minutes' => 100,
    ]);

    $summary = $this->actingAs($manager)
        ->getJson('/operations/reports/asset-weekly?asset_id='.$asset->id.'&week=2026-09-21')
        ->assertOk()
        ->json('report.summary');

    expect($summary['utilization_percent'])->toEqual(100.0)
        ->and($summary['utilization_capped'])->toBeTrue();

    $values = assetWeeklyCsvValues($this->actingAs($manager)
        ->get('/operations/reports/asset-weekly/'.$asset->id.'/download?format=csv&week=2026-09-21')
        ->assertOk()
        ->getContent());

    expect($values['Utilization (%)'])->toBe('100 (capped)');
});

it('returns this week utilization for the asset detail pane', function (): void {
    ['manager' => $manager, 'asset' => $asset] = seedAssetWeek();

    $response = $this->actingAs($manager)
        ->getJson('/operations/assets/'.$asset->id.'/utilization')
        ->assertOk();

    expect($response->json('data.week_start'))->toBe('2026-09-21')
        ->and($response->json('data.scheduled_minutes'))->toBe(480)
        ->and($response->json('data.utilized_minutes'))->toBe(300)
        ->and($response->json('data.utilization_percent'))->toEqual(62.5)
        ->and($response->headers->get('Cache-Control'))->toContain('no-store');
});

it('protects the utilization endpoint', function (): void {
    ['manager' => $manager, 'operator' => $operator, 'asset' => $asset] = seedAssetWeek();

    $this->actingAs($operator)
        ->getJson('/operations/assets/'.$asset->id.'/utilization')
        ->assertForbidden();

    $this->actingAs($manager)
        ->getJson('/operations/assets/'.$asset->id.'/utilization?week=21-09-2026')
        ->assertUnprocessable();

    $this->actingAs($manager)
        ->getJson('/operations/assets/999999/utilization')
        ->assertNotFound();
});

it('counts open-ended assignments only up to now', function (): void {
    ['manager' => $manager] = seedAssetWeek();
    $asset = OperationalAsset::query()->create(['code' => 'CRN-OPEN', 'name' => 'Open crane', 'kind' => 'crane', 'status' => AssetStatus::Working]);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-OPEN-1',
        'client' => 'Metro Rail',
        'title' => 'Open-ended lift',
        'site' => 'Pier 5',
        'status' => DispatchStatus::Dispatched,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => Carbon::parse('2026-09-22 18:00:00', 'UTC'),
        'scheduled_end' => null,
        'created_by' => $manager->id,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $asset->id,
        'assignment_type' => 'primary_crane', 'assigned_by' => $manager->id,
        'active_from' => Carbon::parse('2026-09-22 18:00:00', 'UTC'),
        'active_until' => null,
    ]);

    // Frozen now is 2026-09-23 02:00 UTC, so only 18:00 to 02:00 (480 minutes) counts.
    $response = $this->actingAs($manager)
        ->getJson('/operations/assets/'.$asset->id.'/utilization?week=2026-09-21')
        ->assertOk();

    expect($response->json('data.scheduled_minutes'))->toBe(480)
        ->and($response->json('data.utilization_percent'))->toEqual(0.0);
});

/** An open shift with 60 operating and 30 driving minutes stored, and a duty running since $runningSince. */
function openShiftWithRunningDuty(User $operator, OperationalAsset $asset, string $startedAt, string $runningSince, DutyStatus $duty = DutyStatus::OPERATING): OperatorShift
{
    $shift = OperatorShift::query()->create([
        'user_id' => $operator->id, 'operational_asset_id' => $asset->id, 'status' => ShiftStatus::ACTIVE,
        'started_at' => Carbon::parse($startedAt, 'UTC'), 'operating_minutes' => 60, 'driving_minutes' => 30,
    ]);
    OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id, 'user_id' => $operator->id, 'operational_asset_id' => $asset->id,
        'duty_status' => $duty, 'started_at' => Carbon::parse($runningSince, 'UTC'),
    ]);

    return $shift;
}

it('counts the duty still running, as the duty panel does', function (): void {
    ['manager' => $manager, 'operator' => $operator, 'asset' => $asset] = seedAssetWeek();
    // Now is 02:00 UTC: 120 minutes of operating are still running.
    $shift = openShiftWithRunningDuty($operator, $asset, '2026-09-22 22:00:00', '2026-09-23 00:00:00');
    $panel = app(CalculateHosClocksQuery::class)->activeShiftSummary($shift);

    $url = '/operations/reports/asset-weekly';
    $report = $this->actingAs($manager)->getJson("{$url}?asset_id={$asset->id}&week=2026-09-21")->assertOk()->json('report');
    $row = collect($report['shifts'])->firstWhere('id', $shift->id);

    expect($panel['operating_minutes'])->toBe(180)
        ->and($row['operating_minutes'])->toBe($panel['operating_minutes'])
        ->and($row['driving_minutes'])->toBe($panel['driving_minutes'])
        ->and($report['summary']['operating_minutes'])->toBe(300 + 180)
        ->and($report['summary']['utilized_minutes'])->toBe(300 + 180 + 30)
        ->and($report['personnel'][0]['week_operating_minutes'])->toBe(300 + 180)
        ->and($this->getJson("/operations/assets/{$asset->id}/snapshot")->assertOk()->json('data.utilization.utilized_minutes'))->toBe(510);

    $values = assetWeeklyCsvValues($this->get("{$url}/{$asset->id}/download?format=csv&week=2026-09-21")->assertOk()->getContent());
    expect($values['Recorded Operating Hours'])->toBe('8')
        ->and($values['In-Use Hours (Operating + Driving)'])->toBe('8.5');
});

it('counts a running standby as standby, never as use', function (): void {
    ['manager' => $manager, 'operator' => $operator, 'asset' => $asset] = seedAssetWeek();
    $shift = openShiftWithRunningDuty($operator, $asset, '2026-09-22 22:00:00', '2026-09-23 00:00:00', DutyStatus::STANDBY);

    $report = $this->actingAs($manager)->getJson("/operations/reports/asset-weekly?asset_id={$asset->id}&week=2026-09-21")->assertOk()->json('report');

    expect(collect($report['shifts'])->firstWhere('id', $shift->id)['standby_minutes'])->toBe(120)
        ->and($report['summary']['utilized_minutes'])->toBe(300 + 90);
});

it('counts a running duty only inside the week shown', function (string $week, int $running): void {
    ['manager' => $manager, 'operator' => $operator] = seedAssetWeek();
    $asset = OperationalAsset::query()->create(['code' => 'CRN-SPAN', 'name' => 'Spanning crane', 'kind' => 'crane', 'status' => AssetStatus::Working]);
    // Week starts Monday 2026-09-20 16:00 UTC; this duty started 2 hours earlier.
    openShiftWithRunningDuty($operator, $asset, '2026-09-20 13:00:00', '2026-09-20 14:00:00');
    Carbon::setTestNow(Carbon::parse('2026-09-20 17:00:00', 'UTC'));

    $summary = $this->actingAs($manager)->getJson("/operations/reports/asset-weekly?asset_id={$asset->id}&week={$week}")->assertOk()->json('report.summary');

    expect($summary['operating_minutes'])->toBe(60 + $running)
        ->and($summary['utilized_minutes'])->toBe(90 + $running);
})->with([
    'the week it started' => ['2026-09-14', 120],
    'the week it runs into' => ['2026-09-21', 60],
]);
