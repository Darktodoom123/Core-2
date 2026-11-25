<?php

namespace App\Platform\Workspace\ViewModels;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Dispatch\Planning\Services\PlanningAccess;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fleet\Models\AssetDocument;
use App\Modules\Fleet\Services\AssetPermitCompliance;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\StandbyReason;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Queries\CalculateHosClocksQuery;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Modules\Rental\Models\RentalReservation;
use App\Modules\Rental\ViewModels\RentalHandoffViewModel;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Tracking\Data\LatestLocationDto;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Shared\Assets\Enums\AssetCategory;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\AssetInspectionReadiness;
use BackedEnum;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\URL;

final class OperationsWorkspaceViewModel
{
    /**
     * @param  Collection<int, Client>  $clients
     * @return array<int, array<string, mixed>>
     */
    public static function clients(Collection $clients): array
    {
        return $clients->map(static fn (Client $client): array => [
            'id' => (int) $client->getKey(),
            'code' => $client->code,
            'company_name' => $client->company_name,
            'address' => $client->address,
        ])->values()->all();
    }

    /**
     * @param  Collection<int, ServiceRequest>  $requests
     * @return array<int, array<string, mixed>>
     */
    public static function serviceRequests(Collection $requests): array
    {
        return $requests->map(static fn (ServiceRequest $request): array => [
            'id' => (int) $request->getKey(),
            'reference' => $request->reference,
            'client' => [
                'id' => (int) $request->client->getKey(),
                'code' => $request->client->code,
                'company_name' => $request->client->company_name,
            ],
            'project_name' => $request->project_name,
            'service_type' => $request->service_type,
            'location' => $request->location,
            'site_notes' => $request->site_notes,
            'scheduled_date' => $request->scheduled_date?->toIso8601String(),
            'priority' => [
                'value' => $request->priority->value,
                'label' => $request->priority->label(),
            ],
            'status' => [
                'value' => $request->status->value,
                'label' => $request->status->label(),
            ],
            'requirements' => $request->requirements ?? [],
            'dispatch_jobs_count' => (int) $request->getAttribute('dispatch_jobs_count'),
        ])->values()->all();
    }

    /**
     * @param  Collection<int, RentalReservation>  $reservations
     * @return array<int, array<string, mixed>>
     */
    public static function rentalHandoffs(Collection $reservations): array
    {
        return RentalHandoffViewModel::collection($reservations);
    }

    /**
     * @param  Collection<int, DispatchJob>  $jobs
     * @return array<int, array<string, mixed>>
     */
    public static function jobs(Collection $jobs): array
    {
        return $jobs->map(static fn (DispatchJob $job): array => self::job($job))->values()->all();
    }

    /** @return array<string, mixed> */
    public static function job(DispatchJob $job): array
    {
        $projectShift = $job->relationLoaded('projectShift') ? $job->projectShift : null;

        return [
            'id' => (int) $job->getKey(),
            'reference' => $job->reference,
            'client' => $job->client,
            'title' => $job->title,
            'site' => $job->site,
            'site_notes' => $job->site_notes,
            'site_latitude' => $job->site_latitude,
            'site_longitude' => $job->site_longitude,
            'planned_crane_slots' => $job->planned_crane_slots ?? [],
            'source' => self::dispatchSource($job),
            'priority' => [
                'value' => $job->priority->value,
                'label' => $job->priority->label(),
            ],
            'status' => [
                'value' => $job->status->value,
                'label' => $job->status->label(),
            ],
            'scheduled_start' => $job->scheduled_start?->toIso8601String(),
            'scheduled_end' => $job->scheduled_end?->toIso8601String(),
            'completed_at' => $job->completed_at?->toIso8601String(),
            'cancelled_at' => $job->cancelled_at?->toIso8601String(),
            'cancellation_reason' => $job->cancellation_reason,
            'requirements' => $job->requirements ?? [],
            'resource_requirements' => $job->resource_requirements,
            'version' => $job->version,
            'project_coverage_url' => $projectShift === null ? null : '/?view=dispatch&dispatch_tab=project-plans&project='.$projectShift->phase->project_plan_id.'&phase='.$projectShift->project_phase_id.'&crew_week='.$job->scheduled_start?->toDateString(),
            'updated_at' => $job->updated_at?->toIso8601String(),
            'personnel_assignments' => $job->personnelAssignments
                ->map(static function (DispatchPersonnelAssignment $assignment) use ($job): array {
                    return [
                        'id' => (int) $assignment->getKey(),
                        'user_id' => (int) $assignment->user_id,
                        'name' => $assignment->user->name,
                        'type' => $assignment->assignment_type,
                        'response_status' => [
                            'value' => $assignment->response_status->value,
                            'label' => $assignment->response_status->label(),
                        ],
                        'responded_at' => $assignment->responded_at?->toIso8601String(),
                        'response_reason' => $assignment->response_reason,
                        'credential' => self::dispatchAssignmentCredential($assignment, $job),
                    ];
                })->values()->all(),
            'asset_assignments' => $job->assetAssignments
                ->map(static fn (DispatchAssetAssignment $assignment): array => [
                    'id' => (int) $assignment->getKey(),
                    'operational_asset_id' => (int) $assignment->operational_asset_id,
                    'code' => $assignment->asset->code,
                    'name' => $assignment->asset->name,
                    'type' => $assignment->assignment_type,
                    'kind' => $assignment->asset->kind,
                    'subtype' => $assignment->asset->subtype,
                    'capacity' => $assignment->asset->rated_capacity !== null
                        ? trim(((float) $assignment->asset->rated_capacity).' '.$assignment->asset->capacity_unit)
                        : null,
                    'site_latitude' => $assignment->site_latitude !== null ? (float) $assignment->site_latitude : null,
                    'site_longitude' => $assignment->site_longitude !== null ? (float) $assignment->site_longitude : null,
                    'jib_length_meters' => isset($assignment->asset->specifications['jib_length_meters'])
                        ? (int) $assignment->asset->specifications['jib_length_meters']
                        : 60,
                ])->values()->all(),
            'latest_delay' => ($latestDelay = $job->relationLoaded('latestDelay') ? $job->latestDelay : null) !== null ? [
                'id' => (int) $latestDelay->getKey(),
                'context' => [
                    'value' => $latestDelay->context->value,
                    'label' => $latestDelay->context->label(),
                ],
                'reason' => $latestDelay->reason->value,
                'reason_label' => $latestDelay->reason_label ?? $latestDelay->reason->label(),
                'estimated_minutes' => $latestDelay->estimated_minutes,
                'notes' => $latestDelay->notes,
                'reported_at' => $latestDelay->reported_at->toIso8601String(),
                'created_at' => $latestDelay->created_at->toIso8601String(),
                'operational_asset_id' => $latestDelay->operational_asset_id,
                'reporter' => $latestDelay->relationLoaded('reporter') && $latestDelay->reporter !== null ? [
                    'id' => (int) $latestDelay->reporter->id,
                    'name' => $latestDelay->reporter->name,
                ] : null,
                'asset' => $latestDelay->relationLoaded('operationalAsset') && $latestDelay->operationalAsset !== null ? [
                    'id' => (int) $latestDelay->operationalAsset->id,
                    'code' => $latestDelay->operationalAsset->code,
                    'name' => $latestDelay->operationalAsset->name,
                ] : null,
            ] : null,
        ];
    }

    /** @return array{label: string, status: string, expires_at: string|null}|null */
    private static function dispatchAssignmentCredential(DispatchPersonnelAssignment $assignment, DispatchJob $job): ?array
    {
        if (! $assignment->user->relationLoaded('personnelCredentials')) {
            return null;
        }

        $kind = match ($assignment->assignment_type) {
            'driver' => 'driver_license',
            'crane_operator', 'field_foreman', 'foreman', 'lead' => 'operator_certification',
            default => null,
        };
        $label = match ($kind) {
            'driver_license' => 'Driver license',
            'operator_certification' => 'Operator certification',
            default => 'Credential',
        };

        if ($kind === null) {
            return ['label' => 'Credential', 'status' => 'Not required', 'expires_at' => null];
        }

        $credentials = $assignment->user->personnelCredentials->where('kind', $kind);
        $scheduledDate = $job->scheduled_start?->toDateString() ?? now()->toDateString();
        $valid = $credentials->first(static fn (PersonnelCredential $credential): bool => $credential->status === 'active'
            && ($credential->issued_at === null || $credential->issued_at->toDateString() <= $scheduledDate)
            && ($credential->expires_at === null || $credential->expires_at->toDateString() >= $scheduledDate));

        if ($valid instanceof PersonnelCredential) {
            return ['label' => $label, 'status' => 'Valid', 'expires_at' => $valid->expires_at?->toDateString()];
        }

        $latest = $credentials->sortByDesc(static fn (PersonnelCredential $credential): string => $credential->expires_at?->toDateString() ?? '9999-12-31')->first();
        if (! $latest instanceof PersonnelCredential) {
            return ['label' => $label, 'status' => 'Missing', 'expires_at' => null];
        }

        return [
            'label' => $label,
            'status' => $latest->status !== 'active'
                ? 'Inactive'
                : ($latest->issued_at !== null && $latest->issued_at->toDateString() > $scheduledDate
                    ? 'Not yet valid'
                    : 'Expired'),
            'expires_at' => $latest->expires_at?->toDateString(),
        ];
    }

