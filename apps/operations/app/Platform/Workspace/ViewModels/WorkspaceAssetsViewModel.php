<?php

namespace App\Platform\Workspace\ViewModels;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fleet\Models\AssetDocument;
use App\Modules\Fleet\Services\AssetPermitCompliance;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Modules\HoursOfService\Queries\CalculateHosClocksQuery;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\NonDispatchableAssetFilter;
use App\Shared\Assets\Enums\AssetCategory;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\AssetInspectionReadiness;
use App\Shared\Assets\Support\RepairRecord;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

final class WorkspaceAssetsViewModel
{
    /**
     * @param  Collection<int, OperationalAsset>  $assets
     * @return Collection<int, OperationalAsset>
     */
    public static function loadDispatchOccupancies(Collection $assets): Collection
    {
        $assetIds = $assets
            ->map(static fn (OperationalAsset $asset): int|string => $asset->getKey())
            ->all();
        $dispatchOccupancies = self::dispatchOccupancies($assetIds);

        return $assets->each(static function (OperationalAsset $asset) use ($dispatchOccupancies): void {
            $asset->setAttribute('dispatch_occupancy', $dispatchOccupancies[(int) $asset->getKey()] ?? null);
        });
    }

    /**
     * @param  Collection<int, OperationalAsset>  $assets
     * @return array<int, array<string, mixed>>
     */
    public static function assets(Collection $assets, ?User $actor = null): array
    {
        $resolvedActor = $actor ?? auth()->user();
        $resolvedActor = $resolvedActor instanceof User ? $resolvedActor : null;
        $assetIds = $assets
            ->map(static fn (OperationalAsset $asset): string => (string) $asset->getKey())
            ->values();
        $relationLoaded = $assets->first()?->relationLoaded('latestStatusChange') ?? false;
        $latestStatusChanges = $relationLoaded
            ? $assets->mapWithKeys(static fn (OperationalAsset $asset): array => [
                (string) $asset->getKey() => $asset->latestStatusChange,
            ])
            : ($assetIds->isEmpty()
                ? collect()
                : AuditEvent::query()
                    ->with('actor:id,name')
                    ->where('subject_type', (new OperationalAsset)->getMorphClass())
                    ->where('action', 'asset.status_updated')
                    ->whereIn('subject_id', $assetIds->all())
                    ->latest('occurred_at')
                    ->get()
                    ->groupBy('subject_id')
                    ->map(static fn (Collection $events): ?AuditEvent => $events->first()));

        $inspectionReadiness = app(AssetInspectionReadiness::class);
        $permitComplianceService = app(AssetPermitCompliance::class);
        $preventiveMaintenance = app(AssetPreventiveMaintenance::class);
        $now = CarbonImmutable::now();
        $pmDueByAsset = [];
        $missingPmAssetIds = [];
        foreach ($assets as $asset) {
            $attributes = $asset->getAttributes();
            if (! array_key_exists('latest_pm_due_at', $attributes)) {
                $missingPmAssetIds[] = (int) $asset->getKey();

                continue;
            }
            $rawDueAt = $attributes['latest_pm_due_at'];
            if ($rawDueAt !== null && $rawDueAt !== '') {
                $pmDueByAsset[(int) $asset->getKey()] = $rawDueAt instanceof CarbonInterface
                    ? CarbonImmutable::instance($rawDueAt)
                    : CarbonImmutable::parse((string) $rawDueAt);
            }
        }
        $pmDueByAsset += $preventiveMaintenance->latestDueForAssets($missingPmAssetIds);
        $hosClocksQuery = app(CalculateHosClocksQuery::class);
        $defectiveDvirs = self::latestDefectiveDvirs($assets);
        $repairedOrders = self::repairedBlockingOrders($assets);
        $repairsRecordedAt = self::repairsRecordedAt($assets);
        // Callers that skip documents still need the permit block in readiness.
        $unloadedPermitBlocks = array_filter($permitComplianceService->blockingIssuesForAssets(
            $assets->reject(static fn (OperationalAsset $asset): bool => $asset->relationLoaded('documents')),
        ));

        return $assets->map(static function (OperationalAsset $asset) use ($defectiveDvirs, $repairedOrders, $repairsRecordedAt, $unloadedPermitBlocks, $latestStatusChanges, $inspectionReadiness, $permitComplianceService, $preventiveMaintenance, $pmDueByAsset, $now, $hosClocksQuery, $resolvedActor): array {
            $blockingCount = (int) $asset->getAttribute('blocking_work_orders_count');
            $inspectionsCount = $asset->getAttribute('inspections_count');
            $dvirInspectionsCount = $asset->getAttribute('dvir_inspections_count');
            $maintenanceWorkOrdersCount = $asset->getAttribute('maintenance_work_orders_count');
            $documentsCount = $asset->getAttribute('documents_count');
            $inspectionsCount = is_numeric($inspectionsCount) ? (int) $inspectionsCount : null;
            $dvirInspectionsCount = is_numeric($dvirInspectionsCount) ? (int) $dvirInspectionsCount : null;
            $maintenanceWorkOrdersCount = is_numeric($maintenanceWorkOrdersCount) ? (int) $maintenanceWorkOrdersCount : null;
            $documentsCount = is_numeric($documentsCount) ? (int) $documentsCount : null;
            $inspections = $asset->relationLoaded('inspections') ? $asset->inspections : collect();
            $maintenanceOrders = $asset->relationLoaded('maintenanceWorkOrders') ? $asset->maintenanceWorkOrders : collect();
            $latestDvir = $asset->relationLoaded('latestDvirInspection')
                ? $asset->latestDvirInspection
                : ($asset->relationLoaded('dvirInspections')
                    ? $asset->dvirInspections
                        ->sortByDesc(static fn (DvirInspection $dvir): array => [$dvir->completed_at->getTimestamp(), (int) $dvir->id])
                        ->first()
                    : null);
            $inspectionBlocked = $inspectionReadiness->lacksPassingClearance($inspections, $latestDvir, $defectiveDvirs->get((int) $asset->getKey()));
            $permitCompliance = $asset->relationLoaded('documents')
                ? $permitComplianceService->summary($asset, $asset->documents)
                : null;
            $permitIssues = $permitCompliance === null
                ? ($unloadedPermitBlocks[(int) $asset->getKey()] ?? [])
                : array_values(array_filter($permitCompliance['items'], static fn (array $item): bool => $item['blocks_dispatch']));
            $permitBlocked = $permitIssues !== [];
            $pmDueAt = $pmDueByAsset[(int) $asset->getKey()] ?? null;
            $pmOverdue = $pmDueAt !== null && $pmDueAt->lt($now);
            $isDispatchable = $asset->status->dispatchable() && $blockingCount === 0 && ! $inspectionBlocked && ! $permitBlocked && ! $pmOverdue;
            $dispatchabilityBlockers = [];
            if ($blockingCount > 0) {
                $dispatchabilityBlockers[] = [
                    'code' => 'maintenance',
                    'label' => 'Dispatch-blocking maintenance is open',
                    'detail' => "{$blockingCount} open maintenance order(s) block dispatch.",
                    'reason' => $blockingCount === 1 ? '1 open blocking work order' : "{$blockingCount} open blocking work orders",
                ];
            }
            if ($inspectionBlocked) {
                $dispatchabilityBlockers[] = [
                    'code' => 'inspection',
                    'label' => 'Workshop inspection required before activation',
                    'detail' => 'A completed passing workshop inspection is required before activation; a later failed inspection or defective DVIR removes clearance.',
                    'reason' => 'workshop inspection required',
                ];
            }
            if ($permitBlocked) {
                $dispatchabilityBlockers[] = [
                    'code' => 'permit',
                    'label' => 'Required permit is not valid',
                    'detail' => 'Renew or upload the permit in Permits and compliance before dispatch.',
                    'reason' => self::permitReason($permitIssues),
                ];
            }
            if ($pmOverdue) {
                $dispatchabilityBlockers[] = [
                    'code' => 'preventive_maintenance',
                    'label' => 'Preventive maintenance is overdue',
                    'detail' => "Preventive maintenance was due {$preventiveMaintenance->describe($pmDueAt)}. ".($maintenanceOrders->contains(static fn (MaintenanceWorkOrder $order): bool => $order->released_at === null)
                        ? 'Complete and release maintenance before dispatch.'
                        : 'Open a maintenance work order, then complete and release it with the next due date.'),
                    'reason' => 'preventive maintenance overdue',
                ];
            }
            // Last, so the cause behind a held status is named first.
            if (! $asset->status->dispatchable()) {
                $dispatchabilityBlockers[] = [
                    'code' => 'status',
                    'label' => 'Operational status prevents dispatch',
                    'detail' => "Current status is {$asset->status->label()}.",
                    'reason' => match ($asset->status) {
                        AssetStatus::Assigned, AssetStatus::Working => 'in use ('.strtolower($asset->status->label()).')',
                        AssetStatus::Unavailable => 'marked unavailable',
                        default => strtolower($asset->status->label()),
                    },
                ];
            }

            $statusChange = $latestStatusChanges->get((string) $asset->getKey())
                ?? $latestStatusChanges->get($asset->getKey());

            // The operator who linked the unit first: their shift usually
            // started before the link, so it does not name the unit itself.
            $openUnitLink = $asset->relationLoaded('openUnitLink') ? $asset->openUnitLink : null;
            $openUnitLinkData = $openUnitLink === null ? null : [
                'id' => (int) $openUnitLink->id,
                'user_id' => (int) $openUnitLink->user_id,
                'operator_name' => $openUnitLink->relationLoaded('user') ? $openUnitLink->user->name : null,
                'dispatch_job_id' => $openUnitLink->dispatch_job_id !== null ? (int) $openUnitLink->dispatch_job_id : null,
                'linked_at' => $openUnitLink->linked_at->toIso8601String(),
            ];
            $linkShift = $openUnitLink?->activeShift;
            $activeShift = $linkShift
                ?? ($asset->relationLoaded('activeOperatorShift') ? $asset->activeOperatorShift : null);
            $activeOperator = null;
            $hosData = null;
            if ($activeShift !== null) {
                $hosData = $hosClocksQuery->activeShiftSummary($activeShift);

                $activeOperator = [
                    'id' => (int) $activeShift->user->id,
                    'name' => $activeShift->user->name,
                    'avatar' => null,
                    'shift_started_at' => $hosData['started_at'],
                    'shift_duration_minutes' => $hosData['shift_elapsed_minutes'],
                    'hours_elapsed' => $hosData['hours_elapsed'],
                    // Tracking freshness comes from the tracking projection passed
                    // to the web surface, never from a duty-log timestamp.
                    'telemetry_status' => 'offline',
                ];
            }

            $dvirData = null;
            if ($latestDvir !== null) {
                $criticalCount = (int) $latestDvir->critical_defects_count;
                $dvirStatus = match (true) {
                    $criticalCount > 0 => 'critical_defect',
                    (bool) $latestDvir->has_defects => 'defect_flagged',
                    default => 'passed',
                };
                $photos = $latestDvir->relationLoaded('photos')
                    ? $latestDvir->photos->map(static fn ($p): array => [
                        'id' => (int) $p->id,
                        'angle' => $p->angle,
                        'url' => $p->url,
                        'file_name' => $p->file_name ?? "{$p->angle}.jpg",
                    ])->values()->all()
                    : [];
                $dvirData = [
                    'id' => (int) $latestDvir->id,
                    'inspection_type' => $latestDvir->inspection_type->value,
                    'type' => $latestDvir->inspection_type->value,
                    'status' => $dvirStatus,
                    'has_defects' => (bool) $latestDvir->has_defects,
                    'critical_defects_count' => $criticalCount,
                    'completed_at' => $latestDvir->completed_at->toIso8601String(),
                    'received_at' => $latestDvir->created_at->toIso8601String(),
                    'inspector_name' => $latestDvir->inspector_name,
                    'photos' => $photos,
                ];
            }

            $rawDvirInspections = $asset->relationLoaded('dvirInspections')
                ? $asset->dvirInspections
                : ($latestDvir !== null ? collect([$latestDvir]) : collect());

            $dvirInspections = $rawDvirInspections->map(static function (DvirInspection $dvir): array {
                $critCount = (int) $dvir->critical_defects_count;
                $status = match (true) {
                    $critCount > 0 => 'critical_defect',
                    (bool) $dvir->has_defects => 'defect_flagged',
                    default => 'passed',
                };
                $dvirPhotos = $dvir->relationLoaded('photos')
                    ? $dvir->photos->map(static fn ($p): array => [
                        'id' => (int) $p->id,
                        'angle' => $p->angle,
                        'url' => $p->url,
                        'file_name' => $p->file_name ?? "{$p->angle}.jpg",
                        'is_defect_photo' => str_starts_with($p->angle, 'defect') || (bool) ($p->is_defect_photo ?? false),
                    ])->values()->all()
                    : [];

                $defects = $dvir->relationLoaded('checks')
                    ? $dvir->checks
                        ->filter(static fn ($c): bool => $c->status->isDefect())
                        ->map(static fn ($c): array => [
                            'id' => (int) $c->id,
                            'category' => $c->category,
                            'label' => $c->label,
                            'status' => $c->status->value,
                            'notes' => $c->notes,
                        ])->values()->all()
                    : [];

                return [
                    'id' => (int) $dvir->id,
                    'reference' => $dvir->reference,
                    'inspection_type' => $dvir->inspection_type->value,
                    'type' => $dvir->inspection_type->value,
                    'status' => $status,
                    'has_defects' => (bool) $dvir->has_defects,
                    'critical_defects_count' => $critCount,
                    'completed_at' => $dvir->completed_at->toIso8601String(),
                    'received_at' => $dvir->created_at->toIso8601String(),
                    'inspector_name' => $dvir->inspector_name,
                    'starting_odometer_km' => $dvir->starting_odometer_km !== null ? (float) $dvir->starting_odometer_km : null,
                    'ending_odometer_km' => $dvir->ending_odometer_km !== null ? (float) $dvir->ending_odometer_km : null,
                    'engine_hours' => $dvir->engine_hours !== null ? (float) $dvir->engine_hours : null,
                    'remarks' => $dvir->remarks,
                    'signature_captured' => (bool) $dvir->signature_captured,
                    'photos' => $dvirPhotos,
                    'defects' => $defects,
                ];
            })->values()->all();

            $blockingOrder = $asset->relationLoaded('activeBlockingWorkOrder')
                ? $asset->activeBlockingWorkOrder
                : ($asset->relationLoaded('maintenanceWorkOrders')
                    ? $asset->maintenanceWorkOrders->first(fn ($o) => (bool) $o->dispatch_blocking && $o->released_at === null)
                    : null);
            $isUnavailable = $asset->status->value === 'unavailable';
            $isLockedOut = $asset->status->value === 'under_maintenance' || $isUnavailable || $blockingCount > 0 || $blockingOrder !== null;
            $lockoutReason = null;
            if ($isLockedOut) {
                $lockoutReason = $blockingOrder !== null
                    ? $blockingOrder->defect
                    : ($blockingCount > 0
                        ? "Blocked by {$blockingCount} active maintenance order(s)"
                        : ($isUnavailable ? 'Asset unavailable / safety lockdown active' : 'Equipment under maintenance'));
            }
            $isFleet = in_array($asset->kind, ['truck', 'vehicle'], true);
            $canOverride = $resolvedActor instanceof User
                && $resolvedActor->can(($isFleet ? PermissionName::FleetMaintain : PermissionName::EquipmentMaintain)->value);
            $lockoutData = [
                'is_locked_out' => $isLockedOut,
                'is_unavailable' => $isUnavailable,
                'lockout_reason' => $lockoutReason,
                'critical_defects_count' => $latestDvir !== null ? (int) $latestDvir->critical_defects_count : 0,
                'can_override' => $canOverride,
                'blocking_work_order_id' => $blockingOrder?->id,
            ];
            $assetCategory = AssetCategory::fromAsset($asset->kind, $asset->subtype);

            return [
                'id' => (int) $asset->getKey(),
                'code' => $asset->code,
                'name' => $asset->name,
                'kind' => $asset->kind,
                'subtype' => $asset->subtype,
                'category' => $assetCategory->value,
                'category_label' => $assetCategory->label(),
                'registration_number' => $asset->registration_number,
                'serial_number' => $asset->serial_number,
                'purchase_date' => $asset->purchase_date?->toDateString(),
                'manufacturer' => $asset->manufacturer,
                'model' => $asset->model,
                'rated_capacity' => $asset->rated_capacity,
                'capacity_unit' => $asset->capacity_unit,
                'meter_type' => $asset->meter_type,
                'meter_value' => $asset->meter_value,
                'location' => $asset->location,
                'specifications' => $asset->specifications ?? [],
                'status' => [
                    'value' => $asset->status->value,
                    'label' => $asset->status->label(),
                ],
                'blocking_work_orders_count' => $blockingCount,
                'dispatch_occupancy' => $asset->getAttribute('dispatch_occupancy'),
                'is_dispatchable' => $isDispatchable,
                'dispatchability' => [
                    'is_dispatchable' => $isDispatchable,
                    'blockers' => $dispatchabilityBlockers,
                ],
                'inspections_count' => $inspectionsCount,
                'dvir_inspections_count' => $dvirInspectionsCount,
                'maintenance_work_orders_count' => $maintenanceWorkOrdersCount,
                'documents_count' => $documentsCount,
                'next_pm_due_at' => $pmDueAt?->toIso8601String(),
                'next_pm_state' => AssetPreventiveMaintenance::state($pmDueAt, $now),
                'permit_compliance' => $permitCompliance,
                'latest_status_change' => $statusChange instanceof AuditEvent ? [
                    'from_status' => is_array($statusChange->before) ? ($statusChange->before['status'] ?? null) : null,
                    'to_status' => is_array($statusChange->after) ? ($statusChange->after['status'] ?? null) : null,
                    'reason' => $statusChange->reason,
                    'occurred_at' => $statusChange->occurred_at?->toIso8601String(),
                    'actor' => $statusChange->actor === null ? null : [
                        'id' => (int) $statusChange->actor->getKey(),
                        'name' => $statusChange->actor->name,
                    ],
                ] : null,
                'active_operator' => $activeOperator,
                'open_unit_link' => $openUnitLinkData,
                'hos' => $hosData,
                'latest_dvir' => $dvirData,
                'latest_defective_dvir_at' => $defectiveDvirs->get((int) $asset->getKey())?->completed_at->toIso8601String(),
                'dvir_inspections' => $dvirInspections,
                'lockout' => $lockoutData,
                'inspections' => $inspections->map(static fn ($inspection): array => [
                    'id' => (int) $inspection->getKey(),
                    'type' => $inspection->type,
                    'result' => $inspection->result,
                    'checklist' => $inspection->checklist ?? [],
                    'findings' => $inspection->findings,
                    'completed_at' => $inspection->completed_at?->toIso8601String(),
                    'technician_name' => $inspection->relationLoaded('technician') ? $inspection->technician?->name : null,
                ])->values()->all(),
                'maintenance_work_orders' => $maintenanceOrders->map(static fn ($order): array => [
                    'id' => (int) $order->getKey(),
                    'defect' => $order->defect,
                    'status' => $order->status,
                    'created_at' => $order->created_at?->toIso8601String(),
                    'dispatch_blocking' => (bool) $order->dispatch_blocking,
                    'scheduled_at' => $order->scheduled_at?->toIso8601String(),
                    'next_due_at' => $order->next_due_at?->toIso8601String(),
                    'completed_at' => $order->completed_at?->toIso8601String(),
                    'repair_recorded_at' => ($repairsRecordedAt[(int) $order->getKey()] ?? null)?->toIso8601String(),
                    'work_performed' => $order->work_performed ?? [],
                    'parts' => $order->parts ?? [],
                    'released_at' => $order->released_at?->toIso8601String(),
                    'remarks' => $order->remarks,
                    'technician_name' => $order->relationLoaded('technician') ? $order->technician?->name : null,
                    'release_verified_by_name' => $order->relationLoaded('releaseVerifier') ? $order->releaseVerifier?->name : null,
                    'release_override_reason' => $order->release_override_reason,
                ])->values()->all(),
                'repaired_blocking_orders' => $repairedOrders[(int) $asset->getKey()] ?? [],
                'documents' => ($asset->relationLoaded('documents') ? $asset->documents : collect())->map(static fn (AssetDocument $doc): array => [
                    'id' => (int) $doc->getKey(),
                    'category' => $doc->category,
                    'category_label' => $doc->categoryLabel(),
                    'document_type' => $doc->document_type,
                    'title' => $doc->title,
                    'document_number' => $doc->document_number,
                    'issuing_authority' => $doc->issuing_authority,
                    'issued_at' => $doc->issued_at?->toDateString(),
                    'expires_at' => $doc->expires_at?->toDateString(),
                    'status' => $doc->status,
                    'validity_status' => $doc->validityStatus(),
                    'is_expired' => $doc->isExpired(),
                    'expires_soon' => $doc->expiresSoon(),
                    'notes' => $doc->notes,
                    'attachment' => $doc->relationLoaded('latestAttachment') && $doc->latestAttachment !== null ? [
                        'id' => (int) $doc->latestAttachment->getKey(),
                        'original_filename' => $doc->latestAttachment->original_filename,
                        'mime_type' => $doc->latestAttachment->mime_type,
                        'size_bytes' => (int) $doc->latestAttachment->size_bytes,
                        'download_url' => "/operations/attachments/{$doc->latestAttachment->getKey()}/download",
                    ] : null,
                ])->values()->all(),
            ];
        })->values()->all();
    }

