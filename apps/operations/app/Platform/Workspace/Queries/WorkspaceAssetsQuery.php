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
     *     free_from?: string|null,
     *     free_until?: string|null,
     *     page?: int|null,
     *     per_page?: int|null,
     * }  $filters
     * @return LengthAwarePaginator<int, OperationalAsset>
     */
    public function paginate(User $user, array $filters = []): LengthAwarePaginator
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            /** @var LengthAwarePaginator<int, OperationalAsset> $emptyPaginator */
            $emptyPaginator = new LengthAwarePaginator([], 0, 50, 1, ['path' => request()->url()]);

            return $emptyPaginator;
        }

        $query = OperationalAsset::query()->visibleTo($user);
        self::applyScope($query, $filters['scope'] ?? null);
        self::applyCategoryFilter($query, $filters['category'] ?? 'all');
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

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 50)));
        $pageNumber = max(1, (int) ($filters['page'] ?? 1));

        /** @var LengthAwarePaginator<int, OperationalAsset> $paginator */
        $paginator = $this->withWorkspaceRelations($query)
            ->orderBy('code')
            ->orderBy('id')
            ->paginate($perPage, ['*'], 'asset_page', $pageNumber);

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

        return AssetPreventiveMaintenance::addLatestDueAtSelect($query)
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

        $query = OperationalAsset::query()->visibleTo($user);
        self::applyScope($query, $filters['scope'] ?? null);
        self::applyCategoryFilter($query, $filters['category'] ?? 'all');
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

        return $query->toBase()->count();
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
            'available' => $query->whereIn('status', [AssetStatus::Available->value, AssetStatus::ReadyForService->value])
                ->whereDoesntHave('maintenanceWorkOrders', fn ($mwo) => $mwo->where('dispatch_blocking', true)->whereNull('released_at')),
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