    /** @return array<string, mixed>|null */
    private static function dispatchSource(DispatchJob $job): ?array
    {
        $sourceType = $job->sourceType();
        $source = $job->relationLoaded('source') ? $job->getRelationValue('source') : null;
        $canonicalHandoff = $job->relationLoaded('canonicalHandoff')
            ? $job->getRelationValue('canonicalHandoff')
            : null;

        if ($sourceType === null && $job->service_request_id !== null) {
            $sourceType = DispatchSourceType::ServiceRequest;
            $source ??= $job->relationLoaded('serviceRequest') ? $job->getRelationValue('serviceRequest') : null;
        }

        if ($sourceType === null) {
            $canonicalSourceType = is_object($canonicalHandoff) && method_exists($canonicalHandoff, 'sourceType')
                ? $canonicalHandoff->sourceType()
                : null;

            if ($canonicalSourceType instanceof DispatchSourceType) {
                $sourceType = $canonicalSourceType;
            }
        }

        $reference = $job->source_reference
            ?? ($source?->getAttribute('reference') !== null ? (string) $source->getAttribute('reference') : null)
            ?? self::nullableStringAttribute($canonicalHandoff, 'external_reference')
            ?? self::nullableStringAttribute($canonicalHandoff, 'source_reference');

        if ($sourceType === null && $reference === null) {
            return null;
        }

        $status = $source?->getAttribute('status');
        $statusValue = $status instanceof BackedEnum ? (string) $status->value : null;
        $isManual = $sourceType === DispatchSourceType::Manual;

        return [
            'type' => $sourceType === null ? 'direct' : $sourceType->value,
            'label' => $isManual ? 'Manual source' : ($sourceType === null ? 'Direct dispatch' : $sourceType->label()),
            'reference' => $reference,
            'status' => $statusValue === null ? null : [
                'value' => $statusValue,
                'label' => self::humanizeStatus($statusValue),
            ],
            'fulfillment_mode' => self::nullableStringAttribute($source, 'fulfillment_mode'),
            'location' => self::nullableStringAttribute($source, 'delivery_location'),
            'manual_intake' => $isManual,
            'provenance_indicator' => $isManual ? 'manual_intake' : null,
        ];
    }

    private static function humanizeStatus(string $value): string
    {
        return str($value)->replace('_', ' ')->title()->toString();
    }

