<?php

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Throwable;

final class WorkspaceAssetsQuery
{
    /**
     * Asset kinds per sidebar page, matching the Fleet and CraneEquipment
     * catalog controllers (BR-AST-001).
     *
     * @var array<string, list<string>>
     */
    public const SCOPE_KINDS = [
        'fleet' => ['truck', 'vehicle'],
        'equipment' => ['crane', 'mobile_crane', 'tower_crane', 'equipment'],
    ];

    /** `asset_attention` values the list can be narrowed to. */
    public const ATTENTION = [
        'needs_attention',
        'due_soon',
        'lockouts',
        'blocking_orders',
        'dvir_defects',
        'permit_expired',
        'permit_expiring',
        'permit_missing',
    ];

    /** Categories the Fleet filter menu counts. */
    private const COUNTED_CATEGORIES = [
        'all', 'tower_cranes', 'mobile_cranes', 'heavy_equipment', 'transport', 'other',
        'available', 'working', 'maintenance', 'inspection',
    ];

    public static function attention(mixed $value): ?string
    {
        return is_string($value) && in_array($value, self::ATTENTION, true) ? $value : null;
    }

    /** The validated `asset_scope` query value, or null for every asset. */
    public static function scope(mixed $value): ?string
    {
        return is_string($value) && array_key_exists($value, self::SCOPE_KINDS) ? $value : null;
    }

