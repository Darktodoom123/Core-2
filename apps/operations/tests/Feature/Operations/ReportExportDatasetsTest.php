<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelProfile;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Platform\Reporting\Jobs\GenerateReportExportJob;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Models\Inspection;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

const EXPORT_WEEK = ['date_from' => '2026-10-19', 'date_to' => '2026-10-25'];

const SCREEN_WEEK = 'from=2026-10-19&to=2026-10-25';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-24 12:00'));
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
    $this->ana = ReportFixtures::user(RoleName::CraneOperator, 'Ana Cruz');
});

afterEach(fn () => Carbon::setTestNow());

/** One record just outside and one just inside each end of the week. */
const EDGE_TIMES = ['2026-10-18 23:30', '2026-10-19 00:30', '2026-10-25 23:30', '2026-10-26 00:30'];

function exportFile(User $user, ReportExportType $type, string $format, array $filters): string
{
    $export = ReportExport::query()->create([
        'user_id' => $user->id, 'export_type' => $type, 'format' => $format, 'status' => ReportExportStatus::Queued,
        'filters' => $filters, 'expires_at' => now()->addDay(),
    ]);
    GenerateReportExportJob::dispatchSync($export->id);

    return Storage::disk('private')->get($export->refresh()->file_path);
}

it('exports the fuel of the screen: units, totals and units over the expected rate', function (): void {
    $crane = ReportFixtures::asset('CRN-1');
    $crane->update(['baseline_burn_rate' => 10, 'burn_rate_unit' => 'L/hr']);
    $rate = ['effective_burn_rate' => 13, 'burn_rate_unit' => 'L/hr', 'is_anomaly' => true];
    foreach (EDGE_TIMES as $time) {
        ReportFixtures::fuel($this->manager, $crane, $time, 100, $rate);
    }
    ReportFixtures::fuel($this->manager, ReportFixtures::asset('TRK-1', 'truck'), '2026-10-20 08:00', 50);
    ReportFixtures::fuel($this->manager, null, '2026-10-20 08:00', 25, ['total_cost' => null]);

    $screen = $this->actingAs($this->manager)->getJson('/operations/reports/weekly-fuel-summary?'.SCREEN_WEEK)->assertOk()->json('data');
    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::WeeklyFuelConsumption, EXPORT_WEEK);
    $totals = ReportFixtures::exportTotals($this->manager, ReportExportType::WeeklyFuelConsumption, EXPORT_WEEK);

    expect($screen['summary']['logs_count'])->toBe(4)
        ->and(array_column($rows, 'Litres'))->toEqual(array_column($screen['by_asset'], 'total_litres'))
        ->and(array_column($rows, 'Burn Rate Check', 'Asset Code'))->toBe([
            'CRN-1' => 'Over expected', 'TRK-1' => 'Not checked: no expected rate', 'N/A' => 'No unit recorded',
        ])
        ->and($rows[0]['Highest Over Expected (%)'])->toEqual($screen['over_expected'][0]['highest_over_percent'])
        // The unit with no priced fill reads "Not recorded", never a zero spend.
        ->and($rows[2]['Total Cost (PHP)'])->toBe('Not recorded')
        ->and(array_sum(array_column(array_slice($rows, 0, 2), 'Total Cost (PHP)')))->toEqual($screen['summary']['total_spend'])
        ->and($totals)->toEqual([
            'Litres requested' => $screen['summary']['total_litres_requested'],
            'Litres used' => 275,
            'Difference (litres)' => $screen['summary']['net_variance_litres'],
            'Total cost (PHP)' => $screen['summary']['total_spend'],
            'Average price per litre (PHP)' => $screen['summary']['average_price_per_litre'],
            'Litres without a price' => 25,
            'Fills' => 4,
            'Flagged fills' => 2,
            'Units over the expected burn rate' => count($screen['over_expected']),
            'Units not checked' => count($screen['not_evaluated']),
        ])
        ->and(app(ReportExportCatalog::class)->dataset(ReportExportType::WeeklyFuelConsumption)->count($this->manager, EXPORT_WEEK))->toBe(count($rows));
});

