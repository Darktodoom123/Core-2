<?php

namespace App\Modules\HoursOfService\Queries;

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Support\KeysetPage;
use App\Shared\Support\LikePattern;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Office history of operator shifts with DOLE-OSHC 9h/10h flags (FR-HOS-003,
 * FR-HOS-006). Newest first, keyset-paged on `started_at desc, id desc`.
 */
final class ShiftHistoryQuery
{
    public const FLAGS = ['all', 'near_limit', 'cap_reached', 'uncertified', 'open'];

    public const RELATIONS = ['user:id,name', 'operationalAsset:id,code,name', 'dispatchJob:id,reference', 'activeDutyLog'];

    private const MAX_SEARCH_LENGTH = 100;

    /** Same office audience as the current-shift view. */
    public static function canView(User $viewer): bool
    {
        return $viewer->canAny([
            PermissionName::DispatchViewAll->value,
            PermissionName::FleetViewAll->value,
            PermissionName::EquipmentViewAll->value,
            PermissionName::AssignmentsCreate->value,
        ]);
    }

    public static function canForceClose(User $viewer): bool
    {
        return $viewer->canAny([PermissionName::AssignmentsOverride->value, PermissionName::SystemConfigure->value]);
    }

    /** @return array{data: list<array<string, mixed>>, meta: array<string, mixed>} */
    public function handle(Request $request): array
    {
        $flag = $request->query('flag', 'all');
        abort_unless(is_string($flag) && in_array($flag, self::FLAGS, true), 422);

        $search = $request->query('search', '');
        abort_unless(is_string($search) && mb_strlen($search) <= self::MAX_SEARCH_LENGTH, 422);

        $operatorId = $this->number($request, 'operator_id');
        $days = $this->number($request, 'days');

        $query = OperatorShift::query()
            ->with(self::RELATIONS)
            ->when($operatorId !== null, fn (Builder $q) => $q->where('user_id', $operatorId))
            ->when(trim($search) !== '', function (Builder $q) use ($search): void {
                $q->whereHas('user', fn (Builder $user) => $user->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [LikePattern::contains($search)]));
            })
            ->when($days !== null, fn (Builder $q) => $q
                ->where('started_at', '>=', now()->subDays(min(max((int) $days, 1), 365))->startOfDay()));

        $now = CarbonImmutable::now();
        $this->applyFlag($query, $flag, $now);

        $page = KeysetPage::respond(
            $query,
            $request,
            'started_at',
            fn (OperatorShift $shift): array => $this->serialize($shift, $now),
        );

        $page['meta']['operator'] = $this->operator($operatorId);
        $viewer = $request->user();
        $page['meta']['thresholds'] = [
            'warning_minutes' => DoleOperatingLimit::WARNING_MINUTES,
            'cap_minutes' => DoleOperatingLimit::CAP_MINUTES,
        ];
        $page['meta']['can_force_close'] = $viewer instanceof User && self::canForceClose($viewer);

