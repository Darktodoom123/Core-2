<?php

namespace App\Modules\HoursOfService\Jobs;

use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Actions\NotifyOffice;
use App\Platform\Notifications\OfficeAlertNotification;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Periodically locks out open operator shifts that have crossed the 10-hour
 * DOLE-OSHC operating cap even when no new duty-status event arrives from mobile.
 */
final class SweepHosOperatingCapJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    private const int BATCH_LIMIT = 200;

    public function handle(RecordAuditEvent $audit, NotifyOffice $notifyOffice): void
    {
        $now = CarbonImmutable::now();

        $candidates = OperatorShift::query()
            ->with('activeDutyLog')
            ->whereIn('status', [ShiftStatus::ACTIVE->value, ShiftStatus::ON_BREAK->value])
            ->orderBy('id')
            ->limit(self::BATCH_LIMIT)
            ->get(['id', 'user_id', 'status', 'started_at', 'operating_minutes', 'driving_minutes']);

        foreach ($candidates as $candidate) {
            if (! DoleOperatingLimit::isReached($candidate, $candidate->activeDutyLog, $now)) {
                continue;
            }

            try {
                $this->lockOutShift((int) $candidate->id, (int) $candidate->user_id, $now, $audit, $notifyOffice);
            } catch (Throwable $exception) {
                Log::error('Failed to lock out operator shift during HoS operating cap sweep.', [
                    'operator_shift_id' => (int) $candidate->id,
                    'exception' => $exception::class,
                ]);
            }
        }
    }

    private function lockOutShift(
        int $shiftId,
        int $userId,
        CarbonImmutable $now,
        RecordAuditEvent $audit,
        NotifyOffice $notifyOffice,
    ): void {
        DB::transaction(function () use ($shiftId, $userId, $now, $audit, $notifyOffice): void {
            // Lock in canonical order: User -> OperatorShift -> active OperatorDutyLog
            /** @var User|null $user */
            $user = User::query()->whereKey($userId)->lockForUpdate()->first();

            /** @var OperatorShift|null $shift */
            $shift = OperatorShift::query()->whereKey($shiftId)->lockForUpdate()->first();

            if ($user === null || $shift === null) {
                return;
            }

            if (! in_array($shift->status, [ShiftStatus::ACTIVE, ShiftStatus::ON_BREAK], true)) {
                return;
            }

            /** @var OperatorDutyLog|null $activeLog */
            $activeLog = OperatorDutyLog::query()
                ->where('operator_shift_id', $shift->id)
                ->whereNull('ended_at')
                ->latest('started_at')
                ->lockForUpdate()
                ->first();

            if (! DoleOperatingLimit::isReached($shift, $activeLog, $now)) {
                return;
            }

            $beforeStatus = $shift->status->value;
            $countedMinutes = DoleOperatingLimit::minutesUsed($shift, $activeLog, $now);

            // Keep the active duty log open; only the shift status transitions to LOCKED_OUT.
            $shift->update([
                'status' => ShiftStatus::LOCKED_OUT,
            ]);

            $audit->handle(
                actor: $user,
                subject: $shift,
                action: 'hos.shift_locked_out',
                before: ['status' => $beforeStatus],
                after: [
                    'status' => ShiftStatus::LOCKED_OUT->value,
                    'counted_minutes' => $countedMinutes,
                    'cap_minutes' => DoleOperatingLimit::CAP_MINUTES,
                    'source' => 'hos:cap-sweep',
                ],
                reason: 'DOLE-OSHC 10-hour operating limit reached during automated sweep.',
            );

            $notifyOffice->afterCommit(
                [PermissionName::DispatchViewAll],
                new OfficeAlertNotification(
                    event: 'safety.hos_cap_reached',
                    message: "{$user->name} reached the 10-hour DOLE-OSHC operating limit. Operating and driving are blocked for this shift.",
                    context: ['operator_id' => (int) $user->id, 'operator_shift_id' => (int) $shift->id],
                ),
                "safety.hos_cap_reached:{$shift->id}",
                exceptUserId: (int) $user->id,
            );
        });
    }
}
