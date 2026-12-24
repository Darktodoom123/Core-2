<?php

namespace App\Modules\HoursOfService\Actions;

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ForceCloseOperatorShiftAction
{
    public function __construct(
        private readonly ?RecordAuditEvent $audit = null,
        private readonly ?UnitLinkReleaser $unitLinks = null,
    ) {}

    public function execute(
        User $actor,
        OperatorShift $shift,
        string $reason,
        ?CarbonInterface $endedAt = null,
    ): OperatorShift {
        $authorized = $actor->can(PermissionName::AssignmentsOverride->value)
            || $actor->can(PermissionName::SystemConfigure->value);

        if (! $authorized) {
            throw new AuthorizationException('You are not authorized to force-close operator shifts.');
        }

        $trimmedReason = trim($reason);

        return DB::transaction(function () use ($actor, $shift, $trimmedReason, $endedAt): OperatorShift {
            // Lock in canonical order: User -> OperatorShift -> active OperatorDutyLog
            User::query()->whereKey($shift->user_id)->lockForUpdate()->first();

            /** @var OperatorShift $lockedShift */
            $lockedShift = OperatorShift::query()->whereKey($shift->id)->lockForUpdate()->firstOrFail();

            if (! $lockedShift->status->isOpen()) {
                throw ValidationException::withMessages([
                    'shift' => 'This operator shift is already closed.',
                ]);
            }

            /** @var OperatorDutyLog|null $activeLog */
            $activeLog = OperatorDutyLog::query()
                ->where('operator_shift_id', $lockedShift->id)
                ->whereNull('ended_at')
                ->latest('started_at')
                ->lockForUpdate()
                ->first();

            $now = CarbonImmutable::now();
            $closeAt = $endedAt !== null ? CarbonImmutable::instance($endedAt) : $now;

            if ($closeAt->lt($lockedShift->started_at)) {
                throw ValidationException::withMessages([
                    'ended_at' => 'Shift end time cannot be earlier than when the shift started.',
                ]);
            }

            if ($activeLog !== null && $closeAt->lt($activeLog->started_at)) {
                throw ValidationException::withMessages([
                    'ended_at' => 'Shift end time cannot be earlier than the current active duty record.',
                ]);
            }

            if ($closeAt->gt($now->addMinute())) {
                throw ValidationException::withMessages([
                    'ended_at' => 'Shift end time cannot be in the future.',
                ]);
            }

            $before = [
                'status' => $lockedShift->status->value,
                'ended_at' => $lockedShift->ended_at?->toIso8601String(),
                'is_certified' => (bool) $lockedShift->is_certified,
                'operating_minutes' => (int) $lockedShift->operating_minutes,
                'driving_minutes' => (int) $lockedShift->driving_minutes,
                'standby_minutes' => (int) $lockedShift->standby_minutes,
                'break_minutes' => (int) $lockedShift->break_minutes,
            ];

            if ($activeLog !== null) {
                $duration = (int) max(0, $activeLog->started_at->diffInMinutes($closeAt));
                $activeLog->update([
                    'ended_at' => $closeAt,
                    'duration_minutes' => $duration,
                ]);

                $this->accumulateShiftMinutes($lockedShift, $activeLog->duty_status, $duration);
            }

            OperatorDutyLog::query()->create([
                'operator_shift_id' => $lockedShift->id,
                'user_id' => $lockedShift->user_id,
                'operational_asset_id' => $lockedShift->operational_asset_id,
                'dispatch_job_id' => $lockedShift->dispatch_job_id,
                'previous_duty_status' => $activeLog?->duty_status,
                'duty_status' => DutyStatus::OFF_DUTY,
                'is_demurrage_billable' => false,
                'started_at' => $closeAt,
                'ended_at' => $closeAt,
                'duration_minutes' => 0,
                'occurred_at' => $closeAt,
                'accepted_at' => $now,
                'remarks' => "Force-closed by {$actor->name}: {$trimmedReason}",
            ]);

            // Never forge operator certification when the office closes a shift.
            $lockedShift->update([
                'status' => ShiftStatus::COMPLETED,
                'ended_at' => $closeAt,
                'is_certified' => false,
                'certified_at' => null,
                'certification_statement' => null,
            ]);

            ($this->unitLinks ?? app(UnitLinkReleaser::class))
                ->forUser((int) $lockedShift->user_id, UnitLinkReleaseReason::OfficeOverride);

            $lockedShift->refresh();

            ($this->audit ?? app(RecordAuditEvent::class))->handle(
                actor: $actor,
                subject: $lockedShift,
                action: 'hos.shift_force_closed',
                before: $before,
                after: [
                    'status' => $lockedShift->status->value,
                    'ended_at' => $lockedShift->ended_at?->toIso8601String(),
                    'is_certified' => (bool) $lockedShift->is_certified,
                    'operating_minutes' => (int) $lockedShift->operating_minutes,
                    'driving_minutes' => (int) $lockedShift->driving_minutes,
                    'standby_minutes' => (int) $lockedShift->standby_minutes,
                    'break_minutes' => (int) $lockedShift->break_minutes,
                    'force_closed_by' => (int) $actor->id,
                ],
                reason: $trimmedReason,
            );

            return $lockedShift->load([
                'user:id,name',
                'operationalAsset:id,code,name',
                'dispatchJob:id,reference',
                'activeDutyLog',
            ]);
        });
    }

    private function accumulateShiftMinutes(OperatorShift $shift, DutyStatus $dutyStatus, int $minutes): void
    {
        match ($dutyStatus) {
            DutyStatus::OPERATING => $shift->increment('operating_minutes', $minutes),
            DutyStatus::DRIVING => $shift->increment('driving_minutes', $minutes),
            DutyStatus::STANDBY => $shift->increment('standby_minutes', $minutes),
            DutyStatus::ON_BREAK => $shift->increment('break_minutes', $minutes),
            DutyStatus::OFF_DUTY => null,
        };
    }
}
