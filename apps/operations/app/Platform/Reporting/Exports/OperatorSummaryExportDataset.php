<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Reports\OperatorSummaryReport;
use App\Platform\Reporting\Support\ReportPeriod;
use Generator;

/** The Operators report as a file. Names only: no phone, employee or licence number. */
final class OperatorSummaryExportDataset extends AbstractReportExportDataset
{
    public function __construct(private readonly OperatorSummaryReport $report) {}

    public function type(): ReportExportType
    {
        return ReportExportType::OperatorSummary;
    }

    public function authorize(User $actor): bool
    {
        return OperatorSummaryReport::canView($actor);
    }

    public function dateBasisLabel(): string
    {
        return 'Scheduled start for jobs, shift start for hours; qualifications as of today';
    }

    public function headers(): array
    {
        return [
            'Operator', 'Active', 'Jobs Assigned', 'Jobs Completed', 'Declined', 'Shifts', 'Operating and Driving (Hours)',
            'On Duty (Hours)', 'Days at 9 Hours or More', 'Days at the 10-Hour Limit', 'Expired Qualifications', 'Expiring Within 30 Days', 'Qualification on Record',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return count($this->report->rows(ReportPeriod::fromFilters($filters)));
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->report->rows(ReportPeriod::fromFilters($filters)) as $row) {
            yield [
                $row['name'], $row['is_active'] ? 'YES' : 'NO', $row['jobs_assigned'], $row['jobs_completed'], $row['declines'], $row['shifts'],
                self::hours($row['operating_minutes']), self::hours($row['on_duty_minutes']), $row['days_at_warning'], $row['days_at_cap'],
                self::qualifications($row['qualifications'], true), self::qualifications($row['qualifications'], false),
                self::credential($row),
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        $period = ReportPeriod::fromFilters($filters);
        $totals = $this->report->totals($this->report->rows($period), $period);

        return [
            ['Operators', $totals['operators']],
            ['Jobs with an operator assigned', $totals['jobs_assigned']],
            ['Jobs completed', $totals['jobs_completed']],
            ['Declined', $totals['declines']],
            ['Shifts', $totals['shifts']],
            ['Operating and driving (hours)', self::hours($totals['operating_minutes'])],
            ['On duty (hours)', self::hours($totals['on_duty_minutes'])],
            ['Days at 9 hours or more', $totals['days_at_warning']],
            ['Days at the 10-hour limit', $totals['days_at_cap']],
            ['Operators with an expired qualification', $totals['operators_with_expired']],
            ['Operators with a qualification expiring within 30 days', $totals['operators_with_expiring']],
            ['Operators with no certificate or licence recorded', $totals['operators_without_credential']],
        ];
    }

    /** @param array{has_credential: bool, licence: array{expires_at: string|null}|null, credential_issue: string|null} $row */
    private static function credential(array $row): string
    {
        ['has_credential' => $isHeld, 'licence' => $licence, 'credential_issue' => $issue] = $row;
        if ($issue !== null) {
            return $issue;
        }
        if ($licence !== null) {
            return $licence['expires_at'] === null
                ? 'Driver licence only, no expiry recorded'
                : "Driver licence only, valid until {$licence['expires_at']}";
        }

        return $isHeld ? 'Recorded' : 'None recorded';
    }

    /** @param list<array{name: string, expires_at: string, is_expired: bool}> $qualifications */
    private static function qualifications(array $qualifications, bool $expired): string
    {
        return implode('; ', array_map(
            static fn (array $item): string => "{$item['name']} ({$item['expires_at']})",
            array_filter($qualifications, static fn (array $item): bool => $item['is_expired'] === $expired),
        ));
    }
}
