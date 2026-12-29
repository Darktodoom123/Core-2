<?php

namespace App\Modules\Dispatch\ViewModels;

use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Support\DispatchAssignmentActivity;
use App\Modules\Rental\Models\RentalHandoverEvidence;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\ViewModels\ReportingWorkspaceViewModel;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;

final class DispatchExecutionViewModel
{
    private const int ACTIVITY_LIMIT = 50;

    /** @var list<DispatchStatus> */
    private const ACTIVE_STATUSES = [
        DispatchStatus::Dispatched,
        DispatchStatus::Accepted,
        DispatchStatus::EnRoute,
        DispatchStatus::Arrived,
        DispatchStatus::Working,
    ];

    /** @return array<string, mixed> */
    public static function make(DispatchJob $job, User $user): array
    {
        $reopenedAt = AuditEvent::query()
            ->where('subject_type', $job->getMorphClass())
            ->where('subject_id', (string) $job->getKey())
            ->where('action', 'dispatch.reopened')
            ->latest('occurred_at')
            ->value('occurred_at');

        $statusEvents = AuditEvent::query()
            ->where('subject_type', $job->getMorphClass())
            ->where('subject_id', (string) $job->getKey())
            ->whereIn('action', ['dispatch.status_updated', 'dispatch.activated'])
            ->when($reopenedAt !== null, fn ($query) => $query->where('occurred_at', '>=', $reopenedAt))
            ->latest('occurred_at')
            ->limit(25)
            ->get(['id', 'after', 'occurred_at']);

        $milestones = self::milestones($statusEvents);
        $record = self::completionRecord($job, $user);
        $delays = self::delays($job, $user);
        $location = self::latestLocation($job, $user);
        $rentalData = self::rentalExecutionData($job, $user);

        return [
            'status' => [
                'value' => $job->status->value,
                'label' => $job->status->label(),
            ],
            'updated_at' => $job->updated_at?->toIso8601String(),
            'milestones' => $milestones,
            'issues' => self::issues($delays),
            'site' => [
                'name' => $job->site,
                'notes' => $job->site_notes,
                'planned_coordinates' => $job->site_latitude === null || $job->site_longitude === null ? null : [
                    'latitude' => (float) $job->site_latitude,
                    'longitude' => (float) $job->site_longitude,
                    'place' => app(PlaceNameResolver::class)->describe($job->site_latitude, $job->site_longitude),
                ],
                'latest_location' => $location,
            ],
            'completion_record' => $record,
            'delays' => $delays,
            'handoff_evidence' => $rentalData['handoff_evidence'],
            'rental_control' => $rentalData['rental_control'],
            'activity' => self::activity($milestones, $record, $location, $delays, app(DispatchAssignmentActivity::class)->for($job, $user)),
        ];
    }

    public static function appliesTo(DispatchJob $job): bool
    {
        return in_array($job->status, self::ACTIVE_STATUSES, true)
            || $job->status === DispatchStatus::Completed;
    }

    /** @param Collection<int, AuditEvent> $events
     * @return list<array{id: int, status: array{value: string, label: string}, recorded_at: string|null}>
     */
    private static function milestones(Collection $events): array
    {
        /** @var list<array{id: int, status: array{value: string, label: string}, recorded_at: string|null}> $milestones */
        $milestones = [];

        foreach ($events->reverse() as $event) {
            $after = $event->getAttribute('after');
            if (is_string($after)) {
                $after = json_decode($after, true);
            }
            if (! is_array($after)) {
                continue;
            }

            $value = $after['status'] ?? null;
            $status = $value instanceof \BackedEnum
                ? DispatchStatus::tryFrom((string) $value->value)
                : DispatchStatus::tryFrom((string) $value);

            if ($status === null || ! self::isActiveOrCompleted($status)) {
                continue;
            }

            $milestones[] = [
                'id' => (int) $event->getKey(),
                'status' => [
                    'value' => $status->value,
                    'label' => $status->label(),
                ],
                'recorded_at' => $event->occurred_at?->toIso8601String(),
            ];
        }

        return $milestones;
    }

    private static function isActiveOrCompleted(DispatchStatus $status): bool
    {
        return in_array($status, [...self::ACTIVE_STATUSES, DispatchStatus::Completed], true);
    }