    /**
     * Parse an optional start/end window into ordered immutable timestamps.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}|null
     */
    public static function parseWindow(mixed $from, mixed $until): ?array
    {
        if (! is_string($from) || ! is_string($until)) {
            return null;
        }

        $trimmedFrom = trim($from);
        $trimmedUntil = trim($until);

        if ($trimmedFrom === '' || $trimmedUntil === '') {
            return null;
        }

        try {
            $start = CarbonImmutable::parse($trimmedFrom);
            $end = CarbonImmutable::parse($trimmedUntil);
        } catch (Throwable) {
            return null;
        }

        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $trimmedUntil) === 1) {
            $end = $end->endOfDay();
        }

        if (! $end->isAfter($start)) {
            return null;
        }

        return [$start, $end];
    }

    /**
     * @param  array{
     *     search?: string|null,
     *     category?: string|null,
     *     scope?: string|null,
     *     attention?: string|null,
     *     free_from?: string|null,
     *     free_until?: string|null,
     *     page?: int|null,
     *     per_page?: int|null,
     * }  $filters
     * @return LengthAwarePaginator<int, OperationalAsset>
     */
    public function paginate(User $user, array $filters = [], ?int $total = null): LengthAwarePaginator
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            /** @var LengthAwarePaginator<int, OperationalAsset> $emptyPaginator */
            $emptyPaginator = new LengthAwarePaginator([], 0, 50, 1, ['path' => request()->url()]);

            return $emptyPaginator;
        }

        $query = $this->filtered($user, $filters);

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 50)));
        $pageNumber = max(1, (int) ($filters['page'] ?? 1));

        /** @var LengthAwarePaginator<int, OperationalAsset> $paginator */
        $paginator = $this->withWorkspaceRelations($query)
            ->orderBy('code')
            ->orderBy('id')
            ->paginate($perPage, ['*'], 'asset_page', $pageNumber, $total);

        return $paginator;
    }

    public function findVisibleById(User $user, int $id): ?OperationalAsset
    {
        if ($id <= 0 || ! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return null;
        }

        /** @var OperationalAsset|null $asset */
        $asset = $this->withWorkspaceRelations(
            OperationalAsset::query()->visibleTo($user)->whereKey($id),
        )->first();

        return $asset;
    }

    /**
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    private function withWorkspaceRelations(Builder $query): Builder
    {
        $query = $query
            ->withCount([
                'inspections as inspections_count',
                'dvirInspections as dvir_inspections_count',
                'maintenanceWorkOrders as maintenance_work_orders_count',
                'documents as documents_count',
                'maintenanceWorkOrders as blocking_work_orders_count' => fn ($q) => $q->where('dispatch_blocking', true)->whereNull('released_at'),
            ]);

        return NonDispatchableAssetFilter::addLatestDefectiveDvirSelect(AssetPreventiveMaintenance::addLatestDueAtSelect($query))
            ->with([
                'documents.latestAttachment',
                'inspections' => fn ($q) => $q->with('technician:id,name')->latest('completed_at')->limit(10),
                'maintenanceWorkOrders' => fn ($q) => $q->with(['technician:id,name', 'releaseVerifier:id,name'])->latest('created_at')->limit(10),
                'activeOperatorShift.user:id,name',
                'activeOperatorShift.activeDutyLog',
                'activeOperatorShift.activeDutyLog.operationalAsset',
                'activeOperatorShift.dutyLogs.operationalAsset',
                'activeOperatorShift.operationalAsset',
                'openUnitLink.user:id,name',
                'openUnitLink.activeShift.user:id,name',
                'openUnitLink.activeShift.activeDutyLog',
                'openUnitLink.activeShift.activeDutyLog.operationalAsset',
                'openUnitLink.activeShift.dutyLogs.operationalAsset',
                'openUnitLink.activeShift.operationalAsset',
                'dvirInspections' => fn ($q) => $q->latest('completed_at')->orderByDesc('id')->limit(15),
                'dvirInspections.photos',
                'dvirInspections.checks',
                'activeBlockingWorkOrder',
                'latestStatusChange.actor:id,name',
            ]);
    }

    /**
     * @param  array{
     *     search?: string|null,
     *     category?: string|null,
     *     scope?: string|null,
     *     free_from?: string|null,
     *     free_until?: string|null,
     * }  $filters
     */
    public function total(User $user, array $filters = []): int
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return 0;
        }

        return $this->filtered($user, $filters)->toBase()->count();
    }

    /**
     * Whole-list counts, never one page. Each facet keeps the other active
     * filters; `scopes` and the `register_*` pair count the whole register.
     *
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null}  $filters
     * @return array{total: int, needs_attention: int, register_total: int, register_needs_attention: int, listed: int, scopes: array<string, int>, by_category: array<string, int>, exceptions: array<string, int>}|null
     */
    public function counts(User $user, array $filters = []): ?array
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return null;
        }

        $scope = self::scope($filters['scope'] ?? null);
        $attention = self::attention($filters['attention'] ?? null);
        $rows = $this->flaggedAssets($user, $filters);

        $inScope = static fn (array $row, ?string $of): bool => $of === null || in_array($row['kind'], self::SCOPE_KINDS[$of], true);
        $attended = static fn (array $row): bool => $attention === null || (bool) $row["is_{$attention}"];
        $faceted = static fn (array $row): bool => (bool) $row['is_match'] && (bool) $row['in_requested'];
        $unattended = $rows->filter(static fn (array $row): bool => $inScope($row, $scope) && $faceted($row));
        $listed = $rows->filter(static fn (array $row): bool => (bool) $row['is_match'] && $attended($row));
        $register = $rows->filter(static fn (array $row): bool => $inScope($row, $scope));

        $exceptions = [];
        foreach (self::ATTENTION as $value) {
            if ($value !== 'needs_attention') {
                $exceptions[$value] = $unattended->filter(static fn (array $row): bool => (bool) $row["is_{$value}"])->count();
            }
        }

        $byCategory = [];
        foreach (self::COUNTED_CATEGORIES as $value) {
            $byCategory[$value] = $listed->filter(static fn (array $row): bool => $inScope($row, $scope) && (bool) $row["in_{$value}"])->count();
        }

        $scopes = [];
        foreach ([null, ...array_keys(self::SCOPE_KINDS)] as $value) {
            $scopes[$value ?? 'all'] = $rows->filter(static fn (array $row): bool => $inScope($row, $value))->count();
        }

        return [
            'listed' => $unattended->filter($attended)->count(),
            'total' => $unattended->count(),
            'needs_attention' => $unattended->filter(static fn (array $row): bool => (bool) $row['is_needs_attention'])->count(),
            'register_total' => $register->count(),
            'register_needs_attention' => $register->filter(static fn (array $row): bool => (bool) $row['is_needs_attention'])->count(),
            'scopes' => $scopes,
            'by_category' => $byCategory,
            'exceptions' => $exceptions,
        ];
    }

    /**
     * Every visible asset with one flag per filter, from a single query that
     * reuses the list's own predicates so counts and rows cannot drift.
     *
     * @param  array{search?: string|null, category?: string|null, free_from?: string|null, free_until?: string|null}  $filters
     * @return Collection<int, array<string, mixed>>
     */
    private function flaggedAssets(User $user, array $filters): Collection
    {
        $query = OperationalAsset::query()->visibleTo($user)->select('operational_assets.kind');
        $flag = static function (string $name, Builder $matching) use ($query): void {
            $matching->select('operational_assets.id');
            // "select 1 where id in (...)" yields 1 for a match and NULL otherwise.
            $query->selectSub(DB::query()->selectRaw('1')->whereIn('operational_assets.id', $matching->toBase()), $name);
        };

        $flag('is_match', $this->filtered($user, [
            'search' => $filters['search'] ?? null,
            'free_from' => $filters['free_from'] ?? null,
            'free_until' => $filters['free_until'] ?? null,
        ]));

        $requested = OperationalAsset::query();
        self::applyCategoryFilter($requested, $filters['category'] ?? 'all');
        $flag('in_requested', $requested);

        foreach (self::COUNTED_CATEGORIES as $category) {
            $matching = OperationalAsset::query();
            self::applyCategoryFilter($matching, $category);
            $flag("in_{$category}", $matching);
        }

        foreach (self::ATTENTION as $attention) {
            $matching = OperationalAsset::query();
            self::applyAttentionFilter($matching, $attention);
            $flag("is_{$attention}", $matching);
        }

        return $query->toBase()->get()->map(self::flags(...));
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null}  $filters
     * @return Builder<OperationalAsset>
     */
    private function filtered(User $user, array $filters): Builder
    {
        $query = OperationalAsset::query()->visibleTo($user);
        self::applyScope($query, $filters['scope'] ?? null);
        self::applyCategoryFilter($query, $filters['category'] ?? 'all');
        self::applyAttentionFilter($query, $filters['attention'] ?? null);
        $this->applyFreeInWindowFilter($query, $filters['free_from'] ?? null, $filters['free_until'] ?? null);

        $search = trim($filters['search'] ?? '');
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
            $query->where(function (Builder $q) use ($pattern): void {
                foreach (['code', 'name', 'model', 'manufacturer', 'registration_number', 'kind', 'subtype', 'location'] as $col) {
                    $q->orWhereRaw("LOWER({$col}) LIKE ? ESCAPE '!'", [$pattern]);
                }
            });
        }

        return $query;
    }

    /** @return array<string, mixed> */
    private static function flags(object $row): array
    {
        return get_object_vars($row);
    }

    /** @param  Builder<OperationalAsset>  $query */
    private static function applyAttentionFilter(Builder $query, ?string $attention): void
    {
        match (self::attention($attention)) {
            'needs_attention' => NonDispatchableAssetFilter::needsAttention($query),
            // Maintenance or a required permit runs out inside its warning window (FR-AST-007).
            'due_soon' => $query->where(static function (Builder $q): void {
                $q->where(static fn (Builder $due) => NonDispatchableAssetFilter::whereMaintenanceDue($due, now(), AssetPreventiveMaintenance::dueSoonEnds()))
                    ->orWhere(static fn (Builder $permit) => AssetPermitStateFilter::whereAnyExpiring($permit));
            }),
            'lockouts' => $query->where(function (Builder $q): void {
                $q->whereIn('status', [AssetStatus::UnderMaintenance->value, AssetStatus::Unavailable->value])
                    ->orWhereHas('maintenanceWorkOrders', fn ($mwo) => $mwo->where('dispatch_blocking', true)->whereNull('released_at'));
            }),
            'blocking_orders' => $query->whereHas('maintenanceWorkOrders', fn ($mwo) => $mwo->where('dispatch_blocking', true)->whereNull('released_at')),
            // As in BR-AST-007: a clean DVIR does not close a defect, a later workshop pass does.
            'dvir_defects' => $query->whereHas('dvirInspections', function (Builder $dvir): void {
                $dvir->where(fn (Builder $defect) => $defect->where('has_defects', true)->orWhere('critical_defects_count', '>', 0))
                    ->whereNotExists(static function (QueryBuilder $verified): void {
                        $verified->selectRaw('1')
                            ->from('inspections as verified_i')
                            ->whereColumn('verified_i.operational_asset_id', 'operational_assets.id')
                            ->where('verified_i.result', 'passed')
                            ->whereColumn('verified_i.completed_at', '>=', 'dvir_inspections.completed_at');
                    });
            }),
            'permit_expired' => AssetPermitStateFilter::whereAnyExpired($query),
            'permit_missing' => $query
                ->where(fn (Builder $q) => AssetPermitStateFilter::whereAnyMissing($q))
                ->whereNot(fn (Builder $q) => AssetPermitStateFilter::whereAnyExpired($q)),
            'permit_expiring' => $query
                ->where(fn (Builder $q) => AssetPermitStateFilter::whereAnyExpiring($q))
                ->whereNot(fn (Builder $q) => AssetPermitStateFilter::whereAnyExpired($q))
                ->whereNot(fn (Builder $q) => AssetPermitStateFilter::whereAnyMissing($q)),
            default => null,
        };
    }

    /**
     * A unit that can be dispatched and is not out on a dispatched or live job.
     *
     * @param  Builder<OperationalAsset>  $query
     */
    private static function applyAvailableFilter(Builder $query): void
    {
        NonDispatchableAssetFilter::exclude($query);
        $query->whereNotExists(function (QueryBuilder $sub): void {
            $sub->selectRaw('1')
                ->from('dispatch_asset_assignments')
                ->join('dispatch_jobs', 'dispatch_jobs.id', '=', 'dispatch_asset_assignments.dispatch_job_id')
                ->whereColumn('dispatch_asset_assignments.operational_asset_id', 'operational_assets.id')
                ->where(function (QueryBuilder $open): void {
                    $open->whereNull('dispatch_asset_assignments.active_until')
                        ->orWhere('dispatch_asset_assignments.active_until', '>', now());
                })
                ->whereIn('dispatch_jobs.status', [
                    DispatchStatus::Dispatched->value,
                    DispatchStatus::Accepted->value,
                    DispatchStatus::EnRoute->value,
                    DispatchStatus::Arrived->value,
                    DispatchStatus::Working->value,
                ])
                ->whereNull('dispatch_jobs.deleted_at')
                ->where(function (QueryBuilder $window): void {
                    $window->whereNull('dispatch_jobs.scheduled_end')->orWhere('dispatch_jobs.scheduled_end', '>', now());
                });
        });
    }

    /**
     * Restrict assets to units free from status blocks, blocking maintenance,
     * overlapping dispatches, and active rentals inside the requested window.
     *
     * @param  Builder<OperationalAsset>  $query
     */
    private function applyFreeInWindowFilter(Builder $query, ?string $freeFrom, ?string $freeUntil): void
    {
        $window = self::parseWindow($freeFrom, $freeUntil);

        if ($window === null) {
            return;
        }

        [$windowStart, $windowEnd] = $window;

        $query->whereNotIn('operational_assets.status', [
            AssetStatus::Unavailable->value,
            AssetStatus::UnderMaintenance->value,
            AssetStatus::UnderInspection->value,
            AssetStatus::AwaitingParts->value,
        ]);

        $query->whereDoesntHave(
            'maintenanceWorkOrders',
            static fn (Builder $mwo): Builder => $mwo->where('dispatch_blocking', true)->whereNull('released_at'),
        );

        $query->whereNotExists(function (QueryBuilder $sub) use ($windowStart, $windowEnd): void {
            $sub->selectRaw('1')
                ->from('dispatch_asset_assignments')
                ->join('dispatch_jobs', 'dispatch_jobs.id', '=', 'dispatch_asset_assignments.dispatch_job_id')
                ->whereColumn('dispatch_asset_assignments.operational_asset_id', 'operational_assets.id')
                ->where(function (QueryBuilder $active) use ($windowStart): void {
                    $active->whereNull('dispatch_asset_assignments.active_until')
                        ->orWhere('dispatch_asset_assignments.active_until', '>', $windowStart);
                })
                ->whereNotIn('dispatch_jobs.status', [
                    DispatchStatus::Completed->value,
                    DispatchStatus::Cancelled->value,
                ])
                ->whereNull('dispatch_jobs.deleted_at')
                ->where(function (QueryBuilder $overlap) use ($windowStart, $windowEnd): void {
                    $overlap->whereNull('dispatch_jobs.scheduled_start')
                        ->orWhereNull('dispatch_jobs.scheduled_end')
                        ->orWhere(function (QueryBuilder $range) use ($windowStart, $windowEnd): void {
                            $range->where('dispatch_jobs.scheduled_start', '<', $windowEnd)
                                ->where('dispatch_jobs.scheduled_end', '>', $windowStart);
                        });
                });
        });

        $windowStartDate = $windowStart->toDateString();
        $windowEndDate = $windowEnd->isStartOfDay()
            ? $windowEnd->toDateString()
            : $windowEnd->addDay()->toDateString();

        $query->whereNotExists(function (QueryBuilder $sub) use ($windowStartDate, $windowEndDate): void {
            $sub->selectRaw('1')
                ->from('rental_reservation_items')
                ->join('rental_reservations', 'rental_reservations.id', '=', 'rental_reservation_items.rental_reservation_id')
                ->whereColumn('rental_reservation_items.operational_asset_id', 'operational_assets.id')
                ->whereNull('rental_reservations.deleted_at')
                ->whereIn('rental_reservations.status', [
                    RentalReservationStatus::Requested->value,
                    RentalReservationStatus::Reserved->value,
                    RentalReservationStatus::CheckedOut->value,
                ])
                ->whereDate('rental_reservations.start_date', '<', $windowEndDate)
                ->whereDate('rental_reservations.end_date', '>=', $windowStartDate);
        });
    }

    /**
     * @param  Builder<OperationalAsset>  $query
     */
    public static function applyScope(Builder $query, ?string $scope): void
    {
        $kinds = self::SCOPE_KINDS[self::scope($scope) ?? ''] ?? null;

        if ($kinds !== null) {
            $query->whereIn('kind', $kinds);
        }
    }

    /**
     * @param  Builder<OperationalAsset>  $query
     */
    public static function applyCategoryFilter(Builder $query, ?string $category): void
    {
        match ($category ?? 'all') {
            'tower_cranes' => $query->where(function (Builder $q): void {
                $q->whereRaw("LOWER(kind) LIKE '%tower_crane%'")
                    ->orWhereRaw("LOWER(subtype) LIKE '%tower crane%'");
            }),
            'mobile_cranes' => $query
                ->where(function (Builder $q): void {
                    $q->whereRaw("LOWER(kind) LIKE '%crane%'")
                        ->orWhereRaw("LOWER(subtype) LIKE '%crane%'");
                })
                ->where(function (Builder $q): void {
                    $q->whereNull('kind')
                        ->orWhereRaw("LOWER(kind) NOT LIKE '%tower_crane%'");
                })
                ->where(function (Builder $q): void {
                    $q->whereNull('subtype')
                        ->orWhereRaw("LOWER(subtype) NOT LIKE '%tower crane%'");
                }),
            'heavy_equipment' => $query->where(function (Builder $q): void {
                $q->whereRaw("LOWER(COALESCE(kind, '')) LIKE '%equipment%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%equipment%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%excavator%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%excavator%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%loader%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%loader%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%forklift%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%forklift%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%manlift%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%manlift%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%backhoe%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%backhoe%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%dozer%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%dozer%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%grader%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%grader%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%skid_steer%'")
                    ->orWhereRaw("LOWER(COALESCE(kind, '')) LIKE '%skid steer%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%skid_steer%'")
                    ->orWhereRaw("LOWER(COALESCE(subtype, '')) LIKE '%skid steer%'");
            }),
            // Keep the legacy aliases valid for existing deep links and tests.
            'cranes' => $query->where(function (Builder $q): void {
                $q->whereRaw("LOWER(kind) LIKE '%crane%'")
                    ->orWhereRaw("LOWER(subtype) LIKE '%crane%'");
            }),
            'transport', 'trucks' => $query->where(function (Builder $q): void {
                $q->whereRaw("LOWER(kind) LIKE '%truck%'")
                    ->orWhereRaw("LOWER(kind) LIKE '%vehicle%'")
                    ->orWhereRaw("LOWER(kind) LIKE '%trailer%'")
                    ->orWhereRaw("LOWER(subtype) LIKE '%truck%'")
                    ->orWhereRaw("LOWER(subtype) LIKE '%trailer%'");
            }),
            'other' => $query->where(function (Builder $q): void {
                foreach ([
                    'tower_crane',
                    'tower crane',
                    'crane',
                    'equipment',
                    'excavator',
                    'loader',
                    'forklift',
                    'manlift',
                    'backhoe',
                    'dozer',
                    'grader',
                    'skid_steer',
                    'skid steer',
                    'truck',
                    'vehicle',
                    'trailer',
                ] as $term) {
                    $q->whereRaw("LOWER(COALESCE(kind, '')) NOT LIKE ?", ['%'.$term.'%'])
                        ->whereRaw("LOWER(COALESCE(subtype, '')) NOT LIKE ?", ['%'.$term.'%']);
                }
            }),
            'available' => self::applyAvailableFilter($query),
            'working' => $query->whereIn('status', [
                AssetStatus::Working->value,
                AssetStatus::Assigned->value,
            ]),
            'maintenance' => $query->where(function (Builder $q): void {
                $q->whereIn('status', [
                    AssetStatus::UnderMaintenance->value,
                    AssetStatus::AwaitingParts->value,
                ])
                    ->orWhereHas('maintenanceWorkOrders', fn ($mwo) => $mwo->where('dispatch_blocking', true)->whereNull('released_at'));
            }),
            'awaiting_parts' => $query->where('status', AssetStatus::AwaitingParts->value),
            'inspection' => $query->where(function (Builder $q): void {
                $q->where('status', AssetStatus::UnderInspection->value)
                    ->orWhereDoesntHave('inspections', fn (Builder $i) => $i->whereNotNull('completed_at')->where('result', 'passed'))
                    ->orWhereExists(function (QueryBuilder $sub): void {
                        $sub->selectRaw('1')
                            ->from('inspections as latest_insp')
                            ->whereColumn('latest_insp.operational_asset_id', 'operational_assets.id')
                            ->whereNotNull('latest_insp.completed_at')
                            ->where('latest_insp.result', '!=', 'passed')
                            ->whereNotExists(function (QueryBuilder $newer): void {
                                $newer->selectRaw('1')
                                    ->from('inspections as newer_insp')
                                    ->whereColumn('newer_insp.operational_asset_id', 'operational_assets.id')
                                    ->whereNotNull('newer_insp.completed_at')
                                    ->whereColumn('newer_insp.completed_at', '>', 'latest_insp.completed_at');
                            });
                    })
                    ->orWhereExists(function (QueryBuilder $sub): void {
                        $sub->selectRaw('1')
                            ->from('dvir_inspections as bad_dvir')
                            ->whereColumn('bad_dvir.operational_asset_id', 'operational_assets.id')
                            ->where(function (QueryBuilder $defect): void {
                                $defect->where('bad_dvir.has_defects', true)
                                    ->orWhere('bad_dvir.critical_defects_count', '>', 0);
                            })
                            ->whereNotExists(function (QueryBuilder $cleared): void {
                                $cleared->selectRaw('1')
                                    ->from('inspections as pass_insp')
                                    ->whereColumn('pass_insp.operational_asset_id', 'operational_assets.id')
                                    ->whereNotNull('pass_insp.completed_at')
                                    ->where('pass_insp.result', 'passed')
                                    ->whereColumn('pass_insp.completed_at', '>=', 'bad_dvir.completed_at');
                            });
                    });
            }),
            default => null,
        };
    }
}
