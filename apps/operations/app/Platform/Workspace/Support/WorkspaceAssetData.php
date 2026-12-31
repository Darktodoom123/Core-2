<?php

namespace App\Platform\Workspace\Support;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Queries\UnitsAtJobSite;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Data\LatestLocationDto;
use App\Platform\Workspace\Queries\NonDispatchableAssetFilter;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Platform\Workspace\ViewModels\WorkspaceAssetsViewModel;
use App\Shared\Assets\Enums\AssetCategory;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;

/**
 * Assets and live locations for the operations workspace: the asset list, its total,
 * the paginated assets section and the map markers. Moved out of
 * OperationsWorkspaceController, which decides which sections to load.
 */
final class WorkspaceAssetData
{
    public function __construct(
        private readonly TrackingClientInterface $trackingClient,
    ) {}

    /**
     * @param  Collection<int, OperationalAsset>|null  $preloadedAssets
     * @param  array<int, array<string, mixed>>  $preloadedRows  the view model rows of those assets
     * @return Collection<int, LatestLocationDto>
     */
    public function fetchLocations(User $user, ?Collection $preloadedAssets = null, ?int $preloadedTotal = null, array $preloadedRows = []): Collection
    {
        if (! $user->can(PermissionName::TrackingViewAll->value) && ! $user->can(PermissionName::TrackingShareOwn->value)) {
            return collect();
        }

        /** @var Collection<int, LatestLocationDto> $telemetryLocations */
        $telemetryLocations = $this->trackingClient->getLatestLocations($user);

        $telemetryAssetIds = $telemetryLocations
            ->pluck('operationalAssetId')
            ->filter()
            ->unique()
            ->values()
            ->all();

        /** @var Collection<int, OperationalAsset>|null $authorizedAssets */
        $authorizedAssets = null;
        if ($preloadedAssets !== null && $preloadedTotal !== null && $preloadedAssets->count() === $preloadedTotal) {
            $keyedPreloaded = $preloadedAssets->keyBy('id');
            $missingTelemetryAsset = false;
            foreach ($telemetryAssetIds as $telemetryAssetId) {
                if (! $keyedPreloaded->has($telemetryAssetId)) {
                    $missingTelemetryAsset = true;
                    break;
                }
            }
            if (! $missingTelemetryAsset) {
                $authorizedAssets = $keyedPreloaded;
            }
        }

        if ($authorizedAssets === null) {
            $authorizedAssetsQuery = OperationalAsset::query()->visibleTo($user);
            // Reporting from a unit once does not keep it visible after the operator is taken off it.
            if (! empty($telemetryAssetIds) && $user->can(PermissionName::TrackingViewAll->value)) {
                $authorizedAssetsQuery->orWhereIn('id', $telemetryAssetIds);
            }

            /** @var Collection<int, OperationalAsset> $authorizedAssets */
            $authorizedAssets = $authorizedAssetsQuery
                ->get(['id', 'code', 'name', 'kind', 'subtype', 'status', 'location'])
                ->keyBy('id');
        }

        if ($authorizedAssets->isEmpty()) {
            return collect();
        }

        $assetIds = $authorizedAssets->keys()->map(fn ($id) => (int) $id)->all();

        /** @var Collection<int, DispatchAssetAssignment> $activeAssignments */
        $activeAssignments = DispatchAssetAssignment::query()
            ->active()
            ->whereIn('operational_asset_id', $assetIds)
            ->with([
                'job:id,reference,title,site,status,scheduled_start',
                'job.personnelAssignments' => fn ($q) => $q->active()->with('user:id,name'),
            ])
            ->get()
            ->sortBy(static function (DispatchAssetAssignment $assignment): array {
                $job = $assignment->getRelationValue('job');

                // A unit planned for later jobs still belongs to the one it is on now.
                return $job instanceof DispatchJob
                    ? [WorkspaceAssetsViewModel::occupancyRank($job->status), $job->scheduled_start?->getTimestamp() ?? PHP_INT_MAX]
                    : [PHP_INT_MAX, PHP_INT_MAX];
            })
            ->unique('operational_asset_id')
            ->keyBy('operational_asset_id');

        // The section may have worked the answer out already; both come from the same rules.
        $rowsById = collect($preloadedRows)->keyBy('id');
        $rowsCoverAll = $authorizedAssets->every(static fn (OperationalAsset $asset): bool => $rowsById->has($asset->id));
        $blockedAssetIds = $rowsCoverAll
            ? $rowsById->reject(static fn (array $row): bool => (bool) $row['is_dispatchable'])
            : NonDispatchableAssetFilter::apply(OperationalAsset::query()->whereIn('id', $assetIds))->pluck('id')->flip();
        $commitments = $rowsCoverAll
            ? $rowsById->map(static fn (array $row): ?array => $row['dispatch_occupancy'] ?? null)
            : collect(WorkspaceAssetsViewModel::dispatchOccupancies($assetIds));

        // Deduplicate to show exactly one current telemetry record per asset, keeping the newest valid report.
        $latestByAsset = $telemetryLocations
            ->filter(static fn (LatestLocationDto $dto): bool => $dto->operationalAssetId !== null && $authorizedAssets->has($dto->operationalAssetId))
            ->groupBy('operationalAssetId')
            ->map(static function (Collection $assetLocations): LatestLocationDto {
                return $assetLocations
                    ->sortByDesc(static function (LatestLocationDto $dto): string {
                        $time = $dto->capturedAt ?? $dto->receivedAt;
                        $iso = $time ? $time->toIso8601String() : '';

                        return sprintf('%s_%010d', $iso, $dto->id);
                    })
                    ->first();
            });

        // A position answers where a unit is by itself; only the others need to know if they are at the site.
        $hasPosition = static function (int $assetId) use ($latestByAsset): bool {
            $latest = $latestByAsset->get($assetId);

            return $latest instanceof LatestLocationDto && $latest->latitude !== null && $latest->longitude !== null;
        };
        $atSite = UnitsAtJobSite::among($activeAssignments->reject(
            static fn (DispatchAssetAssignment $assignment): bool => $hasPosition((int) $assignment->operational_asset_id),
        ));

        $telemetryUserIds = $latestByAsset->pluck('userId')->filter(static fn (mixed $id): bool => (int) $id > 0)->unique()->values()->all();
        $telemetryUsers = ! empty($telemetryUserIds)
            ? User::query()
                ->whereIn('id', $telemetryUserIds)
                ->get(['id', 'name'])
                ->keyBy('id')
            : collect();

        $telemetryJobIds = $latestByAsset->pluck('dispatchJobId')->filter()->unique()->values()->all();
        $telemetryJobs = ! empty($telemetryJobIds)
            ? DispatchJob::query()
                ->whereIn('id', $telemetryJobIds)
                ->get(['id', 'reference', 'title', 'site', 'status'])
                ->keyBy('id')
            : collect();

        $fallbackAssetIds = [];
        $fallbackJobIds = [];
        foreach ($authorizedAssets as $asset) {
            if ($activeAssignments->has($asset->id)) {
                continue;
            }
            $latestDto = $latestByAsset->get($asset->id);
            if ($latestDto?->dispatchJobId === null) {
                continue;
            }
            $jobModel = $telemetryJobs->get($latestDto->dispatchJobId);
            if ($jobModel instanceof DispatchJob && ! in_array($jobModel->status, [DispatchStatus::Completed, DispatchStatus::Cancelled], true)) {
                $fallbackAssetIds[] = (int) $asset->id;
                $fallbackJobIds[] = (int) $jobModel->id;
            }
        }

        /** @var array<string, bool> $endedAssignments */
        $endedAssignments = [];
        if ($fallbackAssetIds !== [] && $fallbackJobIds !== []) {
            $endedRows = DispatchAssetAssignment::query()
                ->whereIn('operational_asset_id', array_values(array_unique($fallbackAssetIds)))
                ->whereIn('dispatch_job_id', array_values(array_unique($fallbackJobIds)))
                ->whereNotNull('active_until')
                ->where('active_until', '<=', now())
                ->get(['operational_asset_id', 'dispatch_job_id']);

            foreach ($endedRows as $endedRow) {
                $endedAssignments[$endedRow->operational_asset_id.':'.$endedRow->dispatch_job_id] = true;
            }
        }

        return $authorizedAssets->map(static function (OperationalAsset $asset) use ($activeAssignments, $hasPosition, $atSite, $blockedAssetIds, $commitments, $latestByAsset, $telemetryUsers, $telemetryJobs, $endedAssignments): LatestLocationDto {
            $assignment = $activeAssignments->get($asset->id);
            $latestDto = $latestByAsset->get($asset->id);

            // A soft-deleted job leaves the relation null despite its non-null PHPDoc type.
            $jobModel = $assignment?->getRelationValue('job');
            if (! $jobModel instanceof DispatchJob && $latestDto?->dispatchJobId !== null) {
                $jobModel = $telemetryJobs->get($latestDto->dispatchJobId);
            }

            $isAssigned = false;
            if ($assignment !== null) {
                $isAssigned = true;
            } elseif ($jobModel instanceof DispatchJob && ! in_array($jobModel->status, [DispatchStatus::Completed, DispatchStatus::Cancelled], true)) {
                $hasEndedAssignment = isset($endedAssignments[$asset->id.':'.$jobModel->id]);
                $isAssigned = ! $hasEndedAssignment;
            }

            $assignmentStatus = $isAssigned ? 'assigned' : 'unassigned';

            $activeOperator = $assignment?->job?->personnelAssignments?->first()?->user;

            $assetPayload = [
                'id' => (int) $asset->id,
                'code' => $asset->code,
                'name' => $asset->name,
                'kind' => $asset->kind,
                'subtype' => $asset->subtype,
                'category' => AssetCategory::fromAsset($asset->kind, $asset->subtype)->value,
                'status' => $asset->status->value,
                'status_label' => $asset->status->label(),
                'cannot_be_dispatched' => $blockedAssetIds->has($asset->id),
                'commitment_label' => $commitments->get($asset->id)['label'] ?? null,
                'location' => $asset->location,
            ];

            $jobPayload = $isAssigned && $jobModel instanceof DispatchJob ? [
                'id' => (int) $jobModel->id,
                'reference' => $jobModel->reference,
                'title' => $jobModel->title,
                'site' => $jobModel->site,
                ...($hasPosition((int) $asset->id) ? [] : ['at_site' => $assignment !== null && isset($atSite[(int) $assignment->id])]),
            ] : null;

            if ($latestDto !== null) {
                $telemetryUser = $telemetryUsers->get($latestDto->userId);
                $telemetryUserName = $telemetryUser instanceof User
                    ? $telemetryUser->name
                    : ($latestDto->userId > 0 ? 'Unassigned operator' : 'Unassigned');

                $userPayload = [
                    'id' => $activeOperator !== null ? (int) $activeOperator->id : (int) $latestDto->userId,
                    'name' => $activeOperator !== null ? $activeOperator->name : $telemetryUserName,
                ];

                $hasGps = $latestDto->latitude !== null && $latestDto->longitude !== null;

                return $latestDto->withHydratedEntities(
                    user: $userPayload,
                    asset: $assetPayload,
                    job: $jobPayload,
                    isAssigned: $isAssigned,
                    assignmentStatus: $assignmentStatus,
                    recordedLocation: $asset->location,
                    hasGpsReport: $hasGps,
                );
            }

            $userPayload = $isAssigned && $activeOperator !== null
                ? ['id' => (int) $activeOperator->id, 'name' => $activeOperator->name]
                : ['id' => 0, 'name' => 'Unassigned'];

            return new LatestLocationDto(
                id: -((int) $asset->id),
                userId: $userPayload['id'],
                operationalAssetId: (int) $asset->id,
                dispatchJobId: $jobPayload['id'] ?? null,
                latitude: null,
                longitude: null,
                accuracyMetres: null,
                speed: null,
                remarks: null,
                source: 'recorded',
                sharingEnabled: true,
                capturedAt: null,
                receivedAt: null,
                freshnessStatus: 'offline',
                user: $userPayload,
                asset: $assetPayload,
                job: $jobPayload,
                isAssigned: $isAssigned,
                assignmentStatus: $assignmentStatus,
                recordedLocation: $asset->location,
                hasGpsReport: false,
                freshnessLabel: 'No GPS report',
            );
        })->sortByDesc(static function (LatestLocationDto $dto): string {
            $time = ($dto->receivedAt ?? $dto->capturedAt)?->toIso8601String() ?? '';
            $code = $dto->asset['code'] ?? '';

            return sprintf('%s_%s', $time, $code);
        })->values();
    }