    /**
     * The job's completion record, when the viewer may see it.
     *
     * @return array<string, mixed>|null
     */
    private static function completionRecord(DispatchJob $job, User $user): ?array
    {
        if (! Gate::forUser($user)->allows('viewAny', JobReport::class)) {
            return null;
        }

        $report = JobReport::query()
            ->visibleTo($user)
            ->where('dispatch_job_id', $job->getKey())
            ->with('author:id,name')
            ->withCount('attachments')
            ->first();

        if ($report === null) {
            return null;
        }

        $meterFlags = ReportingWorkspaceViewModel::meterFlagsForReports(collect([$report]));

        return [
            'id' => (int) $report->getKey(),
            'author' => $report->author === null ? null : [
                'id' => (int) $report->author->id,
                'name' => $report->author->name,
            ],
            'submitted_at' => $report->submitted_at?->toIso8601String(),
            'work_summary' => $report->work_summary,
            'remarks' => $report->remarks,
            'ending_meter_value' => $report->ending_meter_value,
            'meter_type' => $report->meter_type,
            'meter_flag' => $meterFlags[(int) $report->getKey()] ?? null,
            'signer_name' => $report->signer_name,
            'signer_role' => $report->signer_role,
            'signed_at' => $report->signed_at?->toIso8601String(),
            'attachments_count' => (int) $report->getAttribute('attachments_count'),
        ];
    }

    /** @return array<string, mixed>|null */
    private static function latestLocation(DispatchJob $job, User $user): ?array
    {
        /** @var TrackingClientInterface $trackingClient */
        $trackingClient = app(TrackingClientInterface::class);
        $latest = $trackingClient->getLatestLocationForJob($job->id, $user);

        if ($latest === null || ! $latest->sharingEnabled || $latest->latitude === null || $latest->longitude === null) {
            return null;
        }

        $assignedUser = User::query()->find($latest->userId, ['id', 'name']);
        $asset = $latest->operationalAssetId !== null
            ? OperationalAsset::withTrashed()->find($latest->operationalAssetId, ['id', 'code', 'name'])
            : null;

        return [
            'id' => $latest->id,
            'latitude' => $latest->latitude,
            'longitude' => $latest->longitude,
            'accuracy_metres' => $latest->accuracyMetres,
            'place' => app(PlaceNameResolver::class)->describe($latest->latitude, $latest->longitude),
            'source' => $latest->source,
            'user' => $assignedUser === null ? null : [
                'id' => (int) $assignedUser->id,
                'name' => $assignedUser->name,
            ],
            'asset' => $asset === null ? null : [
                'id' => (int) $asset->id,
                'code' => $asset->code,
                'name' => $asset->name,
            ],
            'captured_at' => $latest->capturedAt?->toIso8601String(),
            'received_at' => $latest->receivedAt?->toIso8601String(),
        ];
    }

    /** @param list<array<string, mixed>> $delays
     * @return list<array{kind: string, title: string, detail: string}>
     */
    private static function issues(array $delays): array
    {
        /** @var list<array{kind: string, title: string, detail: string}> $issues */
        $issues = [];

        foreach ($delays as $delay) {
            $reason = $delay['reason_label'] ?? $delay['reason'] ?? 'Delay';
            $issues[] = [
                'kind' => 'delay',
                'title' => 'Delay reported: '.$reason,
                'detail' => trim((string) ($delay['notes'] ?? '')) ?: ($delay['estimated_minutes'] ? "Estimated impact: {$delay['estimated_minutes']}m" : 'Field operator reported a delay.'),
                'reported_at' => $delay['reported_at'],
            ];
        }

        return $issues;
    }

    /** @return list<array<string, mixed>> */
    private static function delays(DispatchJob $job, User $user): array
    {
        /** @var list<array<string, mixed>> $delays */
        $delays = [];
        $records = $job->delays()
            ->with(['reporter:id,name', 'operationalAsset:id,code,name'])
            ->latest('reported_at')
            ->limit(20)
            ->get();

        foreach ($records as $delay) {
            $delays[] = [
                'id' => (int) $delay->getKey(),
                'context' => [
                    'value' => $delay->context->value,
                    'label' => $delay->context->label(),
                ],
                'reason' => $delay->reason->value,
                'reason_label' => $delay->reason_label ?? $delay->reason->label(),
                'estimated_minutes' => $delay->estimated_minutes,
                'notes' => $delay->notes,
                'reported_at' => $delay->reported_at->toIso8601String(),
                'created_at' => $delay->created_at->toIso8601String(),
                'operational_asset_id' => $delay->operational_asset_id,
                'reporter' => $delay->reporter === null ? null : [
                    'id' => (int) $delay->reporter->id,
                    'name' => $delay->reporter->name,
                ],
                'asset' => $delay->operationalAsset === null ? null : [
                    'id' => (int) $delay->operationalAsset->id,
                    'code' => $delay->operationalAsset->code,
                    'name' => $delay->operationalAsset->name,
                ],
            ];
        }

        return $delays;
    }

