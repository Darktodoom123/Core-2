<?php

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Data\CandidatePage;
use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectAllocation;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fleet\Services\AssetPermitCompliance;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservationItem;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\AssetInspectionReadiness;
use App\Shared\Support\LikePattern;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

final class AssetCandidateQuery
{
    public function __construct(
        private readonly AssetInspectionReadiness $inspectionReadiness,
        private readonly AssetPreventiveMaintenance $preventiveMaintenance,
        private readonly AssetPermitCompliance $permits,
        private readonly AssetCurrentUse $currentUse,
    ) {}

    /** @return CandidatePage<array<string, mixed>> */
    public function page(DispatchJob $job, ListDispatchCandidatesRequest $filters): CandidatePage
    {
        if ($filters->resource() === 'personnel') {
            return CandidatePage::error($job, 'Asset candidates were not requested.');
        }

        if ($filters->eligibleOnly()) {
            return $this->eligiblePage($job, $filters);
        }

        $results = $this->query($filters->type(), $filters->search())->paginate(
            perPage: $filters->perPage(),
            columns: ['operational_assets.id', 'operational_assets.code', 'operational_assets.name', 'operational_assets.kind', 'operational_assets.subtype', 'operational_assets.rated_capacity', 'operational_assets.capacity_unit', 'operational_assets.status'],
            pageName: 'asset_page',
            page: $filters->page(),
        );
        $assets = collect($results->items());
        $assetIds = array_values($assets->pluck('id')->map(static fn (mixed $id): int => (int) $id)->all());
        $evidence = $this->evidence(
            $assetIds,
            $job,
            assets: $assets,
            requireActivationClearance: $this->isPostActivation($job),
        );

        $data = $assets
            ->map(fn (OperationalAsset $asset): array => $this->assess($asset, $job, $evidence))
            ->sortBy([
                ['eligible', 'desc'],
                ['code', 'asc'],
                ['id', 'asc'],
            ])
            ->values()
            ->all();

        $data = array_values($data);

        return CandidatePage::fromPaginator($results, $job, $data);
    }

    /** @return CandidatePage<array<string, mixed>> */
    private function eligiblePage(DispatchJob $job, ListDispatchCandidatesRequest $filters): CandidatePage
    {
        $eligible = [];
        $requireActivationClearance = $this->isPostActivation($job);
        $this->query($filters->type(), $filters->search())->reorder('operational_assets.id')->chunkById(100, function ($assets) use ($job, $requireActivationClearance, &$eligible): void {
            $ids = array_values($assets->pluck('id')->map(static fn (mixed $id): int => (int) $id)->all());
            $evidence = $this->evidence($ids, $job, assets: $assets, requireActivationClearance: $requireActivationClearance);

            foreach ($assets as $asset) {
                $candidate = $this->assess($asset, $job, $evidence);
                if ($candidate['eligible']) {
                    $eligible[] = $candidate;
                }
            }
        }, 'operational_assets.id', 'id');

        usort($eligible, static fn (array $left, array $right): int => [$left['code'], $left['id']] <=> [$right['code'], $right['id']]);

        return CandidatePage::fromEvaluated($eligible, $job, $filters->perPage(), $filters->page());
    }

    /**
     * How many units the picker lists for each requested type, and how many of
     * them it would offer in this window. The dispatch's own units count as free for it.
     * Of the free ones, `not_ready` cannot be sent yet: the picker lists them with
     * something to clear before activation.
     *
     * @return array<string, array{free: int, not_ready: int, total: int}>
     */
    public function availability(DispatchJob $job): array
    {
        $counts = array_fill_keys(ListDispatchCandidatesRequest::assetTypes(), ['free' => 0, 'not_ready' => 0, 'total' => 0]);
        $this->query()->reorder('operational_assets.id')->chunkById(100, function ($assets) use ($job, &$counts): void {
            $ids = array_values($assets->pluck('id')->map(static fn (mixed $id): int => (int) $id)->all());
            $evidence = $this->evidence($ids, $job, assets: $assets, requireActivationClearance: $this->isPostActivation($job), ignoreOwnBookings: true);

            foreach ($assets as $asset) {
                $candidate = $this->assess($asset, $job, $evidence);
                $free = (int) $candidate['eligible'];
                $notReady = $candidate['eligible'] && $candidate['activation_constraints'] !== [] ? 1 : 0;
                foreach (array_keys($counts) as $type) {
                    if (in_array($asset->kind, self::kindsFor($type), true)) {
                        $counts[$type]['total']++;
                        $counts[$type]['free'] += $free;
                        $counts[$type]['not_ready'] += $notReady;
                    }
                }
            }
        }, 'operational_assets.id', 'id');

        return $counts;
    }