    private static function nullableStringAttribute(mixed $model, string $attribute): ?string
    {
        $value = is_object($model) && method_exists($model, 'getAttribute')
            ? $model->getAttribute($attribute)
            : null;

        if ($value instanceof BackedEnum) {
            return (string) $value->value;
        }

        return is_string($value) && trim($value) !== '' ? $value : null;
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
    private static function dispatchOccupancies(array $assetIds): array
    {
        if ($assetIds === []) {
            return [];
        }

        $rank = static fn (DispatchStatus $status): int => match ($status) {
            DispatchStatus::Accepted, DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working => 0,
            DispatchStatus::Dispatched => 1,
            DispatchStatus::Scheduled => 2,
            default => 3,
        };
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
    public static function assets(Collection $assets): array
    {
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
        $hosClocksQuery = app(CalculateHosClocksQuery::class);

        return $assets->map(static function (OperationalAsset $asset) use ($latestStatusChanges, $inspectionReadiness, $permitComplianceService, $hosClocksQuery): array {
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
            $inspectionBlocked = $inspectionReadiness->lacksPassingClearance($inspections, $latestDvir);
            $permitCompliance = $asset->relationLoaded('documents')
                ? $permitComplianceService->summary($asset, $asset->documents)
                : null;
            $permitBlocked = $permitCompliance['blocks_dispatch'] ?? false;
            $isDispatchable = $asset->status->dispatchable() && $blockingCount === 0 && ! $inspectionBlocked && ! $permitBlocked;
            $dispatchabilityBlockers = [];
            if (! $asset->status->dispatchable()) {
                $dispatchabilityBlockers[] = [
                    'code' => 'status',
                    'label' => 'Operational status prevents dispatch',
                    'detail' => "Current status is {$asset->status->label()}.",
                ];
            }
            if ($blockingCount > 0) {
                $dispatchabilityBlockers[] = [
                    'code' => 'maintenance',
                    'label' => 'Dispatch-blocking maintenance is open',
                    'detail' => "{$blockingCount} open maintenance order(s) block dispatch.",
                ];
            }
            if ($inspectionBlocked) {
                $dispatchabilityBlockers[] = [
                    'code' => 'inspection',
                    'label' => 'Workshop inspection required before activation',
                    'detail' => 'A completed passing workshop inspection is required before activation; a later failed inspection or defective DVIR removes clearance.',
                ];
            }
            if ($permitBlocked) {
                $dispatchabilityBlockers[] = [
                    'code' => 'permit',
                    'label' => 'Required permit is not valid',
                    'detail' => 'Renew or upload the permit in Permits and compliance before dispatch.',
                ];
            }

            $statusChange = $latestStatusChanges->get((string) $asset->getKey())
                ?? $latestStatusChanges->get($asset->getKey());

            // The operator who linked the unit first: their shift usually
            // started before the link, so it does not name the unit itself.
            $linkShift = $asset->relationLoaded('openUnitLink')
                ? $asset->openUnitLink?->activeShift
                : null;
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
            $isLockedOut = $asset->status->value === 'under_maintenance' || $blockingCount > 0 || $blockingOrder !== null;
            $lockoutReason = null;
            if ($isLockedOut) {
                $lockoutReason = $blockingOrder !== null
                    ? $blockingOrder->defect
                    : ($blockingCount > 0 ? "Blocked by {$blockingCount} active maintenance order(s)" : 'Equipment under maintenance');
            }
            $lockoutData = [
                'is_locked_out' => $isLockedOut,
                'lockout_reason' => $lockoutReason,
                'critical_defects_count' => $latestDvir !== null ? (int) $latestDvir->critical_defects_count : 0,
                'can_override' => true,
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
                'hos' => $hosData,
                'latest_dvir' => $dvirData,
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
                    'work_performed' => $order->work_performed ?? [],
                    'parts' => $order->parts ?? [],
                    'released_at' => $order->released_at?->toIso8601String(),
                    'remarks' => $order->remarks,
                    'technician_name' => $order->relationLoaded('technician') ? $order->technician?->name : null,
                    'release_verified_by_name' => $order->relationLoaded('releaseVerifier') ? $order->releaseVerifier?->name : null,
                    'release_override_reason' => $order->release_override_reason,
                ])->values()->all(),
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
     * @param  Collection<int, FuelRequest>  $requests
     * @return array<int, array<string, mixed>>
     */
    public static function fuelRequests(Collection $requests): array
    {
        return FuelWorkspaceViewModel::collection($requests);
    }

    /**
     * @param  Collection<int, ApprovalRequest>  $approvals
     * @return array<int, array<string, mixed>>
     */
    public static function approvals(Collection $approvals, User $user): array
    {
        return $approvals->map(static function (ApprovalRequest $approval) use ($user): array {
            $subject = $approval->subject;
            $requestedChanges = $approval->requested_changes ?? [];
            $personnelByUserId = $subject instanceof DispatchJob
                ? $subject->personnelAssignments->keyBy('user_id')
                : collect();
            $personnelById = $subject instanceof DispatchJob
                ? $subject->personnelAssignments->keyBy('id')
                : collect();
            $assetByOperationalAssetId = $subject instanceof DispatchJob
                ? $subject->assetAssignments->keyBy('operational_asset_id')
                : collect();
            $assetById = $subject instanceof DispatchJob
                ? $subject->assetAssignments->keyBy('id')
                : collect();
            $canDecide = Gate::forUser($user)->allows('decide', $approval);

            return [
                'id' => (int) $approval->getKey(),
                'kind' => $approval->kind,
                'status' => [
                    'value' => $approval->status->value,
                    'label' => $approval->status->label(),
                ],
                'subject' => [
                    'id' => $approval->subject_id,
                    'reference' => $subject instanceof DispatchJob
                        ? $subject->reference
                        : class_basename($approval->subject_type).' #'.$approval->subject_id,
                    'title' => $subject instanceof DispatchJob ? $subject->title : null,
                    'site' => $subject instanceof DispatchJob ? $subject->site : null,
                    'site_notes' => $subject instanceof DispatchJob ? $subject->site_notes : null,
                    'scheduled_start' => $subject instanceof DispatchJob ? $subject->scheduled_start?->toIso8601String() : null,
                    'scheduled_end' => $subject instanceof DispatchJob ? $subject->scheduled_end?->toIso8601String() : null,
                    'priority' => $subject instanceof DispatchJob ? [
                        'value' => $subject->priority->value,
                        'label' => $subject->priority->label(),
                    ] : null,
                    'status' => $subject instanceof DispatchJob ? [
                        'value' => $subject->status->value,
                        'label' => $subject->status->label(),
                    ] : null,
                    'version' => $subject instanceof DispatchJob ? $subject->version : null,
                ],
                'requester' => [
                    'id' => $approval->requested_by,
                    'name' => $approval->requester->name,
                ],
                'requested_changes' => [
                    'personnel' => self::approvalPersonnelChanges($requestedChanges, $personnelByUserId),
                    'assets' => self::approvalAssetChanges($requestedChanges, $assetByOperationalAssetId),
                    'ended_personnel' => self::approvalEndedPersonnelChanges($requestedChanges, $personnelById),
                    'ended_assets' => self::approvalEndedAssetChanges($requestedChanges, $assetById),
                ],
                'can_decide' => $canDecide,
                'decision_blocker' => $canDecide
                    ? null
                    : ($approval->requested_by === $user->id
                        ? 'You requested this exceptional work. Another authorized manager must decide it.'
                        : 'Your role cannot decide this approval request.'),
                'created_at' => $approval->created_at?->toIso8601String(),
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, User>  $users
     * @return array<int, array<string, mixed>>
     */
    public static function users(Collection $users): array
    {
        $today = Carbon::now()->startOfDay();

        return $users->map(static function (User $user): array {
            $profile = $user->relationLoaded('personnelProfile') ? $user->personnelProfile : null;
            $credentials = $user->relationLoaded('personnelCredentials') ? $user->personnelCredentials : collect();

            return [
                'id' => (int) $user->getKey(),
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'phone' => $user->phone,
                'is_active' => (bool) $user->is_active,
                'suspended_at' => $user->suspended_at?->toIso8601String(),
                'role' => $user->operationalRole()?->value,
                'role_label' => $user->operationalRole()?->label(),
                'profile' => $profile === null ? null : [
                    'employee_number' => $profile->employee_number,
                    'availability_status' => $profile->availability_status,
                    'emergency_contact_name' => $profile->emergency_contact_name,
                    'emergency_contact_phone' => $profile->emergency_contact_phone,
                ],
                'credentials' => $credentials->map(static function ($cred): array {
                    return [
                        'id' => (int) $cred->id,
                        'kind' => $cred->kind,
                        'credential_number' => $cred->credential_number,
                        'credential_type' => $cred->credential_type,
                        'issuing_authority' => $cred->issuing_authority,
                        'issued_at' => $cred->issued_at?->toDateString(),
                        'expires_at' => $cred->expires_at?->toDateString(),
                        'status' => $cred->status,
                        'validity_status' => $cred->validityStatus(),
                        'is_expired' => $cred->isExpired(),
                        'expires_soon' => $cred->expiresSoon(),
                        'notes' => $cred->notes,
                        'verified_at' => $cred->verified_at?->toIso8601String(),
                        'attachment' => $cred->relationLoaded('latestAttachment') && $cred->latestAttachment !== null ? [
                            'id' => (int) $cred->latestAttachment->getKey(),
                            'original_filename' => $cred->latestAttachment->original_filename,
                            'mime_type' => $cred->latestAttachment->mime_type,
                            'size_bytes' => (int) $cred->latestAttachment->size_bytes,
                            'download_url' => "/operations/attachments/{$cred->latestAttachment->getKey()}/download",
                        ] : null,
                    ];
                })->values()->all(),
            ];
        })->values()->all();
    }

    /**
     * Personnel fields required by dispatch resource discovery. Contact details,
     * employee numbers, and credential identifiers stay out of the browser payload.
     *
     * @param  Collection<int, User>  $users
     * @return array<int, array<string, mixed>>
     */
    public static function dispatchResourceUsers(Collection $users): array
    {
        $userIds = $users->pluck('id')->filter()->map(static fn (mixed $id): int => (int) $id)->values()->all();
        $now = Carbon::now();
        $activeShiftsByUser = $userIds === []
            ? collect()
            : OperatorShift::query()
                ->active()
                ->whereIn('user_id', $userIds)
                ->with(['activeDutyLog'])
                ->latest('started_at')
                ->get()
                ->groupBy('user_id')
                ->map(static fn (Collection $shifts): ?OperatorShift => $shifts->first());

        return $users->map(static function (User $user) use ($activeShiftsByUser, $now): array {
            $profile = $user->relationLoaded('personnelProfile') ? $user->personnelProfile : null;
            $credentials = $user->relationLoaded('personnelCredentials') ? $user->personnelCredentials : collect();
            /** @var OperatorShift|null $activeShift */
            $activeShift = $activeShiftsByUser->get((int) $user->getKey());

            // Non-PII qualification summaries only: never expose credential_number,
            // issuing_authority, notes, attachments, email, phone, or employee_number.
            $credentialSummaries = $credentials
                ->filter(static fn (PersonnelCredential $cred): bool => ! in_array($cred->validityStatus($now), ['superseded', 'revoked'], true))
                ->map(static function (PersonnelCredential $cred) use ($now): array {
                    $label = trim((string) ($cred->credential_type ?? ''));
                    if ($label === '') {
                        $label = match ((string) $cred->kind) {
                            'driver_license' => 'Driver license',
                            'operator_certification' => 'Operator certification',
                            default => ucfirst(str_replace('_', ' ', (string) $cred->kind)),
                        };
                    }

                    return [
                        'kind' => (string) $cred->kind,
                        'label' => $label,
                        'validity_status' => $cred->validityStatus($now),
                        'expires_at' => $cred->expires_at?->toDateString(),
                        'verified' => $cred->verified_at !== null,
                    ];
                })
                ->values()
                ->all();

            $hosSummary = null;
            if ($activeShift instanceof OperatorShift) {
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

                $hosSummary = [
                    'shift_active' => true,
                    'hours_elapsed' => $hoursUsed,
                    'limit_cap_hours' => (int) (DoleOperatingLimit::CAP_MINUTES / 60),
                    'limit_warning_hours' => (int) (DoleOperatingLimit::WARNING_MINUTES / 60),
                    'dole_warning' => $minutesUsed >= DoleOperatingLimit::WARNING_MINUTES,
                    'dole_limit_reached' => $minutesUsed >= DoleOperatingLimit::CAP_MINUTES,
                    'fatigue_status' => $fatigueStatus,
                    'current_duty_status' => $currentDuty->label(),
                ];
            }

            return [
                'id' => (int) $user->getKey(),
                'name' => $user->name,
                'is_active' => (bool) $user->is_active,
                'suspended_at' => $user->suspended_at?->toIso8601String(),
                'role' => $user->operationalRole()?->value,
                'role_label' => $user->operationalRole()?->label(),
                'availability_status' => $profile?->availability_status,
                'has_credentials' => $credentials->isNotEmpty(),
                'credential_summaries' => $credentialSummaries,
                'hos_summary' => $hosSummary,
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, AuditEvent>  $events
     * @return array<int, array<string, mixed>>
     */
    public static function auditEvents(Collection $events): array
    {
        return $events->map(static fn (AuditEvent $event): array => [
            'id' => (int) $event->getKey(),
            'action' => $event->action,
            'actor' => $event->actor === null ? null : [
                'id' => (int) $event->actor->getKey(),
                'name' => $event->actor->name,
            ],
            'occurred_at' => $event->occurred_at?->toIso8601String(),
            'reason' => $event->reason,
            'subject_type' => $event->subject_type,
            'subject_id' => $event->subject_id,
            'before' => $event->before,
            'after' => $event->after,
            'ip_address' => $event->ip_address,
            'request_id' => $event->request_id,
        ])->values()->all();
    }

    /**
     * @param  Collection<int, LatestLocationDto>|Collection<int, LocationUpdate>|Collection<int, mixed>  $locations
     * @return array<int, array<string, mixed>>
     */
    public static function locations(Collection $locations): array
    {
        // Nearest addresses for every unit in one cache query; misses are
        // looked up in the background and arrive on the next refresh.
        $places = app(PlaceNameResolver::class)->describeMany(
            $locations->map(static fn ($location): array => [data_get($location, 'latitude'), data_get($location, 'longitude')]),
        );

        return array_map(
            static fn (array $row): array => $row + ['place' => self::placeFrom($places, $row['latitude'] ?? null, $row['longitude'] ?? null)],
            self::locationRows($locations),
        );
    }

    /**
     * @param  array<string, array<string, mixed>>  $places
     * @return array<string, mixed>|null
     */
    private static function placeFrom(array $places, mixed $latitude, mixed $longitude): ?array
    {
        if (! is_numeric($latitude) || ! is_numeric($longitude)) {
            return null;
        }

        return $places[PlaceNameResolver::key((float) $latitude, (float) $longitude)] ?? null;
    }

    /**
     * @param  Collection<int, LatestLocationDto>|Collection<int, LocationUpdate>|Collection<int, mixed>  $locations
     * @return array<int, array<string, mixed>>
     */
    private static function locationRows(Collection $locations): array
    {
        return $locations->map(static function ($location): array {
            if ($location instanceof LatestLocationDto) {
                return $location->toViewModel();
            }

            return [
                'id' => (int) $location->getKey(),
                'user' => [
                    'id' => (int) $location->user->getKey(),
                    'name' => $location->user->name,
                ],
                'asset' => $location->asset === null ? null : [
                    'id' => (int) $location->asset->getKey(),
                    'code' => $location->asset->code,
                    'name' => $location->asset->name,
                    'kind' => $location->asset->kind,
                    'subtype' => $location->asset->subtype,
                    'category' => AssetCategory::fromAsset($location->asset->kind, $location->asset->subtype)->value,
                    'location' => $location->asset->location,
                ],
                'job' => $location->job === null ? null : [
                    'id' => (int) $location->job->getKey(),
                    'reference' => $location->job->reference,
                    'title' => $location->job->title,
                    'site' => $location->job->site,
                    'latest_delay' => ($latestDelay = $location->job->relationLoaded('latestDelay') ? $location->job->latestDelay : null) !== null ? [
                        'id' => (int) $latestDelay->getKey(),
                        'context' => [
                            'value' => $latestDelay->context->value,
                            'label' => $latestDelay->context->label(),
                        ],
                        'reason' => $latestDelay->reason->value,
                        'reason_label' => $latestDelay->reason_label ?? $latestDelay->reason->label(),
                        'estimated_minutes' => $latestDelay->estimated_minutes,
                        'notes' => $latestDelay->notes,
                        'reported_at' => $latestDelay->reported_at->toIso8601String(),
                        'created_at' => $latestDelay->created_at->toIso8601String(),
                        'operational_asset_id' => $latestDelay->operational_asset_id,
                    ] : null,
                ],
                'latitude' => $location->latitude !== null ? (float) $location->latitude : null,
                'longitude' => $location->longitude !== null ? (float) $location->longitude : null,
                'accuracy_metres' => $location->accuracy_metres !== null ? (float) $location->accuracy_metres : null,
                'speed' => $location->speed !== null ? (float) $location->speed : null,
                'remarks' => $location->remarks,
                'source' => $location->source,
                'sharing_enabled' => (bool) $location->sharing_enabled,
                'captured_at' => $location->captured_at?->toIso8601String(),
                'received_at' => $location->received_at?->toIso8601String(),
                'freshness_status' => $location->freshness_status,
            ];
        })->values()->all();
    }

    /**
     * Unified Penpot Pages 2–4 sidebar navigation.
     *
     * `id` is the workspace section the item opens, so every existing
     * "can this user open section X" check keeps working. `Fleet` unifies
     * vehicles and cranes/equipment under one section with scope tabs;
     * `Reports` unifies Job reports, Asset weekly, Fuel summary, and Exports;
     * `SOS incidents` stays under Records beside Reports for both managers and admins.
     *
     * @return list<array{id: string, key: string, label: string, group: string|null, params: array<string, string>}>
     */
    public static function navigation(User $user): array
    {
        $items = [
            [
                'id' => 'overview',
                'key' => 'overview',
                'label' => 'Today',
                'permissions' => [
                    PermissionName::DispatchViewAll,
                    PermissionName::FleetViewAll,
                    PermissionName::EquipmentViewAll,
                    PermissionName::FuelViewAll,
                    PermissionName::TrackingViewAll,
                    PermissionName::AssignmentsApprove,
                    PermissionName::DispatchApprovePriority,
                    PermissionName::UsersManage,
                    PermissionName::AuditView,
                ],
            ],
            [
                'id' => 'dispatch',
                'key' => 'dispatch',
                'label' => 'Dispatch',
                'group' => 'operations',
                'permissions' => [PermissionName::DispatchViewAll],
            ],
            [
                // People & assets for a day and the coverage plans (FR-DSP-051, FR-PLN-001).
                'id' => 'assign',
                'key' => 'assign',
                'label' => 'Assign',
                'group' => 'operations',
                'permissions' => [PermissionName::AssignmentsCreate],
                'requires' => [PermissionName::DispatchViewAll],
                // Day-to-day assigning is the manager's work; administrators assign from a dispatch.
                'hidden_for' => [RoleName::SystemAdministrator],
            ],
            [
                // Unified Fleet: vehicles, trucks, cranes, and lifting equipment (M3/M4 / BR-AST-001).
                'id' => 'assets',
                'key' => 'fleet',
                'label' => 'Fleet',
                'group' => 'operations',
                'permissions' => [
                    PermissionName::FleetViewAll,
                    PermissionName::EquipmentViewAll,
                ],
            ],
            [
                'id' => 'fuel',
                'key' => 'fuel',
                'label' => 'Fuel',
                'group' => 'operations',
                'permissions' => [PermissionName::FuelViewAll],
            ],
            [
                // Unified Reports hub: Job reports, Asset weekly, Fuel summary, and 7-dataset Exports.
                'id' => 'reports',
                'key' => 'reports',
                'label' => 'Reports',
                'group' => 'records',
                'permissions' => [
                    PermissionName::ReportsViewAll,
                    PermissionName::ReportsViewDispatch,
                    PermissionName::FleetViewAll,
                    PermissionName::EquipmentViewAll,
                ],
                // Field completion and operational reports are for operations; administrators stay out of them.
                'hidden_for' => [RoleName::SystemAdministrator],
            ],
            [
                'id' => 'archive',
                'key' => 'archive',
                'label' => 'Archived dispatches',
                'group' => 'records',
                'permissions' => [PermissionName::ArchiveManage],
            ],
            [
                // Live SOS triage and web-only resolved/cancelled incident history (FR-SOS-002, BR-SOS-006).
                'id' => 'sos',
                'key' => 'sos',
                'label' => 'SOS incidents',
                'group' => 'records',
                'permissions' => [PermissionName::SosView],
            ],
            [
                'id' => 'users',
                'key' => 'users',
                'label' => 'Users & access',
                'group' => 'administration',
                'permissions' => [PermissionName::UsersManage],
            ],
            [
                'id' => 'gpt-recommendations',
                'key' => 'gpt-recommendations',
                'label' => 'AI advice',
                'group' => 'administration',
                'permissions' => [PermissionName::GptConfigure],
            ],
            [
                'id' => 'audit',
                'key' => 'audit',
                'label' => 'Audit trail',
                'group' => 'administration',
                'permissions' => [PermissionName::AuditView],
            ],
        ];

        return array_values(collect($items)
            ->filter(static function (array $item) use ($user): bool {
                if (collect($item['hidden_for'] ?? [])->contains(static fn (RoleName $role): bool => $user->hasRole($role->value))) {
                    return false;
                }

                if (collect($item['requires'] ?? [])->contains(static fn (PermissionName $permission): bool => ! $user->can($permission->value))) {
                    return false;
                }

                return collect($item['permissions'])
                    ->contains(static fn (PermissionName $permission): bool => $user->can($permission->value));
            })
            ->map(static fn (array $item): array => [
                'id' => $item['id'],
                'key' => $item['key'],
                'label' => $item['label'],
                'group' => $item['group'] ?? null,
                'params' => [],
            ])->all());
    }

    /** @return array<string, mixed> */
    public static function capabilities(User $user): array
    {
        return [
            'create_dispatch' => $user->can(PermissionName::DispatchCreate->value),
            'create_client' => $user->can(PermissionName::DispatchCreate->value),
            'create_service_request' => $user->can(PermissionName::DispatchCreate->value),
            'convert_service_request' => $user->can(PermissionName::DispatchCreate->value),
            'create_rental_dispatch' => $user->can(PermissionName::DispatchCreate->value)
                && $user->can(PermissionName::RentalView->value),
            'view_tracking' => $user->can(PermissionName::TrackingViewAll->value),
            'forward_fuel' => $user->can(PermissionName::FuelForward->value),
            'approve_fuel' => $user->can(PermissionName::FuelApprove->value),
            'verify_fuel' => $user->can(PermissionName::FuelVerify->value),
            'decide_approval' => $user->can(PermissionName::AssignmentsApprove->value)
                || $user->can(PermissionName::DispatchApprovePriority->value),
            'update_asset_status' => $user->can(PermissionName::FleetUpdateStatus->value) || $user->can(PermissionName::EquipmentUpdateStatus->value),
            'safety_lockdown_asset' => $user->hasRole(RoleName::SystemAdministrator->value)
                || $user->hasRole(RoleName::OperationsManager->value)
                || $user->can(PermissionName::SystemConfigure->value),
            'inspect_asset' => $user->can(PermissionName::FleetInspect->value) || $user->can(PermissionName::EquipmentInspect->value),
            'maintain_asset' => $user->can(PermissionName::FleetMaintain->value) || $user->can(PermissionName::EquipmentMaintain->value),
            'request_gpt_assistance' => $user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value) || $user->can(PermissionName::GptUseMaintenance->value),
            'view_gpt_governance' => $user->can(PermissionName::GptConfigure->value),
            'proactive_gpt_assistance' => (bool) config('services.openai.proactive_enabled', true),
            'blocker_resolution_enabled' => (bool) config('services.openai.blocker_resolution_enabled', false),
            'edit_project_plan' => PlanningAccess::edit($user),
            'decide_gpt_recommendation' => $user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value),
            'retry_gpt_recommendation' => $user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value),
            'attachment_policy' => [
                'owner_type' => 'job_report',
                'max_bytes' => (int) config('attachments.max_bytes'),
                'max_count' => (int) config('attachments.max_count_per_owner'),
                'accepted_mime_types' => array_keys(config('attachments.mime_extensions', [])),
            ],
            'view_asset_reports' => AssetWeeklyReportBuilder::canView($user),
            'export_reports' => $user->can(PermissionName::ReportsExport->value),
            'manage_notifications' => true,
            'view_archive' => $user->can(PermissionName::ArchiveManage->value),
            'restore_dispatch' => $user->can(PermissionName::ArchiveManage->value),
            'view_sos' => $user->can('sos.view'),
            'respond_sos' => $user->can('sos.respond'),
            'configure_sos' => $user->operationalRole() === RoleName::SystemAdministrator && $user->can(PermissionName::SosConfigure->value),
            'manage_users' => $user->can(PermissionName::UsersManage->value),
            'view_audit' => $user->can(PermissionName::AuditView->value),
        ];
    }

    /**
     * @param  Collection<int, Model>  $incidents
     * @return array<int, array<string, mixed>>
     */
    public static function activeSosIncidents(Collection $incidents, bool $canRespond): array
    {
        return $incidents->map(static function (Model $incident) use ($canRespond): array {
            $reporter = self::sosRelation($incident, 'reporter');
            $acknowledgedBy = self::sosRelation($incident, 'acknowledgedBy');
            $resolvedBy = self::sosRelation($incident, 'resolvedBy');
            $cancelledBy = self::sosRelation($incident, 'cancelledBy');
            $dispatch = self::sosRelation($incident, 'dispatchJob');
            $asset = self::sosRelation($incident, 'operationalAsset');
            $location = self::sosRelation($incident, 'location');

            $status = self::sosEnumValue($incident, 'status');
            $category = self::sosEnumValue($incident, 'category');
            $resolutionCode = $incident->getAttribute('resolution_code');

            return [
                'id' => (string) $incident->getKey(),
                'category' => [
                    'value' => $category,
                    'label' => self::sosEnumLabel($incident, 'category', $category),
                ],
                'status' => [
                    'value' => $status,
                    'label' => self::sosEnumLabel($incident, 'status', $status),
                ],
                'note' => $incident->getAttribute('worker_note'),
                'worker' => self::sosPerson($reporter),
                'received_at' => self::sosDate($incident, 'received_at'),
                'device_activated_at' => self::sosDate($incident, 'device_activated_at'),
                'escalation_due_at' => self::sosDate($incident, 'escalation_due_at'),
                'escalated_at' => self::sosDate($incident, 'escalated_at'),
                'acknowledged_at' => self::sosDate($incident, 'acknowledged_at'),
                'acknowledged_by' => $acknowledgedBy === null ? null : self::sosPerson($acknowledgedBy),
                'resolved_at' => self::sosDate($incident, 'resolved_at'),
                'resolved_by' => $resolvedBy === null ? null : self::sosPerson($resolvedBy),
                'resolution_code' => $resolutionCode,
                'resolution_code_label' => is_string($resolutionCode) && $resolutionCode !== ''
                    ? (SosResolutionCode::tryFrom($resolutionCode)?->label() ?? str_replace('_', ' ', ucfirst($resolutionCode)))
                    : null,
                'resolution_notes' => $incident->getAttribute('resolution_notes'),
                'cancelled_at' => self::sosDate($incident, 'cancelled_at'),
                'cancelled_by' => $cancelledBy === null ? null : self::sosPerson($cancelledBy),
                'cancellation_reason' => $incident->getAttribute('cancellation_reason'),
                'dispatch' => $dispatch === null ? null : [
                    'id' => (int) $dispatch->getKey(),
                    'reference' => (string) $dispatch->getAttribute('reference'),
                    'title' => (string) $dispatch->getAttribute('title'),
                    'site' => $dispatch->getAttribute('site'),
                ],
                'asset' => $asset === null ? null : [
                    'id' => (int) $asset->getKey(),
                    'code' => (string) $asset->getAttribute('code'),
                    'name' => (string) $asset->getAttribute('name'),
                ],
                'location' => $location === null ? self::sosLocation($incident) : self::sosLocation($location),
                'location_pruned_at' => self::sosDate($incident, 'location_pruned_at'),
                'delivery_attempts' => self::sosDeliveryAttempts($incident),
                'can_acknowledge' => $canRespond && in_array($status, ['active', 'escalated'], true),
                'can_resolve' => $canRespond && in_array($status, ['acknowledged', 'escalated'], true),
                'can_cancel' => $canRespond && in_array($status, ['active', 'escalated', 'acknowledged'], true),
            ];
        })->values()->all();
    }

    private static function sosRelation(Model $model, string $relation): ?Model
    {
        if (! $model->relationLoaded($relation)) {
            return null;
        }

        $value = $model->getRelationValue($relation);

        return $value instanceof Model ? $value : null;
    }

    /** @return array{id: int, name: string, phone: mixed} */
    private static function sosPerson(?Model $person): array
    {
        return [
            'id' => $person === null ? 0 : (int) $person->getKey(),
            'name' => $person === null ? 'Unknown worker' : (string) $person->getAttribute('name'),
            'phone' => $person?->getAttribute('phone'),
        ];
    }

    private static function sosEnumValue(Model $model, string $attribute): string
    {
        $value = $model->getAttribute($attribute);

        return $value instanceof BackedEnum ? (string) $value->value : (string) $value;
    }

    private static function sosEnumLabel(Model $model, string $attribute, string $value): string
    {
        $enum = $model->getAttribute($attribute);

        return is_object($enum) && method_exists($enum, 'label')
            ? (string) $enum->label()
            : str_replace('_', ' ', ucfirst($value));
    }

    private static function sosDate(Model $model, string $attribute): ?string
    {
        $value = $model->getAttribute($attribute);

        return $value instanceof CarbonInterface ? $value->toIso8601String() : (is_string($value) ? $value : null);
    }

    /** @return array<string, mixed>|null */
    private static function sosLocation(Model $model): ?array
    {
        $latitude = $model->getAttribute('latitude');
        $longitude = $model->getAttribute('longitude');

        if ($latitude === null || $longitude === null) {
            return null;
        }

        $capturedAt = $model->getAttribute('location_captured_at') ?? $model->getAttribute('captured_at');
        $capturedAt = $capturedAt instanceof CarbonInterface ? $capturedAt->toIso8601String() : (is_string($capturedAt) ? $capturedAt : null);
        $age = $capturedAt === null ? null : (int) abs(now()->diffInSeconds(Carbon::parse($capturedAt)));

        return [
            'latitude' => (float) $latitude,
            'longitude' => (float) $longitude,
            'accuracy_metres' => $model->getAttribute('accuracy_metres') === null ? null : (float) $model->getAttribute('accuracy_metres'),
            'captured_at' => $capturedAt,
            'freshness_status' => $age === null || $age > 1800 ? 'offline' : ($age >= 900 ? 'stale' : ($age > 180 ? 'delayed' : 'fresh')),
            'context' => $model->getAttribute('location_context'),
            'place' => app(PlaceNameResolver::class)->describe($latitude, $longitude),
        ];
    }

    /** @return array<int, array<string, mixed>> */
    private static function sosDeliveryAttempts(Model $incident): array
    {
        if (! $incident->relationLoaded('deliveryAttempts')) {
            return [];
        }

        $attempts = $incident->getRelationValue('deliveryAttempts');

        if (! $attempts instanceof Collection) {
            return [];
        }

        /** @var Collection<int, Model> $attempts */
        return $attempts->map(static fn (Model $attempt): array => [
            'channel' => (string) $attempt->getAttribute('channel'),
            'target' => (string) ($attempt->getAttribute('target_type') ?? 'responder'),
            'status' => self::sosEnumValue($attempt, match (true) {
                $attempt->getAttribute('attempt_status') !== null => 'attempt_status',
                $attempt->getAttribute('status') !== null => 'status',
                default => 'state',
            }),
            'attempted_at' => self::sosDate($attempt, 'attempted_at'),
            'delivered_at' => self::sosDate($attempt, 'delivered_at'),
            'failure_code' => $attempt->getAttribute('failure_code'),
        ])->values()->all();
    }

    /**
     * @param  Collection<int, ReportExport>  $exports
     * @return array<int, array<string, mixed>>
     */
    public static function reportExports(Collection $exports, User $actor): array
    {
        $gate = Gate::forUser($actor);

        return $exports->map(static function (ReportExport $export) use ($gate): array {
            $canDownload = $export->isDownloadable() && $gate->allows('download', $export);

            return [
                'id' => (string) $export->getKey(),
                'export_type' => [
                    'value' => $export->export_type->value,
                    'label' => $export->export_type->label(),
                ],
                'format' => strtoupper($export->format),
                'status' => [
                    'value' => $export->status->value,
                    'label' => $export->status->label(),
                ],
                'filters' => $export->filters,
                'file_size_bytes' => $export->file_size_bytes,
                'row_count' => $export->row_count,
                'error_message' => $export->error_message,
                'expires_at' => $export->expires_at?->toIso8601String(),
                'created_at' => $export->created_at?->toIso8601String(),
                'completed_at' => $export->completed_at?->toIso8601String(),
                'is_downloadable' => $export->isDownloadable(),
                'can_download' => $canDownload,
                'is_expired' => $export->isExpired(),
                'download_url' => $canDownload
                    ? URL::temporarySignedRoute(
                        'operations.exports.download',
                        $export->download_expires_at ?? $export->expires_at ?? now()->addDay(),
                        ['export' => $export->getKey()],
                        absolute: false,
                    )
                    : null,
                'retry_url' => "/operations/reports/exports/{$export->getKey()}/retry",
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, GptRecommendation>  $recommendations
     * @return array<int, array<string, mixed>>
     */
    public static function gptRecommendations(Collection $recommendations): array
    {
        $dispatchMorphClass = (new DispatchJob)->getMorphClass();

        $userIds = [];
        $assetIds = [];

        foreach ($recommendations as $rec) {
            foreach ($rec->recommendation['options'] ?? [] as $option) {
                if (! is_array($option) || ! is_numeric($option['candidate_id'] ?? null)) {
                    continue;
                }
                if (($option['resource_kind'] ?? null) === 'personnel') {
                    $userIds[] = (int) $option['candidate_id'];
                } elseif (($option['resource_kind'] ?? null) === 'asset') {
                    $assetIds[] = (int) $option['candidate_id'];
                }
            }
            $rawPersonnel = is_array($rec->recommendation['proposed_personnel'] ?? null)
                ? $rec->recommendation['proposed_personnel']
                : [];
            foreach ($rawPersonnel as $person) {
                if (is_array($person) && isset($person['user_id'])) {
                    $userIds[] = (int) $person['user_id'];
                } elseif (is_numeric($person) && (int) $person > 0) {
                    $userIds[] = (int) $person;
                }
            }

            $rawAssets = is_array($rec->recommendation['proposed_assets'] ?? null)
                ? $rec->recommendation['proposed_assets']
                : [];
            foreach ($rawAssets as $asset) {
                if (is_array($asset)) {
                    $assetId = $asset['operational_asset_id'] ?? $asset['asset_id'] ?? null;
                    if ($assetId !== null) {
                        $assetIds[] = (int) $assetId;
                    }
                } elseif (is_numeric($asset) && (int) $asset > 0) {
                    $assetIds[] = (int) $asset;
                }
            }
        }

        $users = $userIds !== []
            ? User::query()->whereIn('id', array_unique($userIds))->with('roles:id,name')->get()->keyBy('id')
            : collect();

        $assets = $assetIds !== []
            ? OperationalAsset::query()->withTrashed()->whereIn('id', array_unique($assetIds))->get()->keyBy('id')
            : collect();

        return $recommendations->map(static function (GptRecommendation $rec) use ($dispatchMorphClass, $users, $assets): array {
            $rawPersonnel = is_array($rec->recommendation['proposed_personnel'] ?? null)
                ? $rec->recommendation['proposed_personnel']
                : [];

            $proposedPersonnel = array_values(array_filter(array_map(static function (mixed $person) use ($users): ?array {
                $userId = is_array($person)
                    ? (int) ($person['user_id'] ?? 0)
                    : (is_numeric($person) ? (int) $person : 0);

                if ($userId <= 0) {
                    return null;
                }

                $user = $users->get($userId);

                $userName = $user instanceof User ? $user->name : null;
                $userRole = ($user instanceof User && $user->operationalRole() !== null)
                    ? $user->operationalRole()->value
                    : null;

                $name = (is_array($person) && ! empty($person['name']) && is_string($person['name']))
                    ? $person['name']
                    : $userName;

                $role = (is_array($person) && ! empty($person['role']) && is_string($person['role']))
                    ? $person['role']
                    : $userRole;

                $assignmentType = (is_array($person) && ! empty($person['assignment_type']) && is_string($person['assignment_type']))
                    ? $person['assignment_type']
                    : 'crew';

                return [
                    'user_id' => $userId,
                    'name' => $name,
                    'role' => $role,
                    'assignment_type' => $assignmentType,
                    'optional' => is_array($person) && ($person['optional'] ?? false) === true,
                ];
            }, $rawPersonnel)));

            $rawAssets = is_array($rec->recommendation['proposed_assets'] ?? null)
                ? $rec->recommendation['proposed_assets']
                : [];

            $proposedAssets = array_values(array_filter(array_map(static function (mixed $asset) use ($assets): ?array {
                $assetId = is_array($asset)
                    ? (int) ($asset['operational_asset_id'] ?? $asset['asset_id'] ?? 0)
                    : (is_numeric($asset) ? (int) $asset : 0);

                if ($assetId <= 0) {
                    return null;
                }

                $assetModel = $assets->get($assetId);

                $assetName = $assetModel instanceof OperationalAsset ? $assetModel->name : null;
                $assetCode = $assetModel instanceof OperationalAsset ? $assetModel->code : null;
                $assetKind = $assetModel instanceof OperationalAsset ? $assetModel->kind : null;
                $assetCapacity = ($assetModel instanceof OperationalAsset && $assetModel->rated_capacity !== null)
                    ? trim(((float) $assetModel->rated_capacity).' '.$assetModel->capacity_unit)
                    : null;

                $name = (is_array($asset) && ! empty($asset['name']) && is_string($asset['name']))
                    ? $asset['name']
                    : $assetName;

                $code = (is_array($asset) && ! empty($asset['asset_code']) && is_string($asset['asset_code']))
                    ? $asset['asset_code']
                    : ((is_array($asset) && ! empty($asset['code']) && is_string($asset['code']))
                        ? $asset['code']
                        : $assetCode);

                $kind = (is_array($asset) && ! empty($asset['kind']) && is_string($asset['kind']))
                    ? $asset['kind']
                    : $assetKind;

                $capacity = (is_array($asset) && ! empty($asset['capacity']) && is_string($asset['capacity']))
                    ? $asset['capacity']
                    : $assetCapacity;

                $assignmentType = (is_array($asset) && ! empty($asset['assignment_type']) && is_string($asset['assignment_type']))
                    ? $asset['assignment_type']
                    : ($kind ?? 'equipment');

                return [
                    'operational_asset_id' => $assetId,
                    'asset_code' => $code,
                    'name' => $name,
                    'assignment_type' => $assignmentType,
                    'kind' => $kind,
                    'capacity' => $capacity,
                    'optional' => is_array($asset) && ($asset['optional'] ?? false) === true,
                ];
            }, $rawAssets)));

            $recData = $rec->recommendation ?? [];
            if ($rec->purpose === 'dispatch_blocker_resolution') {
                $recData['options'] = array_map(static function (array $option) use ($users, $assets): array {
                    $candidateId = (int) ($option['candidate_id'] ?? 0);
                    $candidate = ($option['resource_kind'] ?? null) === 'personnel'
                        ? $users->get($candidateId)
                        : $assets->get($candidateId);

                    return [
                        ...$option,
                        'candidate_name' => $candidate instanceof User || $candidate instanceof OperationalAsset ? $candidate->name : null,
                        'candidate_code' => $candidate instanceof OperationalAsset ? $candidate->code : null,
                    ];
                }, $recData['options'] ?? []);
            }
            $recData['proposed_personnel'] = $proposedPersonnel;
            $recData['proposed_assets'] = $proposedAssets;

            return [
                'id' => (int) $rec->getKey(),
                'subject_type' => in_array($rec->subject_type, [DispatchJob::class, $dispatchMorphClass], true)
                    ? 'dispatch_job'
                    : $rec->subject_type,
                'subject_id' => $rec->subject_id,
                'purpose' => $rec->purpose,
                'context_hash' => $rec->context_hash,
                'status' => $rec->status->value,
                'is_stale' => $rec->status === GptRecommendationStatus::Stale,
                'prompt_summary' => $rec->prompt_summary,
                'response_summary' => $rec->response_summary,
                'recommendation' => $recData,
                'blocker_options' => $rec->purpose === 'dispatch_blocker_resolution' ? $recData['options'] : null,
                'proposed_personnel' => $proposedPersonnel,
                'proposed_assets' => $proposedAssets,
                'conflicts' => $rec->conflicts ?? [],
                'model' => $rec->model,
                'cost_usd' => $rec->cost_usd !== null ? (float) $rec->cost_usd : null,
                'usage' => is_array($rec->usage) ? [
                    'prompt_tokens' => (int) ($rec->usage['prompt_tokens'] ?? 0),
                    'completion_tokens' => (int) ($rec->usage['completion_tokens'] ?? 0),
                    'total_tokens' => (int) ($rec->usage['total_tokens'] ?? 0),
                ] : null,
                'generated_at' => $rec->generated_at?->toIso8601String(),
                'latency_ms' => $rec->latency_ms,
                'purge_at' => $rec->purge_at?->toIso8601String(),
                'expires_at' => $rec->expires_at instanceof CarbonInterface ? $rec->expires_at->toIso8601String() : null,
                'expires_in_seconds' => $rec->expires_at instanceof CarbonInterface ? max(0, (int) now()->diffInSeconds($rec->expires_at, false)) : 0,
                'is_expired' => $rec->isExpired(),
                'is_retryable' => ! ($rec->purpose === 'dispatch_assignment' && config('services.openai.blocker_resolution_enabled', false))
                    && $rec->status !== GptRecommendationStatus::Accepted
                    && ($rec->status->isTerminal() || ($rec->status === GptRecommendationStatus::PendingReview && $rec->isExpired())),
                'retry_url' => "/operations/gpt-recommendations/{$rec->id}/retry",
                'error_message' => $rec->error_message,
                'requested_by' => [
                    'id' => (int) ($rec->requestedBy?->getKey() ?? 0),
                    'name' => $rec->requestedBy instanceof User ? $rec->requestedBy->name : 'System',
                ],
                'decided_by' => $rec->decidedBy === null ? null : [
                    'id' => (int) $rec->decidedBy->getKey(),
                    'name' => $rec->decidedBy->name,
                ],
                'decided_by_name' => $rec->decidedBy?->name,
                'decided_at' => $rec->decided_at instanceof CarbonInterface ? $rec->decided_at->toIso8601String() : null,
                'created_at' => $rec->created_at instanceof CarbonInterface ? $rec->created_at->toIso8601String() : null,
                'is_advisory' => true,
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, JobReport>  $reports
     * @return array<int, array<string, mixed>>
     */
    public static function jobReports(Collection $reports): array
    {
        $jobIds = $reports->pluck('dispatch_job_id')->filter()->unique()->values()->all();

        $delayLogsByJob = [];
        if (! empty($jobIds)) {
            $dutyLogs = OperatorDutyLog::query()
                ->whereHas('shift', fn ($q) => $q->whereIn('dispatch_job_id', $jobIds))
                ->where(fn ($q) => $q->where('duty_status', DutyStatus::STANDBY->value)->orWhereNotNull('standby_reason'))
                ->with('shift:id,dispatch_job_id')
                ->orderBy('started_at')
                ->get();

            foreach ($dutyLogs as $log) {
                $jobId = (int) $log->shift->dispatch_job_id;
                if ($jobId > 0) {
                    $delayLogsByJob[$jobId][] = [
                        'id' => (int) $log->id,
                        'duty_status' => $log->duty_status->value,
                        'standby_reason' => $log->standby_reason instanceof StandbyReason ? $log->standby_reason->value : ($log->duty_status === DutyStatus::STANDBY ? 'standby' : ''),
                        'is_demurrage_billable' => (bool) $log->is_demurrage_billable,
                        'started_at' => $log->started_at->toIso8601String(),
                        'ended_at' => $log->ended_at?->toIso8601String(),
                        'duration_minutes' => $log->duration_minutes,
                    ];
                }
            }
        }

        $missingDvirJobIds = [];
        $missingFuelJobIds = [];
        foreach ($reports as $r) {
            $jid = (int) $r->dispatch_job_id;
            if ($jid <= 0) {
                continue;
            }
            if (! ($r->relationLoaded('job') && $r->job->relationLoaded('dvirInspections'))) {
                $missingDvirJobIds[] = $jid;
            }
            if (! ($r->relationLoaded('job') && $r->job->relationLoaded('fuelRequests'))) {
                $missingFuelJobIds[] = $jid;
            }
        }

        $dvirsByJob = [];
        if (! empty($missingDvirJobIds)) {
            $dvirs = DvirInspection::query()
                ->whereIn('dispatch_job_id', array_unique($missingDvirJobIds))
                ->get(['id', 'dispatch_job_id', 'inspection_type', 'has_defects', 'critical_defects_count']);
            foreach ($dvirs as $d) {
                $dvirsByJob[(int) $d->dispatch_job_id][] = [
                    'id' => (int) $d->id,
                    'reference' => sprintf('DVIR-%06d', $d->id),
                    'has_defects' => (bool) $d->has_defects,
                    'critical_defects_count' => (int) $d->critical_defects_count,
                ];
            }
        }

        $fuelByJob = [];
        if (! empty($missingFuelJobIds)) {
            $fuels = FuelRequest::query()
                ->whereIn('dispatch_job_id', array_unique($missingFuelJobIds))
                ->get(['id', 'dispatch_job_id', 'reference', 'quantity_litres']);
            foreach ($fuels as $f) {
                $fuelByJob[(int) $f->dispatch_job_id][] = [
                    'id' => (int) $f->id,
                    'reference' => (string) $f->reference,
                    'quantity_litres' => (string) $f->quantity_litres,
                ];
            }
        }

        $places = app(PlaceNameResolver::class)->describeMany(
            $reports->map(static fn (JobReport $report): array => [$report->latitude, $report->longitude]),
        );

        return $reports->map(static function (JobReport $report) use ($delayLogsByJob, $dvirsByJob, $fuelByJob, $places): array {
            $dvirsList = $report->relationLoaded('job') && $report->job->relationLoaded('dvirInspections')
                ? $report->job->dvirInspections->map(static fn ($d): array => [
                    'id' => (int) $d->id,
                    'reference' => sprintf('DVIR-%06d', $d->id),
                    'has_defects' => (bool) $d->has_defects,
                    'critical_defects_count' => (int) $d->critical_defects_count,
                ])->values()->all()
                : ($dvirsByJob[(int) $report->dispatch_job_id] ?? []);

            $fuelsList = $report->relationLoaded('job') && $report->job->relationLoaded('fuelRequests')
                ? $report->job->fuelRequests->map(static fn ($f): array => [
                    'id' => (int) $f->id,
                    'reference' => (string) $f->reference,
                    'quantity_litres' => (string) $f->quantity_litres,
                ])->values()->all()
                : ($fuelByJob[(int) $report->dispatch_job_id] ?? []);

            return [
                'id' => (int) $report->getKey(),
                'dispatch_job_id' => (int) $report->dispatch_job_id,
                'job' => $report->relationLoaded('job') ? [
                    'id' => (int) $report->job->getKey(),
                    'reference' => $report->job->reference,
                    'title' => $report->job->title,
                ] : null,
                'author' => $report->relationLoaded('author') && $report->author !== null ? [
                    'id' => (int) $report->author->getKey(),
                    'name' => $report->author->name,
                ] : null,
                'work_summary' => $report->work_summary,
                'remarks' => $report->remarks,
                'ending_meter_value' => $report->ending_meter_value !== null ? (float) $report->ending_meter_value : null,
                'meter_type' => $report->meter_type,
                'latitude' => $report->latitude !== null ? (float) $report->latitude : null,
                'longitude' => $report->longitude !== null ? (float) $report->longitude : null,
                'place' => self::placeFrom($places, $report->latitude, $report->longitude),
                'started_at' => $report->started_at?->toIso8601String(),
                'ended_at' => $report->ended_at?->toIso8601String(),
                'submitted_at' => $report->submitted_at?->toIso8601String(),
                'signer_name' => $report->signer_name,
                'signer_role' => $report->signer_role,
                'signed_at' => $report->signed_at?->toIso8601String(),
                'delay_logs' => $delayLogsByJob[(int) $report->dispatch_job_id] ?? [],
                'cross_references' => [
                    'associated_dvirs' => $dvirsList,
                    'associated_fuel_requests' => $fuelsList,
                ],
                'attachments' => $report->relationLoaded('attachments')
                    ? $report->attachments->map(static fn (Attachment $attachment): array => [
                        'id' => (int) $attachment->getKey(),
                        'kind' => $attachment->kind,
                        'original_filename' => $attachment->original_filename,
                        'mime_type' => $attachment->mime_type,
                        'size_bytes' => (int) $attachment->size_bytes,
                        'checksum_sha256' => $attachment->checksum_sha256,
                        'download_url' => "/operations/attachments/{$attachment->getKey()}/download",
                    ])->values()->all()
                    : [],
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, Notification>  $notifications
     * @return array<int, array<string, mixed>>
     */
    public static function notifications(Collection $notifications): array
    {
        return $notifications->map(static fn (Notification $notification): array => [
            'id' => (string) $notification->getKey(),
            'type' => $notification->type,
            'status' => $notification->status,
            'data' => $notification->data,
            'read_at' => $notification->read_at?->toIso8601String(),
            'created_at' => $notification->created_at instanceof CarbonInterface ? $notification->created_at->toIso8601String() : null,
            'dispatch_job' => $notification->dispatchJob !== null ? [
                'id' => (int) $notification->dispatchJob->getKey(),
                'reference' => $notification->dispatchJob->reference,
                'title' => $notification->dispatchJob->title,
            ] : null,
        ])->values()->all();
    }

    /**
     * @param  Collection<int, DispatchJob>  $jobs
     * @return array<int, array<string, mixed>>
     */
    public static function archivedJobs(Collection $jobs): array
    {
        return $jobs->map(static fn (DispatchJob $job): array => [
            'id' => (int) $job->getKey(),
            'reference' => $job->reference,
            'client' => $job->client,
            'title' => $job->title,
            'site' => $job->site,
            'priority' => [
                'value' => $job->priority->value,
                'label' => $job->priority->label(),
            ],
            'status' => [
                'value' => $job->status->value,
                'label' => $job->status->label(),
            ],
            'cancellation_reason' => $job->cancellation_reason,
            'version' => $job->version,
            'deleted_at' => $job->deleted_at?->toIso8601String(),
        ])->values()->all();
    }

    /**
     * @param  array<string, mixed>  $requestedChanges
     * @param  Collection<int, DispatchPersonnelAssignment>  $assignments
     * @return list<array{id: int, name: string, assignment_type: string}>
     */
    private static function approvalPersonnelChanges(array $requestedChanges, Collection $assignments): array
    {
        $changes = $requestedChanges['personnel'] ?? [];
        if ($changes === []) {
            $changes = $requestedChanges['new_personnel'] ?? [];
        }
        if (! is_array($changes)) {
            return [];
        }

        $result = [];
        foreach ($changes as $change) {
            if (! is_array($change)
                || ! is_int($change['user_id'] ?? null)
                || ! is_string($change['assignment_type'] ?? null)) {
                continue;
            }

            $userId = $change['user_id'];
            $assignment = $assignments->get($userId);
            $result[] = [
                'id' => $userId,
                'name' => $assignment === null ? "User #{$userId}" : $assignment->user->name,
                'assignment_type' => $change['assignment_type'],
            ];
        }

        return $result;
    }

    /**
     * @param  array<string, mixed>  $requestedChanges
     * @param  Collection<int, DispatchAssetAssignment>  $assignments
     * @return list<array{id: int, code: string, name: string, assignment_type: string}>
     */
    private static function approvalAssetChanges(array $requestedChanges, Collection $assignments): array
    {
        $changes = $requestedChanges['assets'] ?? [];
        if ($changes === []) {
            $changes = $requestedChanges['new_assets'] ?? [];
        }
        if (! is_array($changes)) {
            return [];
        }

        $result = [];
        foreach ($changes as $change) {
            if (! is_array($change)
                || ! is_int($change['operational_asset_id'] ?? null)
                || ! is_string($change['assignment_type'] ?? null)) {
                continue;
            }

            $assetId = $change['operational_asset_id'];
            $assignment = $assignments->get($assetId);
            $result[] = [
                'id' => $assetId,
                'code' => $assignment === null ? "Asset #{$assetId}" : $assignment->asset->code,
                'name' => $assignment === null ? 'Unavailable asset' : $assignment->asset->name,
                'assignment_type' => $change['assignment_type'],
            ];
        }

        return $result;
    }

    /**
     * @param  array<string, mixed>  $requestedChanges
     * @param  Collection<int, DispatchPersonnelAssignment>  $assignments
     * @return list<array{id: int, name: string, assignment_type: string}>
     */
    private static function approvalEndedPersonnelChanges(array $requestedChanges, Collection $assignments): array
    {
        $ids = $requestedChanges['end_personnel_ids'] ?? [];
        if (! is_array($ids)) {
            return [];
        }

        return array_values(collect($ids)
            ->filter(static fn (mixed $id): bool => is_int($id))
            ->map(static function (int $id) use ($assignments): array {
                $assignment = $assignments->get($id);

                return [
                    'id' => $id,
                    'name' => $assignment === null ? "Assignment #{$id}" : $assignment->user->name,
                    'assignment_type' => $assignment === null ? 'personnel' : $assignment->assignment_type,
                ];
            })->all());
    }

    /**
     * @param  array<string, mixed>  $requestedChanges
     * @param  Collection<int, DispatchAssetAssignment>  $assignments
     * @return list<array{id: int, code: string, name: string, assignment_type: string}>
     */
    private static function approvalEndedAssetChanges(array $requestedChanges, Collection $assignments): array
    {
        $ids = $requestedChanges['end_asset_ids'] ?? [];
        if (! is_array($ids)) {
            return [];
        }

        return array_values(collect($ids)
            ->filter(static fn (mixed $id): bool => is_int($id))
            ->map(static function (int $id) use ($assignments): array {
                $assignment = $assignments->get($id);

                return [
                    'id' => $id,
                    'code' => $assignment === null ? "Assignment #{$id}" : $assignment->asset->code,
                    'name' => $assignment === null ? 'Unavailable asset' : $assignment->asset->name,
                    'assignment_type' => $assignment === null ? 'asset' : $assignment->assignment_type,
                ];
            })->all());
    }

    /** Sign-in and session audit actions that "Handled today" leaves out. */
    private const HANDLED_TODAY_SESSION_ACTIONS = [
        'user.login',
        'user.logout',
        'user.session_revoked',
        'user.other_sessions_revoked',
        'user.trusted_device_revoked',
        'user.all_trusted_devices_revoked',
    ];

    /**
     * Build the signed-in user's own "Handled today" list (IF-UI-005).
     * Strictly self-scoped to `actor_id = $user->id` and today's operational
     * day; omits raw audit payloads, IP addresses, request IDs, and PII.
     *
     * @return list<array{
     *     id: int,
     *     action: string,
     *     label: string,
     *     subject_type: string|null,
     *     subject_id: int|string|null,
     *     summary: string,
     *     occurred_at: string|null
     * }>
     */
    public static function handledToday(User $user): array
    {
        return array_values(AuditEvent::query()
            ->where('actor_id', $user->id)
            ->where('occurred_at', '>=', now()->startOfDay())
            // Signing in and session housekeeping are not operations work.
            ->whereNotIn('action', self::HANDLED_TODAY_SESSION_ACTIONS)
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->limit(12)
            ->get(['id', 'action', 'subject_type', 'subject_id', 'after', 'reason', 'occurred_at'])
            ->map(static function (AuditEvent $event): array {
                $subjectType = is_string($event->subject_type) && $event->subject_type !== ''
                    ? $event->subject_type
                    : null;
                $rawSubjectId = $event->getAttribute('subject_id');
                $subjectId = is_int($rawSubjectId)
                    ? $rawSubjectId
                    : (is_string($rawSubjectId) && $rawSubjectId !== ''
                        ? (ctype_digit($rawSubjectId) ? (int) $rawSubjectId : $rawSubjectId)
                        : null);
                $action = (string) $event->action;

                return [
                    'id' => (int) $event->getKey(),
                    'action' => $action,
                    'label' => self::handledTodayActionLabel($action),
                    'subject_type' => $subjectType,
                    'subject_id' => $subjectId,
                    'summary' => self::handledTodaySummary($event, $subjectType, $subjectId),
                    'occurred_at' => $event->occurred_at?->toIso8601String(),
                ];
            })
            ->all());
    }

    private static function handledTodayActionLabel(string $action): string
    {
        $known = [
            'dispatch.created' => 'Dispatch created',
            'dispatch.activated' => 'Dispatch activated',
            'dispatch.status_updated' => 'Dispatch status changed',
            'dispatch.resources_assigned' => 'Crew and equipment assigned',
            'dispatch.resource_requirements_updated' => 'Resource needs changed',
            'dispatch.cancelled' => 'Dispatch cancelled',
            'dispatch.reopened' => 'Dispatch reopened',
            'dispatch.archived' => 'Dispatch archived',
            'dispatch.restored' => 'Dispatch restored',
            'dispatch.emergency_abort' => 'Dispatch emergency abort',
            'approval.decided' => 'Approval decided',
            'fuel.forwarded' => 'Fuel request forwarded',
            'fuel.approved' => 'Fuel request approved',
            'fuel.rejected' => 'Fuel request rejected',
            'fuel.verified' => 'Fuel request verified',
            'safety.sos_triggered' => 'SOS raised',
            'safety.sos_acknowledged' => 'SOS acknowledged',
            'safety.sos_resolved' => 'SOS resolved',
            'safety.sos_cancelled' => 'SOS cancelled',
            'asset.safety_lockdown' => 'Unit safety lockdown',
            'asset.status_updated' => 'Unit status changed',
            'asset.registered' => 'Unit registered',
            'asset.inspected' => 'Unit inspected',
            'maintenance.opened' => 'Maintenance opened',
            'maintenance.completed' => 'Maintenance completed',
            'maintenance.released' => 'Maintenance released',
            'gpt.recommendation_accepted' => 'AI advice accepted',
            'gpt.recommendation_rejected' => 'AI advice rejected',
            'rental_reservation.approved' => 'Rental approved',
            'rental_reservation.checked_out' => 'Rental checked out',
            'rental_reservation.returned' => 'Rental returned',
        ];

        if (isset($known[$action])) {
            return $known[$action];
        }

        $parts = explode('.', $action, 2);
        $domain = $parts[0];
        $verb = isset($parts[1]) ? trim(str_replace(['.', '_'], ' ', $parts[1])) : '';
        $domainLabels = [
            'user' => 'Account',
            'personnel' => 'Personnel',
            'dispatch' => 'Dispatch',
            'dispatch_job' => 'Dispatch',
            'project_plan' => 'Project plan',
            'project_shift' => 'Project shift',
            'project_phase' => 'Project phase',
            'project_allocation' => 'Project allocation',
            'asset' => 'Unit',
            'operational_asset' => 'Unit',
            'maintenance' => 'Maintenance',
            'fuel' => 'Fuel',
            'fuel_request' => 'Fuel',
            'safety' => 'Safety',
            'sos_incident' => 'SOS',
            'gpt' => 'AI advice',
            'job_report' => 'Job report',
            'rental_reservation' => 'Rental',
            'service_request' => 'Service request',
            'approval' => 'Approval',
        ];
        $domainLabel = $domainLabels[$domain] ?? ucfirst(str_replace('_', ' ', $domain));

        return $verb !== '' ? "{$domainLabel} · {$verb}" : $domainLabel;
    }

    private static function handledTodaySummary(
        AuditEvent $event,
        ?string $subjectType,
        int|string|null $subjectId,
    ): string {
        $parts = [];

        $subjectLabel = self::handledTodaySubjectLabel($subjectType, $subjectId);
        if ($subjectLabel !== null) {
            $parts[] = $subjectLabel;
        }

        $after = is_array($event->after) ? $event->after : [];
        foreach (['reference', 'code'] as $identifierKey) {
            $val = $after[$identifierKey] ?? null;
            if (is_string($val) && trim($val) !== '') {
                $parts[] = trim($val);
                break;
            }
        }

        $outcome = $after['decision'] ?? $after['status'] ?? null;
        if (is_string($outcome) && trim($outcome) !== '') {
            $parts[] = ucfirst(str_replace('_', ' ', trim($outcome)));
        }

        $reason = is_string($event->reason) ? trim($event->reason) : '';
        if ($reason !== '') {
            $parts[] = mb_strimwidth($reason, 0, 80, '…');
        }

        return $parts !== [] ? implode(' · ', $parts) : 'Recorded action';
    }

    private static function handledTodaySubjectLabel(?string $subjectType, int|string|null $subjectId): ?string
    {
        if ($subjectType === null) {
            return null;
        }

        $segments = explode('\\', $subjectType);
        $base = (string) end($segments);
        $words = strtolower(trim((string) preg_replace('/([a-z])([A-Z])/', '$1 $2', str_replace('_', ' ', $base))));
        $label = ucfirst($words);

        return $subjectId === null ? $label : "{$label} #{$subjectId}";
    }
}