    /** @param list<array<string, mixed>> $milestones
     * @param  array<string, mixed>|null  $record
     * @param  array<string, mixed>|null  $location
     * @param  list<array<string, mixed>>  $delays
     * @param  list<array<string, mixed>>  $assignments
     * @return list<array<string, mixed>>
     */
    private static function activity(array $milestones, ?array $record, ?array $location, array $delays, array $assignments): array
    {
        /** @var list<array<string, mixed>> $activity */
        $activity = $assignments;

        foreach ($milestones as $milestone) {
            $activity[] = [
                'id' => 'status-'.$milestone['id'],
                'kind' => 'status',
                'title' => 'Status recorded: '.$milestone['status']['label'],
                'detail' => 'Field status update recorded for this dispatch.',
                'recorded_at' => $milestone['recorded_at'],
            ];
        }

        foreach ($delays as $delay) {
            $activity[] = [
                'id' => 'delay-'.$delay['id'],
                'kind' => 'delay',
                'title' => 'Delay reported: '.$delay['reason_label'],
                'detail' => trim((string) ($delay['notes'] ?? '')) ?: ($delay['estimated_minutes'] ? "Estimated delay: {$delay['estimated_minutes']} min" : 'Operational delay reported by field operator.'),
                'recorded_at' => $delay['reported_at'],
            ];
        }

        if ($record !== null) {
            $activity[] = [
                'id' => 'report-'.$record['id'],
                'kind' => 'report',
                'title' => 'Completion record saved',
                'detail' => trim((string) ($record['work_summary'] ?? '')) ?: 'The crew recorded how the job finished.',
                'recorded_at' => $record['submitted_at'],
            ];
        }

        if ($location !== null) {
            $activity[] = [
                'id' => 'location-'.$location['id'],
                'kind' => 'location',
                'title' => 'Shared location received',
                'detail' => 'A location update is available for this dispatch.',
                'recorded_at' => $location['received_at'] ?? $location['captured_at'],
            ];
        }

        return array_values(collect($activity)
            ->sortByDesc(static fn (array $item): string => (string) ($item['recorded_at'] ?? ''))
            ->take(self::ACTIVITY_LIMIT)
            ->values()
            ->all());
    }