        return $page;
    }

    /** A whole number from the address, or null when it is absent. */
    private function number(Request $request, string $name): ?int
    {
        $value = $request->query($name);
        if ($value === null || $value === '') {
            return null;
        }
        abort_unless(is_string($value) && preg_match('/^-?\d{1,18}$/', $value) === 1, 422);

        return (int) $value;
    }

    /**
     * Whose hours these are, also when the list is empty.
     *
     * @return array{id: int, name: string}|null
     */
    private function operator(?int $id): ?array
    {
        $operator = $id === null ? null : User::query()->role(RoleName::CraneOperator->value)->find($id, ['id', 'name']);

        return $operator === null ? null : ['id' => (int) $operator->id, 'name' => $operator->name];
    }

    /**
     * Match stored totals and, for open shifts, live running operating/driving
     * time using driver-portable SQL so filter results match serialized flags.
     *
     * @param  Builder<OperatorShift>  $query
     */
    public function applyFlag(Builder $query, string $flag, CarbonImmutable $now): void
    {
        $counted = '(operator_shifts.operating_minutes + operator_shifts.driving_minutes)';
        $openValues = array_map(static fn (ShiftStatus $s): string => $s->value, ShiftStatus::openValues());
        $countedStatuses = [DutyStatus::OPERATING->value, DutyStatus::DRIVING->value];
        $driver = DB::getDriverName();
        $elapsedSql = $driver === 'pgsql'
            ? 'GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (?::timestamp - operator_duty_logs.started_at)) / 60))'
            : 'MAX(0, CAST((julianday(?) - julianday(operator_duty_logs.started_at)) * 1440 AS INTEGER))';
        $nowSql = $now->toDateTimeString();

        $applyThreshold = static function (Builder $target, int $threshold, bool $includeLockedOut) use ($counted, $openValues, $countedStatuses, $elapsedSql, $nowSql): void {
            $target->where(function (Builder $q) use ($counted, $threshold, $openValues, $countedStatuses, $elapsedSql, $nowSql, $includeLockedOut): void {
                $q->whereRaw("{$counted} >= ?", [$threshold]);
                if ($includeLockedOut) {
                    $q->orWhere('status', ShiftStatus::LOCKED_OUT->value);
                }
                $q->orWhere(function (Builder $open) use ($counted, $threshold, $openValues, $countedStatuses, $elapsedSql, $nowSql): void {
                    $open->whereIn('status', $openValues)
                        ->whereExists(function ($sub) use ($counted, $threshold, $countedStatuses, $elapsedSql, $nowSql): void {
                            $sub->selectRaw('1')
                                ->from('operator_duty_logs')
                                ->whereColumn('operator_duty_logs.operator_shift_id', 'operator_shifts.id')
                                ->whereNull('operator_duty_logs.ended_at')
                                ->whereIn('operator_duty_logs.duty_status', $countedStatuses)
                                ->whereRaw("({$counted} + {$elapsedSql}) >= ?", [$nowSql, $threshold]);
                        });
                });
            });
        };

        match ($flag) {
            'near_limit' => $applyThreshold($query, DoleOperatingLimit::WARNING_MINUTES, false),
            'cap_reached' => $applyThreshold($query, DoleOperatingLimit::CAP_MINUTES, true),
            'uncertified' => $query->where('status', ShiftStatus::COMPLETED->value)->where('is_certified', false),
            'open' => $query->whereIn('status', $openValues),
            default => null,
        };
    }

    /** @return array<string, mixed> */
    public function serialize(OperatorShift $shift, CarbonImmutable $now): array
    {
        $isOpen = $shift->status->isOpen();
        $activeLog = $isOpen ? $shift->activeDutyLog : null;
        $countedMinutes = DoleOperatingLimit::minutesUsed($shift, $activeLog, $now);
        // The duty still running is not in the shift totals yet; without it the parts would not add up.
        $running = static fn (DutyStatus $status): int => $activeLog !== null && $activeLog->duty_status === $status
            ? (int) max(0, $activeLog->started_at->diffInMinutes($now))
            : 0;

        return [
            'id' => (int) $shift->id,
            'operator' => ['id' => (int) $shift->user_id, 'name' => $shift->user->name],
            'asset' => $shift->operationalAsset !== null ? [
                'id' => (int) $shift->operationalAsset->id,
                'code' => $shift->operationalAsset->code,
                'name' => $shift->operationalAsset->name,
            ] : null,
            'dispatch_job' => $shift->dispatchJob !== null ? [
                'id' => (int) $shift->dispatchJob->id,
                'reference' => $shift->dispatchJob->reference,
            ] : null,
            'status' => ['value' => $shift->status->value, 'label' => $shift->status->label()],
            'is_open' => $isOpen,
            'started_at' => $shift->started_at->toIso8601String(),
            'ended_at' => $shift->ended_at?->toIso8601String(),
            'operating_minutes' => (int) $shift->operating_minutes + $running(DutyStatus::OPERATING),
            'driving_minutes' => (int) $shift->driving_minutes + $running(DutyStatus::DRIVING),
            'standby_minutes' => (int) $shift->standby_minutes + $running(DutyStatus::STANDBY),
            'break_minutes' => (int) $shift->break_minutes + $running(DutyStatus::ON_BREAK),
            'counted_minutes' => $countedMinutes,
            'near_limit' => $countedMinutes >= DoleOperatingLimit::WARNING_MINUTES,
            'cap_reached' => $countedMinutes >= DoleOperatingLimit::CAP_MINUTES || $shift->status === ShiftStatus::LOCKED_OUT,
            'is_certified' => (bool) $shift->is_certified,
            'certified_at' => $shift->certified_at?->toIso8601String(),
            'remarks' => $shift->remarks,
        ];
    }
}
