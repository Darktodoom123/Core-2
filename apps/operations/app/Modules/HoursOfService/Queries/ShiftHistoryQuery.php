<?php

namespace App\Modules\HoursOfService\Queries;

use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Shared\Support\KeysetPage;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Office history of operator shifts with DOLE-OSHC 9h/10h flags (FR-HOS-003,
 * FR-HOS-006). Newest first, keyset-paged on `started_at desc, id desc`.
 */
final class ShiftHistoryQuery
{
    public const FLAGS = ['all', 'near_limit', 'cap_reached', 'uncertified', 'open'];

    private const MAX_SEARCH_LENGTH = 100;

    /** @return array{data: list<array<string, mixed>>, meta: array<string, mixed>} */
    public function handle(Request $request): array
    {
        $flag = $request->query('flag', 'all');
        abort_unless(is_string($flag) && in_array($flag, self::FLAGS, true), 422);

        $search = $request->query('search', '');
        abort_unless(is_string($search) && mb_strlen($search) <= self::MAX_SEARCH_LENGTH, 422);

        $query = OperatorShift::query()
            ->with(['user:id,name', 'operationalAsset:id,code,name', 'dispatchJob:id,reference', 'activeDutyLog'])
            ->when($request->filled('operator_id'), fn (Builder $q) => $q->where('user_id', $request->integer('operator_id')))
            ->when(trim($search) !== '', function (Builder $q) use ($search): void {
                // Bound parameter; a stray % or _ only widens matches.
                $term = '%'.mb_strtolower(trim($search)).'%';
                $q->whereHas('user', fn (Builder $user) => $user->whereRaw('LOWER(name) LIKE ?', [$term]));
            })
            ->when($request->filled('days'), function (Builder $q) use ($request): void {
                $days = min(max($request->integer('days'), 1), 365);
                $q->where('started_at', '>=', now()->subDays($days)->startOfDay());
            });

        $this->applyFlag($query, $flag);

        $now = CarbonImmutable::now();
        $page = KeysetPage::respond(
            $query,
            $request,
            'started_at',
            fn (OperatorShift $shift): array => $this->serialize($shift, $now),
        );

        $page['meta']['thresholds'] = [
            'warning_minutes' => DoleOperatingLimit::WARNING_MINUTES,
            'cap_minutes' => DoleOperatingLimit::CAP_MINUTES,
        ];

        return $page;
    }

    /**
     * Stored minutes are final for closed shifts; open shifts may still be
     * running, so the flag filters use stored totals and the row shows live time.
     *
     * @param  Builder<OperatorShift>  $query
     */
    private function applyFlag(Builder $query, string $flag): void
    {
        $counted = '(operating_minutes + driving_minutes)';

        match ($flag) {
            'near_limit' => $query->whereRaw("{$counted} >= ?", [DoleOperatingLimit::WARNING_MINUTES]),
            'cap_reached' => $query->where(function (Builder $q) use ($counted): void {
                $q->whereRaw("{$counted} >= ?", [DoleOperatingLimit::CAP_MINUTES])
                    ->orWhere('status', ShiftStatus::LOCKED_OUT->value);
            }),
            'uncertified' => $query->where('status', ShiftStatus::COMPLETED->value)->where('is_certified', false),
            'open' => $query->whereIn('status', array_map(static fn (ShiftStatus $s): string => $s->value, ShiftStatus::openValues())),
            default => null,
        };
    }

    /** @return array<string, mixed> */
    private function serialize(OperatorShift $shift, CarbonImmutable $now): array
    {
        $isOpen = $shift->status->isOpen();
        $countedMinutes = DoleOperatingLimit::minutesUsed($shift, $isOpen ? $shift->activeDutyLog : null, $now);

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
            'operating_minutes' => (int) $shift->operating_minutes,
            'driving_minutes' => (int) $shift->driving_minutes,
            'standby_minutes' => (int) $shift->standby_minutes,
            'break_minutes' => (int) $shift->break_minutes,
            'counted_minutes' => $countedMinutes,
            'near_limit' => $countedMinutes >= DoleOperatingLimit::WARNING_MINUTES,
            'cap_reached' => $countedMinutes >= DoleOperatingLimit::CAP_MINUTES || $shift->status === ShiftStatus::LOCKED_OUT,
            'is_certified' => (bool) $shift->is_certified,
            'certified_at' => $shift->certified_at?->toIso8601String(),
            'remarks' => $shift->remarks,
        ];
    }
}