    /** @return array{0: Collection<int, OperationalAsset>, 1: int} */
    public function fetchAssetsWithTotal(User $user, int $limit = 100): array
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return [collect(), 0];
        }

        $query = OperationalAsset::query()->visibleTo($user);

        $assetsQuery = (clone $query)
            ->withCount(['maintenanceWorkOrders as blocking_work_orders_count' => fn ($query) => $query->where('dispatch_blocking', true)->whereNull('released_at')]);

        $assets = NonDispatchableAssetFilter::addLatestDefectiveDvirSelect(AssetPreventiveMaintenance::addLatestDueAtSelect($assetsQuery))
            ->with([
                'documents',
                'inspections' => fn ($query) => $query->with('technician:id,name')->latest('completed_at')->limit(10),
                'maintenanceWorkOrders' => fn ($query) => $query->with(['technician:id,name', 'releaseVerifier:id,name'])->latest('created_at')->limit(10),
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
                'dvirInspections' => fn ($query) => $query->latest('completed_at')->orderByDesc('id')->limit(15),
                'dvirInspections.photos',
                'dvirInspections.checks',
                'activeBlockingWorkOrder',
                'latestStatusChange.actor:id,name',
            ])
            ->orderBy('code')
            ->limit($limit)
            ->get();

        $total = $assets->count() < $limit
            ? $assets->count()
            : $query->toBase()->count();

        OperationsWorkspaceViewModel::loadDispatchOccupancies($assets);

        return [$assets, $total];
    }

    /** @return Collection<int, OperationalAsset> */
    public function fetchAssets(User $user, int $limit = 100): Collection
    {
        return $this->fetchAssetsWithTotal($user, $limit)[0];
    }

    public function fetchAssetsTotal(User $user): int
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return 0;
        }

        return OperationalAsset::query()->visibleTo($user)->toBase()->count();
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  callable(string): bool  $wants
     * @return array<string, mixed>
     */
    public function loadPaginatedAssetsSection(User $user, array $assetFilters, callable $wants): array
    {
        $data = [];
        $preloadedAssets = null;
        $preloadedTotal = null;
        $selectedAssetId = $assetFilters['selected_id'] ?? null;

        if ($wants('assets') || $wants('assets_pagination') || $wants('selectedAsset')) {
            $counts = $wants('assets_pagination') ? app(WorkspaceAssetsQuery::class)->counts($user, $assetFilters) : null;
            $assetPaginator = app(WorkspaceAssetsQuery::class)->paginate($user, $assetFilters, $counts['listed'] ?? null);
            $total = $assetPaginator->total();
            $assetsCollection = $assetPaginator->getCollection();
            $data['assets_total'] = $total;

            if ($wants('assets')) {
                $assets = OperationsWorkspaceViewModel::loadDispatchOccupancies($assetsCollection);
                $data['assets'] = OperationsWorkspaceViewModel::assets($assets, $user);

                if (! self::isFiltered($assetFilters)) {
                    $preloadedAssets = $assets;
                    $preloadedTotal = $total;
                }
            }

            if ($wants('selectedAsset')) {
                if ($selectedAssetId !== null && ! $assetsCollection->contains('id', $selectedAssetId)) {
                    $deepLinkedAsset = app(WorkspaceAssetsQuery::class)->findVisibleById($user, $selectedAssetId);
                    $data['selectedAsset'] = $deepLinkedAsset === null
                        ? null
                        : (OperationsWorkspaceViewModel::assets(
                            OperationsWorkspaceViewModel::loadDispatchOccupancies(collect([$deepLinkedAsset])),
                            $user,
                        )[0] ?? null);
                } else {
                    $data['selectedAsset'] = null;
                }
            }

            if ($wants('assets_pagination')) {
                $data['assets_pagination'] = [
                    'current_page' => $assetPaginator->currentPage(),
                    'last_page' => $assetPaginator->lastPage(),
                    'per_page' => $assetPaginator->perPage(),
                    'total' => $total,
                    'counts' => $counts,
                    'filtered' => self::isFiltered($assetFilters) || $assetPaginator->currentPage() > 1,
                ];
            }
        } elseif ($wants('assets_total')) {
            $data['assets_total'] = app(WorkspaceAssetsQuery::class)->total($user, $assetFilters);
        }

        if ($wants('locations')) {
            $data['locations'] = OperationsWorkspaceViewModel::locations($this->fetchLocations($user, $preloadedAssets, $preloadedTotal, $data['assets'] ?? []));
        }

        return $data;
    }

    /** @param  array<string, mixed>  $assetFilters */
    private static function isFiltered(array $assetFilters): bool
    {
        return ($assetFilters['scope'] ?? null) !== null
            || trim((string) ($assetFilters['search'] ?? '')) !== ''
            || trim((string) ($assetFilters['free_from'] ?? '')) !== ''
            || trim((string) ($assetFilters['free_until'] ?? '')) !== ''
            || ! in_array($assetFilters['category'] ?? 'all', ['all', '', null], true)
            || ($assetFilters['attention'] ?? null) !== null;
    }
}
