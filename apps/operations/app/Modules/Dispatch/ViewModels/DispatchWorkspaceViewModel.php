<?php

namespace App\Modules\Dispatch\ViewModels;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\ServiceRequestStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use BackedEnum;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;

final class DispatchWorkspaceViewModel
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
            'project_coverage_url' => $projectShift === null ? null : '/?view=assign&assign_tab=coverage&project='.$projectShift->phase->project_plan_id.'&phase='.$projectShift->project_phase_id.'&crew_week='.$job->scheduled_start?->toDateString(),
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
            $requestedVersion = is_int($requestedChanges['version'] ?? null) ? $requestedChanges['version'] : null;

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
                'requested_version' => $requestedVersion,
                'is_version_stale' => $subject instanceof DispatchJob
                    ? $requestedVersion !== $subject->version
                    : false,
                'can_decide' => $canDecide,
                'can_withdraw' => Gate::forUser($user)->allows('withdraw', $approval),
                'decision_blocker' => $canDecide
                    ? null
                    : ($approval->requested_by === $user->id
                        ? 'You requested this exceptional work. Another authorized manager must decide it.'
                        : 'Your role cannot decide this approval request.'),
                'created_at' => $approval->created_at?->toIso8601String(),
            ];
        })->values()->all();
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
        }
        if ($sourceType === DispatchSourceType::ServiceRequest && $source === null && $job->relationLoaded('serviceRequest')) {
            $source = $job->getRelationValue('serviceRequest');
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
        $actor = request()->user();
        $isRental = $source instanceof RentalReservation;

        $payload = [
            'id' => $source !== null ? (int) $source->getKey() : null,
            'type' => $sourceType === null ? 'direct' : $sourceType->value,
            'label' => $isManual ? 'Manual source' : ($sourceType === null ? 'Direct dispatch' : $sourceType->label()),
            'reference' => $reference,
            'status' => $statusValue === null ? null : [
                'value' => $statusValue,
                'label' => self::humanizeStatus($statusValue),
            ],
            'fulfillment_mode' => $isRental
                ? $source->fulfillmentMode()->value
                : self::nullableStringAttribute($source, 'fulfillment_mode'),
            'location' => self::nullableStringAttribute($source, 'delivery_location'),
            'manual_intake' => $isManual,
            'provenance_indicator' => $isManual ? 'manual_intake' : null,
        ];

        if ($isRental) {
            $payload['can_cancel'] = $actor instanceof User
                && $actor->can(PermissionName::RentalCancel->value)
                && $status instanceof RentalReservationStatus
                && $status->canCancel();
        }

        if ($source instanceof ServiceRequest) {
            $payload['can_create_another_dispatch'] = $actor instanceof User
                && $actor->can(PermissionName::DispatchCreate->value)
                && $status instanceof ServiceRequestStatus
                && $status->canCreateDispatch();
            $dispatchJobsCount = $source->getAttribute('dispatch_jobs_count')
                ?? ($job->relationLoaded('serviceRequest')
                    ? $job->getRelationValue('serviceRequest')?->getAttribute('dispatch_jobs_count')
                    : null);
            $payload['dispatch_jobs_count'] = $dispatchJobsCount !== null
                ? (int) $dispatchJobsCount
                : $source->dispatchJobs()->count();
        }

        return $payload;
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
}