    /** @return array{handoff_evidence: array<string, mixed>|null, rental_control: array<string, mixed>|null} */
    private static function rentalExecutionData(DispatchJob $job, User $user): array
    {
        $sourceType = $job->sourceType();
        $source = $job->relationLoaded('source') ? $job->getRelationValue('source') : null;

        if ($source === null) {
            $handoff = $job->canonicalHandoff;
            $type = $sourceType !== null ? $sourceType->value : ($job->source_type ?? ($handoff !== null ? $handoff->source_type : null));
            $sourceId = $job->source_id ?? ($handoff !== null ? $handoff->source_id : null) ?? $job->service_request_id;
            if ($type === 'rental_reservation') {
                $source = RentalReservation::query()->find($sourceId);
            }
        }

        if ($source === null) {
            $rentalEvidence = RentalHandoverEvidence::query()->where('dispatch_job_id', $job->id)->latest('submitted_at')->first();
            if ($rentalEvidence !== null) {
                $source = $rentalEvidence->reservation;
            }
        }

        if (! $source instanceof RentalReservation) {
            return ['handoff_evidence' => null, 'rental_control' => null];
        }

        $firstAsset = $job->assetAssignments->first();
        if ($firstAsset !== null && ! $firstAsset->relationLoaded('asset')) {
            $firstAsset->load('asset:id,code,name');
        }
        $resolvedAsset = $firstAsset?->asset;

        $latest = $source->latestHandoverEvidence;
        if ($latest === null) {
            $latest = RentalHandoverEvidence::query()
                ->where('rental_reservation_id', $source->id)
                ->orWhere('dispatch_job_id', $job->id)
                ->latest('submitted_at')
                ->first();
        }

        if ($resolvedAsset === null && $latest?->operational_asset_id !== null) {
            $latest->loadMissing('asset:id,code,name');
            $resolvedAsset = $latest->asset;
        }

        $evidenceTypes = RentalHandoverEvidence::query()
            ->where('rental_reservation_id', $source->id)
            ->distinct()
            ->pluck('handover_type')
            ->all();
        $hasCheckoutEvidence = in_array('checkout', $evidenceTypes, true);
        $hasReturnEvidence = in_array('return', $evidenceTypes, true);

        $status = $source->status;
        $statusLabel = str($status->value)->replace('_', ' ')->title()->toString();
        $canCheckout = $user->can(PermissionName::RentalCheckout->value)
            && $status->canCheckout()
            && self::hasCompletedDeliveryAttempt($source);
        $canReturn = $user->can(PermissionName::RentalReturn->value) && $status->canReturn();
        $canCancel = $user->can(PermissionName::RentalCancel->value) && $status->canCancel();

        $rentalControl = [
            'reservation_id' => (int) $source->id,
            'reference' => (string) $source->reference,
            'fulfillment_mode' => $source->fulfillmentMode()->value,
            'status' => $status->value,
            'status_label' => $statusLabel,
            'has_checkout_evidence' => $hasCheckoutEvidence,
            'has_return_evidence' => $hasReturnEvidence,
            'can_checkout' => $canCheckout,
            'can_return' => $canReturn,
            'can_cancel' => $canCancel,
            'asset' => $resolvedAsset !== null ? [
                'id' => (int) $resolvedAsset->id,
                'code' => $resolvedAsset->code,
                'name' => $resolvedAsset->name,
            ] : null,
        ];

        $handoffEvidence = null;
        if ($latest !== null) {
            $assetContext = $resolvedAsset !== null
                ? [
                    'code' => $resolvedAsset->code,
                    'name' => $resolvedAsset->name,
                ]
                : ($firstAsset !== null ? [
                    'code' => 'Assigned Unit',
                    'name' => 'Heavy Equipment Unit',
                ] : null);

            $handoffEvidence = [
                'type' => 'rental',
                'source_id' => (int) $source->id,
                'source_reference' => $source->reference,
                'handover_type' => $latest->handover_type,
                'submitted_at' => $latest->submitted_at?->toIso8601String(),
                'received_at' => $latest->created_at?->toIso8601String(),
                'submitted_by' => $latest->submitter ? [
                    'id' => (int) $latest->submitter->id,
                    'name' => $latest->submitter->name,
                ] : null,
                'signee_name' => $latest->signee_name,
                'signee_role' => $latest->signee_role,
                'hour_meter' => (float) $latest->hour_meter,
                'fuel_percent' => (int) $latest->fuel_percent,
                'condition_assessment' => $latest->condition_assessment,
                'condition_notes' => $latest->condition_notes,
                'damage_noted' => (bool) $latest->damage_noted,
                'damage_notes' => $latest->damage_notes,
                'photos' => array_map(static fn (array $photo): array => [
                    'path' => (string) ($photo['file_path'] ?? $photo['path'] ?? ''),
                    'url' => $photo['url'] ?? null,
                    'label' => $photo['label'] ?? 'Evidence Photo',
                ], $latest->photoItems(false)),
                'signature_path' => $latest->signature_path,
                'signature_url' => $latest->signatureUrl(false),
                'managerial_status' => $status->value,
                'managerial_status_label' => $statusLabel,
                'can_checkout' => $canCheckout,
                'can_return' => $canReturn,
                'can_cancel' => $canCancel,
                'asset' => $assetContext,
            ];
        }

        return [
            'handoff_evidence' => $handoffEvidence,
            'rental_control' => $rentalControl,
        ];
    }

    /** Matches DispatchDeliveryAttemptGuard::requireCompleted() without taking row locks. */
    private static function hasCompletedDeliveryAttempt(RentalReservation $reservation): bool
    {
        if (! $reservation->requiresDispatch()) {
            return true;
        }

        if ($reservation->dispatch_job_id === null) {
            return false;
        }

        $handoff = DispatchHandoff::query()
            ->where('workspace_key', 'operations')
            ->where('legacy_dispatch_job_id', $reservation->dispatch_job_id)
            ->first(['id', 'workspace_key', 'source_type', 'source_id']);

        if ($handoff === null
            || $handoff->source_type !== DispatchSourceType::RentalReservation->value
            || (int) $handoff->source_id !== (int) $reservation->id) {
            return false;
        }

        return DispatchExecutionAttempt::query()
            ->where('handoff_id', $handoff->id)
            ->where('workspace_key', $handoff->workspace_key)
            ->where('status', DispatchAttemptStatus::Completed)
            ->whereNull('archived_at')
            ->exists();
    }
}
