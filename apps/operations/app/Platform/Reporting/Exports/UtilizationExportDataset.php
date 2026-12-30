<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Reports\UtilizationReport;
use App\Platform\Reporting\Support\ReportPeriod;
use Generator;

/** The Utilization report as a file, with the real percentage, not the one capped at 100. */
final class UtilizationExportDataset extends AbstractReportExportDataset
{
    public function __construct(private readonly UtilizationReport $report) {}

    public function type(): ReportExportType
    {
        return ReportExportType::Utilization;
    }

    public function authorize(User $actor): bool
    {
        return UtilizationReport::canView($actor);
    }

    public function dateBasisLabel(): string
    {
        return 'Time used and scheduled inside the period';
    }

    public function headers(): array
    {
        return ['Asset Code', 'Asset Name', 'Kind', 'Used (Hours)', 'Scheduled (Hours)', 'Utilization (%)', 'Used More Than Scheduled', 'Not Used'];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->report->countUnits($actor, self::text($filters, 'scope', 'all'));
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->reportRows($actor, $filters) as $row) {
            yield [
                $row['asset_code'], $row['asset_name'], $row['kind'], self::hours($row['used_minutes']), self::hours($row['scheduled_minutes']),
                $row['actual_percent'] ?? 'No scheduled time', $row['is_capped'] ? 'YES' : 'NO',
                match ($row['idle_reason']) {
                    'not_used' => 'Scheduled but not used',
                    'not_scheduled' => 'Not scheduled',
                    default => null,
                },
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        $totals = $this->report->totals($this->reportRows($actor, $filters));
        $unnamed = $this->report->unnamedNote(ReportPeriod::fromFilters($filters));

        return [
            ['Units', $totals['units']],
            ['Used (hours)', self::hours($totals['used_minutes'])],
            ['Scheduled (hours)', self::hours($totals['scheduled_minutes'])],
            ['Utilization (%)', $totals['actual_percent'] ?? 'No scheduled time'],
            ['Units not used', $totals['idle_units']],
            ['Units used more than scheduled', $totals['over_scheduled_units']],
            ['Units used without a schedule', $totals['unscheduled_units']],
            ...($unnamed === null ? [] : [['Shifts with no unit', $unnamed]]),
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return list<array{asset_id: int, asset_code: string, asset_name: string, kind: string|null, used_minutes: int, scheduled_minutes: int, utilization_percent: float|null, is_capped: bool, actual_percent: float|null, is_idle: bool, idle_reason: string|null}>
     */
    private function reportRows(User $actor, array $filters): array
    {
        return $this->report->rows($actor, ReportPeriod::fromFilters($filters), self::text($filters, 'scope', 'all'));
    }
}