    /** @return list<string> the kinds that can fill a requested type */
    private static function kindsFor(string $type): array
    {
        return $type === 'crane' ? ['crane', 'mobile_crane'] : [$type];
    }

    /**
     * Batch the same evidence used by canonical dispatch assignment checks.
     *
     * @param  list<int>  $assetIds
     * @param  iterable<OperationalAsset>|null  $assets  already loaded with their kind, to skip a lookup
     * @param  bool  $ignoreOwnBookings  leave this dispatch's own units out of the overlap check without asking for activation clearance
     * @return array<int, array{maintenance: int, inspections: Collection<int, Inspection>, dvir: DvirInspection|null, defective_dvir: DvirInspection|null, dispatch: Collection<int, DispatchAssetAssignment>, rentals: Collection<int, object>, project_allocations: Collection<int, ProjectAllocation>, preventive_maintenance_due_at: CarbonImmutable|null, activation: bool, require_activation_clearance: bool, permit_issues: list<array{category: string, label: string, state: string, document_id: int|null, expires_at: string|null, days_left: int|null}>, held_reason: string|null}>
     */
    public function evidence(array $assetIds, DispatchJob $job, bool $excludeCurrentJob = false, ?iterable $assets = null, bool $requireActivationClearance = false, bool $ignoreOwnBookings = false): array
    {
        if ($assetIds === []) {
            return [];
        }

        $maintenance = MaintenanceWorkOrder::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->where('dispatch_blocking', true)
            ->whereNull('released_at')
            ->get(['operational_asset_id'])
            ->groupBy('operational_asset_id');
        $inspections = Inspection::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->get(['id', 'operational_asset_id', 'result', 'completed_at'])
            ->groupBy('operational_asset_id');
        $dvirs = DvirInspection::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->whereNotNull('completed_at')
            ->orderByDesc('completed_at')
            ->orderByDesc('id')
            ->get(['id', 'operational_asset_id', 'has_defects', 'critical_defects_count', 'completed_at'])
            ->groupBy('operational_asset_id');

        $dispatch = DispatchAssetAssignment::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->where(function (Builder $query): void {
                $query->whereNull('active_until')->orWhere('active_until', '>', now());
            })
            ->when($excludeCurrentJob || $ignoreOwnBookings, fn (Builder $query): Builder => $query->where('dispatch_job_id', '<>', $job->id))
            ->whereHas('job', function (Builder $query) use ($job): void {
                $query->whereNotIn('status', [
                    DispatchStatus::Completed->value,
                    DispatchStatus::Cancelled->value,
                ]);

                if ($job->scheduled_start === null || $job->scheduled_end === null) {
                    return;
                }

                $query->where(function (Builder $window) use ($job): void {
                    $window->whereNull('scheduled_start')
                        ->orWhereNull('scheduled_end')
                        ->orWhere(function (Builder $complete) use ($job): void {
                            $complete->where('scheduled_start', '<', $job->scheduled_end)
                                ->where('scheduled_end', '>', $job->scheduled_start);
                        });
                });
            })
            ->with('job:id,reference,status,scheduled_start,scheduled_end')
            ->orderBy('id')
            ->get(['id', 'dispatch_job_id', 'operational_asset_id']);

        $scheduledEnd = $job->scheduled_end;
        $windowEndDate = $scheduledEnd === null
            ? null
            : ($scheduledEnd->isStartOfDay() ? $scheduledEnd->toDateString() : $scheduledEnd->addDay()->toDateString());
        $windowStartDate = $job->scheduled_start?->toDateString();
        $rentals = RentalReservationItem::query()
            ->join('rental_reservations', 'rental_reservations.id', '=', 'rental_reservation_items.rental_reservation_id')
            ->whereIn('rental_reservation_items.operational_asset_id', $assetIds)
            ->whereNull('rental_reservations.deleted_at')
            ->whereIn('rental_reservations.status', [
                RentalReservationStatus::Requested->value,
                RentalReservationStatus::Reserved->value,
                RentalReservationStatus::CheckedOut->value,
            ])
            ->where(function ($excludeSelf) use ($job): void {
                $excludeSelf->whereNull('rental_reservations.dispatch_job_id')
                    ->orWhere('rental_reservations.dispatch_job_id', '<>', $job->id);
            })
            ->when(
                $job->source_type === 'rental_reservation' && $job->source_id !== null,
                fn ($query) => $query->where('rental_reservations.id', '<>', (int) $job->source_id),
            )
            ->when($windowStartDate !== null && $windowEndDate !== null, fn ($query) => $query
                ->whereDate('rental_reservations.start_date', '<', $windowEndDate)
                ->whereDate('rental_reservations.end_date', '>=', $windowStartDate))
            ->get([
                'rental_reservation_items.operational_asset_id',
                'rental_reservations.id as reservation_id',
                'rental_reservations.reference',
                'rental_reservations.start_date',
                'rental_reservations.end_date',
            ])
            ->groupBy('operational_asset_id');

        $allocationTable = (new ProjectAllocation)->getTable();
        $shiftTable = (new ProjectShift)->getTable();
        $projectAllocations = ProjectAllocation::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->when(
                $job->scheduled_start !== null && $job->scheduled_end !== null,
                fn (Builder $query): Builder => $query
                    ->where('starts_at', '<', $job->scheduled_end)
                    ->where('ends_at', '>', $job->scheduled_start),
                fn (Builder $query): Builder => $query->where('ends_at', '>', now()),
            )
            ->whereNot(function (Builder $query) use ($job, $allocationTable, $shiftTable): void {
                $query->where('kind', 'reservation')
                    ->whereExists(function ($sub) use ($job, $allocationTable, $shiftTable): void {
                        $sub->selectRaw('1')
                            ->from($shiftTable)
                            ->whereColumn("{$shiftTable}.project_phase_id", "{$allocationTable}.project_phase_id")
                            ->where("{$shiftTable}.dispatch_job_id", $job->id);
                    });
            })
            ->get(['id', 'project_phase_id', 'operational_asset_id', 'kind'])
            ->groupBy('operational_asset_id');

        $maintenanceDue = $this->preventiveMaintenance->dueBeforeForAssets($assetIds, $job->scheduled_end);
        $assets = collect($assets ?? OperationalAsset::query()->whereKey($assetIds)->get(['id', 'code', 'kind', 'status']));
        $permitIssues = $this->permits->blockingIssuesForAssets($assets, $job->scheduled_end);
        $heldReasons = $this->currentUse->reasons($assets, $job);

        return collect($assetIds)->mapWithKeys(fn (int $assetId): array => [$assetId => [
            'maintenance' => $maintenance->get($assetId, collect())->count(),
            'inspections' => $inspections->get($assetId, collect()),
            'dvir' => $dvirs->get($assetId, collect())->first(),
            // A later clean DVIR does not clear an earlier defect; only a workshop inspection does.
            'defective_dvir' => $dvirs->get($assetId, collect())
                ->first(static fn (DvirInspection $dvir): bool => $dvir->has_defects || $dvir->critical_defects_count > 0),
            'dispatch' => $dispatch->where('operational_asset_id', $assetId)->values(),
            'rentals' => $rentals->get($assetId, collect()),
            'project_allocations' => $projectAllocations->get($assetId, collect()),
            'preventive_maintenance_due_at' => $maintenanceDue[$assetId] ?? null,
            'activation' => $excludeCurrentJob,
            'require_activation_clearance' => $excludeCurrentJob || $requireActivationClearance,
            'permit_issues' => $permitIssues[$assetId] ?? [],
            'held_reason' => $heldReasons[$assetId] ?? null,
        ]])->all();
    }