    /**
     * The newest defective DVIR per asset: a later clean one does not restore
     * workshop clearance (BR-AST-007). Asset queries select the time up front;
     * other callers cost one query for all their assets.
     *
     * @param  Collection<int, OperationalAsset>  $assets
     * @return Collection<int, DvirInspection>
     */
    private static function latestDefectiveDvirs(Collection $assets): Collection
    {
        $unselected = $assets->reject(static fn (OperationalAsset $asset): bool => array_key_exists('latest_defective_dvir_at', $asset->getAttributes()));
        $queried = $unselected->isEmpty()
            ? collect()
            : NonDispatchableAssetFilter::addLatestDefectiveDvirSelect(OperationalAsset::query()->withTrashed())
                ->whereKey($unselected->map(static fn (OperationalAsset $asset): int => (int) $asset->getKey())->values()->all())
                ->get()
                ->keyBy('id');

        return $assets->mapWithKeys(static function (OperationalAsset $asset) use ($queried): array {
            $completedAt = ($queried->get($asset->getKey()) ?? $asset)->getAttributes()['latest_defective_dvir_at'] ?? null;

            return $completedAt === null
                ? []
                : [(int) $asset->getKey() => new DvirInspection(['has_defects' => true, 'completed_at' => $completedAt])];
        });
    }