it('exports the inspections of the screen', function (): void {
    $truck = ReportFixtures::asset('TRK-1', 'truck');
    $crane = ReportFixtures::asset('CRN-1');
    foreach (EDGE_TIMES as $index => $time) {
        DvirInspection::query()->create([
            'user_id' => $this->ana->id, 'operational_asset_id' => ($index === 1 ? $truck : $crane)->id, 'inspection_type' => 'pre_trip', 'inspector_name' => 'Ana Cruz',
            'has_defects' => $index === 1, 'critical_defects_count' => $index === 1 ? 2 : 0, 'signature_captured' => true, 'completed_at' => ReportFixtures::at($time),
        ]);
        Inspection::query()->create([
            'operational_asset_id' => $crane->id, 'technician_id' => $this->manager->id, 'type' => 'post_repair', 'result' => $index === 1 ? 'failed' : 'passed',
            'checklist' => [], 'completed_at' => ReportFixtures::at($time),
        ]);
    }
    $this->actingAs($this->manager);

    foreach (['all' => 4, 'fleet' => 1, 'equipment' => 3] as $scope => $expected) {
        $checks = $this->getJson('/operations/dvir-history?'.SCREEN_WEEK."&scope={$scope}")->assertOk()->json('meta.total');
        $workshop = $this->getJson('/operations/inspection-history?'.SCREEN_WEEK."&scope={$scope}")->assertOk()->json('meta.total');
        $filters = [...EXPORT_WEEK, 'scope' => $scope];
        $totals = ReportFixtures::exportTotals($this->manager, ReportExportType::Inspections, $filters);

        expect(ReportFixtures::exportRows($this->manager, ReportExportType::Inspections, $filters))->toHaveCount($expected)
            ->and($checks + $workshop)->toBe($expected)
            ->and([$totals['Operator checks'], $totals['Workshop inspections']])->toBe([$checks, $workshop]);
    }

    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::Inspections, EXPORT_WEEK);
    expect(array_values($rows[0]))->toBe([
        'DVIR-000002', 'Operator check', 'Pre-Trip', 'TRK-1', 'Unit TRK-1', 'Critical defect', 2, 'Ana Cruz', null, '2026-10-19T00:30:00+08:00',
    ])->and(array_values($rows[2]))->toBe([
        'INSP-2', 'Workshop inspection', 'Post repair', 'CRN-1', 'Unit CRN-1', 'Failed', null, 'Maria Manager', null, '2026-10-19T00:30:00+08:00',
    ]);
});

it('exports the duty hours of the Hours screen', function (): void {
    $ben = ReportFixtures::user(RoleName::CraneOperator, 'Ben Dela Rosa');
    ReportFixtures::shift($this->ana, null, [[DutyStatus::OPERATING, '2026-10-18 23:30', '2026-10-19 08:00']]);
    ReportFixtures::shift($this->ana, null, [[DutyStatus::OPERATING, '2026-10-19 00:30', '2026-10-19 10:00']]);
    ReportFixtures::shift($this->ana, null, [[DutyStatus::OPERATING, '2026-10-24 01:00', null]]);
    ReportFixtures::shift($ben, null, [[DutyStatus::DRIVING, '2026-10-20 08:00', '2026-10-20 10:00'], [DutyStatus::STANDBY, '2026-10-20 10:00', '2026-10-20 11:00']]);
    $this->actingAs($this->manager);

    foreach ([[], ['operator_id' => $this->ana->id], ['flag' => 'near_limit'], ['flag' => 'cap_reached']] as $narrow) {
        $screen = $this->getJson('/operations/hos-shifts?'.SCREEN_WEEK.'&'.http_build_query($narrow))->assertOk();
        $rows = ReportFixtures::exportRows($this->manager, ReportExportType::DutyHours, [...EXPORT_WEEK, ...$narrow]);
        $totals = ReportFixtures::exportTotals($this->manager, ReportExportType::DutyHours, [...EXPORT_WEEK, ...$narrow]);

        expect(array_column($rows, 'Shift ID'))->toEqualCanonicalizing(array_column($screen->json('data'), 'id'))
            ->and($totals['Shifts'])->toBe($screen->json('meta.total'))
            ->and(array_sum(array_column($rows, 'Operating and Driving (Minutes)')))->toBe(array_sum(array_column($screen->json('data'), 'counted_minutes')));
    }

    expect(ReportFixtures::exportTotals($this->manager, ReportExportType::DutyHours, EXPORT_WEEK))->toBe([
        'Shifts' => 3, 'Shifts at 9 hours or more' => 2, 'Shifts at the 10-hour limit' => 1, 'Ended shifts not signed' => 2,
    ]);
});

it('exports SOS incidents without a location, phone number or typed text', function (): void {
    PersonnelProfile::query()->updateOrCreate(['user_id' => $this->ana->id], [
        'employee_number' => 'EMP-4411', 'emergency_contact_name' => 'Lola Cruz', 'emergency_contact_phone' => '+639171234567',
    ]);
    foreach (EDGE_TIMES as $time) {
        SosIncident::factory()->create([
            'reporter_id' => $this->ana->id, 'status' => SosIncidentStatus::Resolved, 'category' => SosIncidentCategory::Unclassified,
            'received_at' => ReportFixtures::at($time), 'acknowledged_at' => ReportFixtures::at($time)->addSeconds(90), 'acknowledged_by' => $this->manager->id,
            'escalated_at' => ReportFixtures::at($time)->addSeconds(180), 'resolved_at' => ReportFixtures::at($time)->addHour(), 'resolved_by' => $this->manager->id,
            'resolution_code' => 'worker_safe', 'resolution_notes' => 'Called +639998887777', 'worker_note' => 'Behind gate 3',
            'latitude' => 14.5712345, 'longitude' => 121.0298765, 'location_captured_at' => ReportFixtures::at($time),
        ]);
    }

    $rows = ReportFixtures::exportRows($this->manager, ReportExportType::SosIncidents, EXPORT_WEEK);
    expect($rows)->toHaveCount(2)
        ->and($rows[0])->toMatchArray([
            'Reported By' => 'Ana Cruz', 'Status' => 'Resolved', 'Received At' => '2026-10-19T00:30:00+08:00', 'Acknowledged By' => 'Maria Manager',
            'Minutes to Acknowledge' => 1.5, 'Resolution' => 'Worker safe',
        ])
        ->and(ReportFixtures::exportTotals($this->manager, ReportExportType::SosIncidents, EXPORT_WEEK))
        ->toBe(['Incidents' => 2, 'Escalated' => 2, 'Resolved' => 2, 'Cancelled' => 0, 'Not closed yet' => 0]);

    expect(exportFile($this->manager, ReportExportType::SosIncidents, 'csv', EXPORT_WEEK))
        ->toContain('Worker safe')
        ->not->toContain('14.57')->not->toContain('121.02')->not->toContain('+639')->not->toContain('gate 3')->not->toContain('EMP-4411');
});

