<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Queries\ShiftHistoryQuery;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Carbon\CarbonImmutable;
use Generator;
use Illuminate\Database\Eloquent\Builder;

/** The Hours report as a plain log for the office. It is not the signed DOLE log of FR-HOS-005. */
final class DutyHoursExportDataset extends AbstractReportExportDataset
{
    public function __construct(private readonly ShiftHistoryQuery $history) {}

    public function type(): ReportExportType
    {
        return ReportExportType::DutyHours;
    }

    public function authorize(User $actor): bool
    {
        return ShiftHistoryQuery::canView($actor);
    }

    public function dateBasisLabel(): string
    {
        return 'Shift start';
    }

    public function headers(): array
    {
        return [
            'Shift ID', 'Operator', 'Asset Code', 'Dispatch Reference', 'Status', 'Started At', 'Ended At', 'Operating (Minutes)', 'Driving (Minutes)',
            'Standby (Minutes)', 'Break (Minutes)', 'Operating and Driving (Minutes)', '9 Hours Reached', '10-Hour Limit Reached', 'Signed by Operator',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        $now = CarbonImmutable::now();
        $shifts = $this->query($filters)->with(ShiftHistoryQuery::RELATIONS)->orderBy('started_at')->orderBy('id');

        foreach ($shifts->lazy(500) as $shift) {
            $row = $this->history->serialize($shift, $now);

            yield [
                $row['id'], $row['operator']['name'], $row['asset']['code'] ?? null, $row['dispatch_job']['reference'] ?? null, $row['status']['label'],
                self::manila($shift->started_at), self::manila($shift->ended_at), $row['operating_minutes'], $row['driving_minutes'],
                $row['standby_minutes'], $row['break_minutes'], $row['counted_minutes'], $row['near_limit'] ? 'YES' : 'NO',
                $row['cap_reached'] ? 'YES' : 'NO', $row['is_certified'] ? 'YES' : 'NO',
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        $now = CarbonImmutable::now();
        $count = function (string $flag) use ($filters, $now): int {
            $query = $this->query($filters);
            $this->history->applyFlag($query, $flag, $now);

            return $query->count();
        };

        return [
            ['Shifts', $count('all')],
            ['Shifts at 9 hours or more', $count('near_limit')],
            ['Shifts at the 10-hour limit', $count('cap_reached')],
            ['Ended shifts not signed', $count('uncertified')],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<OperatorShift>
     */
    private function query(array $filters): Builder
    {
        $query = $this->applyDateFilters(OperatorShift::query(), $filters, 'started_at');
        if (is_numeric($filters['operator_id'] ?? null)) {
            $query->where('user_id', (int) $filters['operator_id']);
        }
        $this->history->applyFlag($query, self::text($filters, 'flag', 'all'), CarbonImmutable::now());

        return $query;
    }
}