    /**
     * Every order a post-repair inspection must confirm, which the ten newest
     * orders on the panel may leave out. One query for all held assets.
     *
     * @param  Collection<int, OperationalAsset>  $assets
     * @return array<int, list<array{id: int, defect: string}>>
     */
    private static function repairedBlockingOrders(Collection $assets): array
    {
        $heldIds = $assets
            ->filter(static fn (OperationalAsset $asset): bool => (int) $asset->getAttribute('blocking_work_orders_count') > 0)
            ->map(static fn (OperationalAsset $asset): int => (int) $asset->getKey())
            ->values()
            ->all();

        if ($heldIds === []) {
            return [];
        }

        $orders = [];
        $rows = MaintenanceWorkOrder::query()->repairedAndBlocking()->whereIn('operational_asset_id', $heldIds)
            ->orderBy('id')->get(['id', 'operational_asset_id', 'defect']);
        foreach ($rows as $order) {
            $orders[$order->operational_asset_id][] = ['id' => $order->id, 'defect' => $order->defect];
        }

        return $orders;
    }

    /**
     * Only orders still waiting for a release need it.
     *
     * @param  Collection<int, OperationalAsset>  $assets
     * @return array<int, Carbon>
     */
    private static function repairsRecordedAt(Collection $assets): array
    {
        return RepairRecord::firstRecordedAt(array_values($assets
            ->filter(static fn (OperationalAsset $asset): bool => $asset->relationLoaded('maintenanceWorkOrders'))
            ->flatMap(static fn (OperationalAsset $asset): Collection => $asset->maintenanceWorkOrders)
            ->filter(static fn (MaintenanceWorkOrder $order): bool => $order->completed_at !== null && $order->released_at === null)
            ->map(static fn (MaintenanceWorkOrder $order): int => (int) $order->id)
            ->all()));
    }