it('never names a phone, licence, employee number or position in any export', function (): void {
    foreach (ReportExportType::cases() as $type) {
        $dataset = app(ReportExportCatalog::class)->dataset($type);
        foreach ($dataset->headers() as $header) {
            expect(mb_strtolower($header))->not->toMatch('/phone|licen[cs]e|employee|latitude|longitude|coordinate|credential/');
        }
        expect($dataset->dateBasisLabel())->not->toBe('')
            ->and(ReportExportType::requestableValues())->toContain($type->value);
    }
});

it('refuses each new export without the permission of its screen', function (ReportExportType $type, PermissionName ...$needed): void {
    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::ReportsExport->value);
    $post = fn () => $this->actingAs($viewer->fresh())->post('/operations/reports/exports', ['export_type' => $type->value, 'format' => 'csv']);
    $estimate = fn () => $this->actingAs($viewer->fresh())->getJson("/operations/reports/exports/estimate?export_type={$type->value}");

    $post()->assertForbidden();
    $estimate()->assertForbidden();
    expect(ReportExport::query()->count())->toBe(0);

    $viewer->givePermissionTo(...array_map(static fn (PermissionName $permission): string => $permission->value, $needed));
    $estimate()->assertOk();
    $post()->assertRedirect()->assertSessionHasNoErrors();
    expect(ReportExport::query()->count())->toBe(1);
})->with([
    [ReportExportType::DispatchOutcomes, PermissionName::DispatchViewAll],
    [ReportExportType::OperatorSummary, PermissionName::DispatchViewAll, PermissionName::AssignmentsViewAll],
    [ReportExportType::Utilization, PermissionName::FleetViewAll],
    [ReportExportType::Inspections, PermissionName::EquipmentViewAll],
    [ReportExportType::SosIncidents, PermissionName::SosView],
    [ReportExportType::DutyHours, PermissionName::DispatchViewAll],
]);

it('prints the totals after the rows of a CSV and counts only the rows', function (): void {
    ReportFixtures::job($this->manager, 'JOB-1', '2026-10-20 08:00', '2026-10-20 16:00', DispatchStatus::Completed, '2026-10-20 15:00');

    $csv = exportFile($this->manager, ReportExportType::DispatchOutcomes, 'csv', EXPORT_WEEK);
    [$table, $totals] = explode("\n\n", trim($csv));

    expect(explode("\n", $table))->toHaveCount(2)
        ->and($totals)->toStartWith("Scheduled,1\nCompleted,1\n\"Completed on time\",1")
        ->and(ReportExport::query()->sole()->row_count)->toBe(1);
});

it('prints the period, the date used and the totals above the table of a PDF', function (?array $filters, string $period): void {
    ReportFixtures::job($this->manager, 'JOB-1', '2026-10-20 08:00', '2026-10-20 16:00');
    $export = ReportExport::query()->create([
        'user_id' => $this->manager->id, 'export_type' => ReportExportType::DispatchOutcomes, 'format' => 'pdf',
        'status' => ReportExportStatus::Queued, 'filters' => $filters, 'expires_at' => now()->addDay(),
    ]);
    $job = new class($export->id) extends GenerateReportExportJob
    {
        public string $html = '';

        protected function generatePdfContent(ReportExport $export, array $headers, array $rows, string $tempDir): string
        {
            return $this->html = $this->buildPdfHtml($export, $headers, $rows);
        }
    };
    app()->call([$job, 'handle']);

    expect($job->html)->toContain("Period: {$period} (Manila) · Dates used: Scheduled start")
        ->toContain('<tr><td>Still open</td><td>1</td></tr>')
        ->and(strpos($job->html, 'Still open</td><td>1'))->toBeLessThan(strpos($job->html, '<th>Reference</th>'));
})->with([
    'chosen days' => [EXPORT_WEEK, 'Oct 19 – Oct 25, 2026'],
    'no days' => [null, 'Oct 19 – Oct 25, 2026'],
]);
