<?php

declare(strict_types=1);

namespace App\Platform\Reporting\AssetWeekly;

use Carbon\CarbonInterface;

/**
 * Weekly asset utilization (FR-AST-006), as pure arithmetic. It reads no database,
 * facade or clock: the caller passes the period, the assignment windows and "now".
 *
 * Formula (week = Monday 00:00 to next Monday 00:00, Asia/Manila; measured up to
 * M = min(week end, now)):
 *   U = in-use minutes = operating_minutes + driving_minutes of the asset's shifts
 *   S = scheduled minutes = length of the union of assignment windows clipped to [week start, M]
 *   utilization_percent = round(min(U, S) / S × 100, 1), or null when S = 0
 *   utilization_capped = U > S (negative inputs are treated as 0)
 *   actual_percent = round(U / S × 100, 1), or null when S = 0: the same U and S without the cap, for display only
 */
final class AssetUtilizationCalculator
{
    public const MAX_PERCENT = 100.0;

    public const PRECISION = 1;

    /**
     * @param  list<array{0: CarbonInterface, 1: CarbonInterface|null}>  $windows
     * @return array{utilized_minutes: int, scheduled_minutes: int, utilization_percent: float|null, utilization_capped: bool, actual_percent: float|null}
     */
    public function calculate(
        int $usedMinutes,
        array $windows,
        CarbonInterface $periodStart,
        CarbonInterface $periodEnd,
        CarbonInterface $now,
    ): array {
        return $this->figures($usedMinutes, $this->scheduledMinutes($windows, $periodStart, $periodEnd, $now));
    }

    /** @return array{utilized_minutes: int, scheduled_minutes: int, utilization_percent: float|null, utilization_capped: bool, actual_percent: float|null} */
    public function figures(int $usedMinutes, int $scheduledMinutes): array
    {
        $utilized = max(0, $usedMinutes);
        $scheduled = max(0, $scheduledMinutes);

        return [
            'utilized_minutes' => $utilized,
            'scheduled_minutes' => $scheduled,
            'utilization_percent' => $this->percent($utilized, $scheduled),
            'utilization_capped' => $scheduled > 0 && $utilized > $scheduled,
            'actual_percent' => $scheduled > 0 ? round($utilized / $scheduled * self::MAX_PERCENT, self::PRECISION) : null,
        ];
    }

    /**
     * Length in whole minutes of the union of the windows, clipped to [periodStart, min(periodEnd, now)].
     *
     * @param  list<array{0: CarbonInterface, 1: CarbonInterface|null}>  $windows
     */
    public function scheduledMinutes(
        array $windows,
        CarbonInterface $periodStart,
        CarbonInterface $periodEnd,
        CarbonInterface $now,
    ): int {
        $from = $periodStart->getTimestamp();
        $until = min($periodEnd->getTimestamp(), $now->getTimestamp());

        if ($until <= $from) {
            return 0;
        }

        $intervals = [];
        foreach ($windows as [$start, $end]) {
            $startTs = max($start->getTimestamp(), $from);
            $endTs = min($end?->getTimestamp() ?? $until, $until);

            if ($endTs > $startTs) {
                $intervals[] = [$startTs, $endTs];
            }
        }

        return (int) round($this->mergedSeconds($intervals) / 60);
    }

    /** Percentage of scheduled time used, capped at 100 and rounded; null when nothing is scheduled. */
    public function percent(int $usedMinutes, int $scheduledMinutes): ?float
    {
        if ($scheduledMinutes <= 0) {
            return null;
        }

        $used = max(0, $usedMinutes);

        return round(min($used, $scheduledMinutes) / $scheduledMinutes * self::MAX_PERCENT, self::PRECISION);
    }

    /**
     * Total seconds covered by the intervals, counting any overlap or touching span once.
     *
     * @param  list<array{0: int, 1: int}>  $intervals  [startTs, endTs] pairs with start < end
     */
    private function mergedSeconds(array $intervals): int
    {
        usort($intervals, fn (array $a, array $b): int => $a[0] <=> $b[0]);

        $total = 0;
        /** @var array{0: int, 1: int}|null $current */
        $current = null;

        foreach ($intervals as [$start, $end]) {
            if ($current === null || $start > $current[1]) {
                if ($current !== null) {
                    $total += $current[1] - $current[0];
                }

                $current = [$start, $end];

                continue;
            }

            $current[1] = max($current[1], $end);
        }

        if ($current !== null) {
            $total += $current[1] - $current[0];
        }

        return $total;
    }
}
