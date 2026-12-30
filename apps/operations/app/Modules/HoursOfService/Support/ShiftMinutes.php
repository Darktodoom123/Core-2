<?php

declare(strict_types=1);

namespace App\Modules\HoursOfService\Support;

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use Carbon\CarbonInterface;

/**
 * Minutes of a shift by duty, with the duty still running included. A shift stores
 * a duty only once it ends, so its stored totals alone miss the running part.
 */
final class ShiftMinutes
{
    /**
     * @param  OperatorDutyLog|null  $activeLog  the duty still running, or null when there is none
     * @param  CarbonInterface|null  $from  leaves out running time before this moment
     * @return array{operating: int, driving: int, standby: int, break: int}
     */
    public static function upTo(OperatorShift $shift, ?OperatorDutyLog $activeLog, CarbonInterface $at, ?CarbonInterface $from = null): array
    {
        $running = static function (DutyStatus $status) use ($activeLog, $at, $from): int {
            if ($activeLog === null || $activeLog->duty_status !== $status) {
                return 0;
            }

            $start = $from !== null && $from->greaterThan($activeLog->started_at) ? $from : $activeLog->started_at;

            return (int) max(0, $start->diffInMinutes($at));
        };

        return [
            'operating' => (int) $shift->operating_minutes + $running(DutyStatus::OPERATING),
            'driving' => (int) $shift->driving_minutes + $running(DutyStatus::DRIVING),
            'standby' => (int) $shift->standby_minutes + $running(DutyStatus::STANDBY),
            'break' => (int) $shift->break_minutes + $running(DutyStatus::ON_BREAK),
        ];
    }
}
