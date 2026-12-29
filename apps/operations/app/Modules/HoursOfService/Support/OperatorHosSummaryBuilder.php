<?php

declare(strict_types=1);

namespace App\Modules\HoursOfService\Support;

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Shared active-shift Hours of Service summary builder for operator discovery (M15)
 * and dispatch assignment candidates (M04).
 */
final class OperatorHosSummaryBuilder
{
    /**
     * @param  Collection<int, User>  $users
     * @return array<int, array{
     *     day: string,
     *     shift_active: true,
     *     hours_elapsed: float,
     *     limit_cap_hours: int,
     *     limit_warning_hours: int,
     *     dole_warning: bool,
     *     dole_limit_reached: bool,
     *     fatigue_status: 'normal'|'warning'|'critical'|'violation',
     *     current_duty_status: string,
     *     is_stale: bool
     * }>
     */
    public static function forUsers(Collection $users, ?CarbonInterface $at = null): array
    {
        $userIds = $users->pluck('id')->filter()->map(static fn (mixed $id): int => (int) $id)->values()->all();
        if ($userIds === []) {
            return [];
        }

        $now = $at !== null ? Carbon::instance($at) : Carbon::now();

        $activeShiftsByUser = OperatorShift::query()
            ->active()
            ->whereIn('user_id', $userIds)
            ->with(['activeDutyLog'])
            ->latest('started_at')
            ->get()
            ->groupBy('user_id')
            ->map(static fn (Collection $shifts): ?OperatorShift => $shifts->first());

        $summaries = [];
        foreach ($activeShiftsByUser as $userId => $activeShift) {
            if (! $activeShift instanceof OperatorShift) {
                continue;
            }

            $activeDutyLog = $activeShift->activeDutyLog;
            $minutesUsed = DoleOperatingLimit::minutesUsed($activeShift, $activeDutyLog, $now);
            $hoursUsed = round($minutesUsed / 60, 1);
            $currentDuty = $activeDutyLog !== null ? $activeDutyLog->duty_status : DutyStatus::OFF_DUTY;
            $fatigueStatus = match (true) {
                $minutesUsed > DoleOperatingLimit::CAP_MINUTES => 'violation',
                $minutesUsed >= DoleOperatingLimit::CAP_MINUTES => 'critical',
                $minutesUsed >= DoleOperatingLimit::WARNING_MINUTES => 'warning',
                default => 'normal',
            };

            $summaries[(int) $userId] = [
                // The Manila day these hours count for: never evidence about another day.
                'day' => $now->copy()->timezone('Asia/Manila')->toDateString(),
                'shift_active' => true,
                'hours_elapsed' => $hoursUsed,
                'limit_cap_hours' => (int) (DoleOperatingLimit::CAP_MINUTES / 60),
                'limit_warning_hours' => (int) (DoleOperatingLimit::WARNING_MINUTES / 60),
                'dole_warning' => $minutesUsed >= DoleOperatingLimit::WARNING_MINUTES,
                'dole_limit_reached' => $minutesUsed >= DoleOperatingLimit::CAP_MINUTES,
                'fatigue_status' => $fatigueStatus,
                'current_duty_status' => $currentDuty->label(),
                'is_stale' => DoleOperatingLimit::isStaleShift($activeShift, $activeDutyLog, $now),
            ];
        }

        return $summaries;
    }
}