    /** @return Builder<OperationalAsset> */
    private function query(?string $type = null, ?string $search = null): Builder
    {
        return OperationalAsset::query()
            ->select(['operational_assets.id', 'operational_assets.code', 'operational_assets.name', 'operational_assets.kind', 'operational_assets.subtype', 'operational_assets.rated_capacity', 'operational_assets.capacity_unit', 'operational_assets.status'])
            ->whereIn('operational_assets.kind', ListDispatchCandidatesRequest::assetTypes())
            ->when($type !== null, fn (Builder $query): Builder => $query->whereIn('operational_assets.kind', self::kindsFor((string) $type)))
            ->when($search !== null, function (Builder $query) use ($search): void {
                $query->where(function (Builder $searchQuery) use ($search): void {
                    $pattern = LikePattern::contains($search);
                    $searchQuery->whereRaw("LOWER(operational_assets.code) LIKE ? ESCAPE '!'", [$pattern])
                        ->orWhereRaw("LOWER(operational_assets.name) LIKE ? ESCAPE '!'", [$pattern]);
                });
            })
            ->orderBy('operational_assets.code')
            ->orderBy('operational_assets.id');
    }

    /**
     * @param  array<int, array{maintenance: int, inspections: Collection<int, Inspection>, dvir: DvirInspection|null, defective_dvir: DvirInspection|null, dispatch: Collection<int, DispatchAssetAssignment>, rentals: Collection<int, object>, project_allocations?: Collection<int, ProjectAllocation>, preventive_maintenance_due_at: CarbonImmutable|null, activation: bool, require_activation_clearance?: bool, permit_issues: list<array{category: string, label: string, state: string, document_id: int|null, expires_at: string|null, days_left: int|null}>, held_reason: string|null}>  $evidence
     * @return array{id: int, code: string, name: string, subtype: string|null, capacity: string|null, assignment_type: string, assignment_label: string, eligible: bool, reasons: list<string>, activation_constraints: list<string>, readiness: array{value: string, label: string}, blocking_maintenance_count: int, schedule_conflicts: list<array{id: int, reference: string, scheduled_start: string|null, scheduled_end: string|null}>, already_assigned: bool}
     */
    public function assess(OperationalAsset $asset, DispatchJob $job, array $evidence): array
    {
        $facts = $evidence[(int) $asset->id] ?? [
            'maintenance' => 0,
            'inspections' => collect(),
            'dvir' => null,
            'defective_dvir' => null,
            'dispatch' => collect(),
            'rentals' => collect(),
            'project_allocations' => collect(),
            'preventive_maintenance_due_at' => null,
            'activation' => false,
            'require_activation_clearance' => false,
            'permit_issues' => [],
            'held_reason' => null,
        ];
        $reasons = [];
        $conflicts = [];
        $requiresClearance = $facts['activation'] || ($facts['require_activation_clearance'] ?? false);

        if (! $asset->status->dispatchable()) {
            $reasons[] = $facts['held_reason'] ?? 'Out of service.';
        }
        if ($facts['maintenance'] > 0) {
            $reasons[] = $facts['maintenance'] === 1
                ? 'One open maintenance item blocks dispatch.'
                : "{$facts['maintenance']} open maintenance items block dispatch.";
        }

        // Planning only refuses recorded unsafe evidence; activation also needs a passing
        // workshop inspection, the same rule DispatchResourceEligibility enforces.
        if ($requiresClearance) {
            if ($this->inspectionReadiness->lacksPassingClearance($facts['inspections'], $facts['dvir'], $facts['defective_dvir'])) {
                $reasons[] = 'A completed passing workshop inspection is required before activation; a later defect removes clearance.';
            }
        } elseif ($this->inspectionReadiness->hasUnsafeEvidence($facts['inspections'], $facts['dvir'], $facts['defective_dvir'])) {
            $reasons[] = 'Recorded failed inspection or DVIR defects must be cleared before assignment.';
        }

        foreach ($facts['dispatch'] as $assignment) {
            $assignedJob = $assignment->job;
            $alreadyAssigned = (int) $assignedJob->id === (int) $job->id;
            $conflicts[] = [
                'id' => (int) $assignedJob->id,
                'reference' => $assignedJob->reference,
                'scheduled_start' => $assignedJob->scheduled_start?->toIso8601String(),
                'scheduled_end' => $assignedJob->scheduled_end?->toIso8601String(),
            ];
            $reasons[] = $alreadyAssigned
                ? 'Asset is already assigned to this dispatch.'
                : "Schedule overlaps dispatch {$assignedJob->reference}.";
        }
        foreach ($facts['rentals'] as $rental) {
            $reasons[] = 'The asset is committed to another active rental reservation.';
        }
        foreach ($facts['project_allocations'] ?? collect() as $allocation) {
            $reasons[] = $allocation->kind === 'maintenance'
                ? 'Planned maintenance blocks this asset during the selected window.'
                : 'This asset is reserved for another project phase.';
        }
        foreach ($facts['permit_issues'] as $permit) {
            $reasons[] = match ($permit['state']) {
                'missing' => "{$permit['label']} is missing.",
                'revoked' => "{$permit['label']} was revoked.",
                default => ($permit['days_left'] ?? 0) < 0
                    ? "{$permit['label']} expired {$permit['expires_at']}."
                    : "{$permit['label']} expires {$permit['expires_at']}, before this work ends.",
            };
        }

        $activationConstraints = $this->inspectionReadiness->lacksPassingClearance($facts['inspections'], $facts['dvir'], $facts['defective_dvir'])
            ? ['A passing workshop inspection is still required.']
            : [];
        // Due preventive maintenance warns while planning and blocks activation.
        $maintenanceDueAt = $facts['preventive_maintenance_due_at'];
        if ($maintenanceDueAt !== null && $requiresClearance) {
            $reasons[] = 'Preventive maintenance is due '.$this->preventiveMaintenance->describe($maintenanceDueAt).', before this work ends.';
        } elseif ($maintenanceDueAt !== null) {
            $activationConstraints[] = 'Preventive maintenance is due '.$this->preventiveMaintenance->describe($maintenanceDueAt).'; complete it before activation.';
        }

        return [
            'id' => (int) $asset->getKey(),
            'code' => $asset->code,
            'name' => $asset->name,
            'subtype' => $asset->subtype,
            'crane_type' => CraneTypeCheck::ofAsset($asset->kind, $asset->subtype),
            'capacity' => $asset->rated_capacity !== null
                ? trim(((float) $asset->rated_capacity).' '.$asset->capacity_unit)
                : null,
            'assignment_type' => $asset->kind,
            'assignment_label' => match ($asset->kind) {
                'truck' => 'Truck',
                'vehicle' => 'Vehicle',
                'crane' => 'Crane',
                'mobile_crane' => 'Mobile Crane',
                'tower_crane' => 'Tower Crane',
                'equipment' => 'Equipment',
                default => 'Asset',
            },
            // Every schedule conflict also adds a reason, so no reasons means no conflicts.
            'eligible' => $reasons === [],
            'reasons' => array_values(array_unique($reasons)),
            'activation_constraints' => $activationConstraints,
            'readiness' => [
                'value' => $asset->status->value,
                'label' => $asset->status->label(),
            ],
            'blocking_maintenance_count' => $facts['maintenance'],
            'schedule_conflicts' => $conflicts,
            'already_assigned' => collect($conflicts)->contains(static fn (array $conflict): bool => $conflict['id'] === (int) $job->id),
        ];
    }

    private function isPostActivation(DispatchJob $job): bool
    {
        return $job->status->isPostActivation();
    }
}