    /** @param  list<array{category: string, label: string, state: string}>  $issues */
    private static function permitReason(array $issues): string
    {
        $short = [
            'registrations' => 'LTO registration',
            'insurance' => 'Insurance',
            'emission_certs' => 'Emission clearance',
            'load_test_certs' => 'Load test certificate',
            'road_permits' => 'Road permit',
        ];
        $first = $issues[0];
        $state = $first['state'] === 'missing' ? 'not recorded' : $first['state'];
        $more = count($issues) > 1 ? ' and '.(count($issues) - 1).' more permit(s)' : '';

        return ($short[$first['category']] ?? $first['label'])." {$state}{$more}";
    }

    /** Of a unit's open jobs, the lowest rank is the one it is on now. */
    public static function occupancyRank(DispatchStatus $status): int
    {
        return match ($status) {
            DispatchStatus::Accepted, DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working => 0,
            DispatchStatus::Dispatched => 1,
            DispatchStatus::Scheduled => 2,
            default => 3,
        };
    }

    /**
     * The asset's fleet status only changes when the asset itself is moved (rental
     * checkout, maintenance), so an "Available" asset can still be committed to
     * dispatch work. Derive that commitment from open dispatch assignments whose
     * job has not finished, preferring live field work over future bookings.
     *
     * @param  array<int, int|string>  $assetIds
     * @return array<int, array<string, mixed>>
     */
    public static function dispatchOccupancies(array $assetIds): array
    {
        if ($assetIds === []) {
            return [];
        }

        $rank = self::occupancyRank(...);
        $now = now();

        return DispatchAssetAssignment::query()
            ->open()
            ->whereIn('operational_asset_id', $assetIds)
            ->whereHas('job', static function ($job) use ($now): void {
                $job->whereNotIn('status', [DispatchStatus::Completed->value, DispatchStatus::Cancelled->value])
                    ->where(static function ($window) use ($now): void {
                        $window->whereNull('scheduled_end')->orWhere('scheduled_end', '>', $now);
                    });
            })
            ->with('job:id,reference,title,status,scheduled_start,scheduled_end')
            ->get(['id', 'dispatch_job_id', 'operational_asset_id'])
            ->groupBy('operational_asset_id')
            ->map(static function (Collection $assignments) use ($rank): array {
                $jobs = $assignments
                    ->map(static fn (DispatchAssetAssignment $assignment): DispatchJob => $assignment->job)
                    ->unique('id')
                    ->sortBy([
                        static fn (DispatchJob $a, DispatchJob $b): int => $rank($a->status) <=> $rank($b->status),
                        static fn (DispatchJob $a, DispatchJob $b): int => ($a->scheduled_start?->getTimestamp() ?? PHP_INT_MAX) <=> ($b->scheduled_start?->getTimestamp() ?? PHP_INT_MAX),
                    ])
                    ->values();
                /** @var DispatchJob $job */
                $job = $jobs->first();
                [$state, $label] = match ($rank($job->status)) {
                    0 => ['on_job', 'On job'],
                    1 => ['dispatched', 'Dispatched'],
                    2 => ['scheduled', 'Scheduled'],
                    default => ['tentative', 'Tentative'],
                };

                return [
                    'state' => $state,
                    'label' => $label,
                    'open_jobs_count' => $jobs->count(),
                    'job' => [
                        'id' => (int) $job->id,
                        'reference' => (string) $job->reference,
                        'title' => $job->title,
                        'status' => [
                            'value' => $job->status->value,
                            'label' => $job->status->label(),
                        ],
                        'scheduled_start' => $job->scheduled_start?->toIso8601String(),
                        'scheduled_end' => $job->scheduled_end?->toIso8601String(),
                    ],
                ];
            })
            ->all();
    }
}
