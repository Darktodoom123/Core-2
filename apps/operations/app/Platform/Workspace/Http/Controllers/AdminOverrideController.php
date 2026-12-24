<?php

namespace App\Platform\Workspace\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Notifications\Actions\NotifyOffice;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Notifications\OfficeAlertNotification;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Data\AssetUsageSource;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use App\Shared\Assets\Services\OperationalAssetStatusGuard;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class AdminOverrideController extends Controller
{
    public function emergencyAbortDispatch(
        Request $request,
        DispatchJob $dispatchJob,
        RecordAuditEvent $audit,
        OperationalAssetAvailability $availability,
        OperationalAssetStatusGuard $statusGuard,
        UnitLinkReleaser $unitLinks,
    ): JsonResponse|RedirectResponse {
        $actor = $request->user();
        abort_unless($actor->hasRole(RoleName::SystemAdministrator->value) || $actor->can(PermissionName::SystemConfigure->value), 403);

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:6', 'max:500'],
        ]);

        $beforeState = [
            'status' => $dispatchJob->status->value,
            'cancellation_reason' => $dispatchJob->cancellation_reason,
            'version' => $dispatchJob->version,
        ];

        DB::transaction(function () use ($dispatchJob, $actor, $validated, $beforeState, $audit, $availability, $statusGuard, $unitLinks): void {
            $now = now();

            // Pre-read and lock V2 handoff/attempts before DispatchJob to follow global lock order.
            $handoffId = DispatchHandoff::query()
                ->where('legacy_dispatch_job_id', $dispatchJob->id)
                ->value('id');
            if ($handoffId !== null) {
                DispatchHandoff::query()->whereKey($handoffId)->lockForUpdate()->first();
            }

            $attemptIds = DispatchExecutionAttempt::query()
                ->where('legacy_dispatch_job_id', $dispatchJob->id)
                ->when($handoffId !== null, static fn ($query) => $query->orWhere('handoff_id', $handoffId))
                ->orderBy('id')
                ->pluck('id')
                ->all();
            /** @var Collection<int, DispatchExecutionAttempt> $lockedAttempts */
            $lockedAttempts = $attemptIds !== []
                ? DispatchExecutionAttempt::query()->whereIn('id', $attemptIds)->orderBy('id')->lockForUpdate()->get()
                : collect();

            /** @var DispatchJob $job */
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($dispatchJob->id);

            if ($job->status->isTerminal()) {
                throw ValidationException::withMessages([
                    'status' => 'Terminal dispatch jobs cannot be force-aborted.',
                ]);
            }

            // 1. Lock and close active personnel assignments (ascending ID order)
            $activePersonnelAssignments = DispatchPersonnelAssignment::query()
                ->where('dispatch_job_id', $job->id)
                ->whereNull('active_until')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            /** @var list<int> $personnelUserIds */
            $personnelUserIds = $activePersonnelAssignments
                ->pluck('user_id')
                ->map(static fn (int|string $id): int => (int) $id)
                ->unique()
                ->values()
                ->all();
            if ($activePersonnelAssignments->isNotEmpty()) {
                DispatchPersonnelAssignment::query()
                    ->whereIn('id', $activePersonnelAssignments->pluck('id')->all())
                    ->update(['active_until' => $now]);
            }

            // 2. Lock and close active asset assignments (ascending ID order)
            $activeAssetAssignments = DispatchAssetAssignment::query()
                ->where('dispatch_job_id', $job->id)
                ->whereNull('active_until')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            /** @var list<int> $assetIds */
            $assetIds = $activeAssetAssignments
                ->pluck('operational_asset_id')
                ->map(static fn (int|string $id): int => (int) $id)
                ->unique()
                ->values()
                ->all();
            if ($activeAssetAssignments->isNotEmpty()) {
                DispatchAssetAssignment::query()
                    ->whereIn('id', $activeAssetAssignments->pluck('id')->all())
                    ->update(['active_until' => $now]);
            }

            // 3. Lock ALL assets ascending FIRST, then release UnitLinks in one ascending-ID query
            $lockedAssets = $availability->lockAssetsForUpdate($assetIds);
            $unitLinks->forDispatchJob(
                (int) $job->id,
                UnitLinkReleaseReason::DispatchCancelled,
                $personnelUserIds,
                $assetIds,
            );

            // Cancel any pending equipment handovers for this job
            EquipmentHandover::query()
                ->where('dispatch_job_id', $job->id)
                ->whereNull('claimed_at')
                ->whereNull('cancelled_at')
                ->update(['cancelled_at' => $now]);
            ApprovalRequest::closePendingForDispatch((int) $job->id, $actor, 'Dispatch job was emergency aborted.', $audit);

            foreach ($lockedAssets as $lockedAsset) {
                if ($lockedAsset->trashed()) {
                    continue;
                }

                $statusGuard->tryTransition($lockedAsset, AssetStatus::Available, new AssetUsageRequest(
                    assetId: (int) $lockedAsset->id,
                    usageType: AssetUsageType::AssetStatusChange,
                    targetStatus: AssetStatus::Available,
                    source: new AssetUsageSource('admin_override', (int) $job->id),
                ));
            }

            // 4. Set dispatch job status to cancelled with audit flag
            $abortReason = '[EMERGENCY ADMIN OVERRIDE] '.$validated['reason'];
            $job->transitionTo(DispatchStatus::Cancelled, [
                'cancelled_by' => $actor->id,
                'cancellation_reason' => $abortReason,
                'version' => $job->version + 1,
            ]);

            // Sync canonical execution attempt if present and non-terminal
            /** @var DispatchExecutionAttempt|null $attempt */
            $attempt = $lockedAttempts
                ->sortByDesc(static fn (DispatchExecutionAttempt $item): array => [$item->attempt_number, $item->id])
                ->first();
            if ($attempt !== null && ! $attempt->status->isTerminal()) {
                $attempt->update([
                    'status' => DispatchAttemptStatus::Cancelled,
                    'cancelled_by' => $actor->id,
                    'cancellation_reason' => $abortReason,
                    'version' => $attempt->version + 1,
                ]);
            }

            // 5. Record Audit Event
            $audit->handle(
                actor: $actor,
                subject: $job,
                action: 'dispatch.emergency_abort',
                before: $beforeState,
                after: [
                    'status' => $job->status->value,
                    'cancellation_reason' => $job->cancellation_reason,
                    'version' => $job->version,
                ],
                reason: $validated['reason']
            );

            // 6. Broadcast notification
            Notification::query()->create([
                'notifiable_type' => $actor->getMorphClass(),
                'notifiable_id' => $actor->id,
                'dispatch_job_id' => $job->id,
                'type' => 'dispatch_emergency_aborted',
                'status' => 'unread',
                'data' => [
                    'title' => 'Dispatch Emergency Aborted',
                    'message' => "Job {$job->reference} was force-aborted by Administrator {$actor->name}.",
                    'reason' => $validated['reason'],
                ],
            ]);
        });

        $message = 'Dispatch job force-aborted successfully. All assigned personnel and equipment have been released.';

        if ($request->header('X-Inertia')) {
            return back()->with('flash', [
                'tone' => 'success',
                'message' => $message,
            ]);
        }

        return response()->json([
            'message' => $message,
            'job' => $dispatchJob->refresh(),
        ]);
    }

    public function safetyLockdownAsset(
        Request $request,
        OperationalAsset $asset,
        RecordAuditEvent $audit,
        OperationalAssetStatusGuard $statusGuard,
        UnitLinkReleaser $unitLinks,
        NotifyOffice $notifyOffice,
    ): JsonResponse|RedirectResponse {
        $actor = $request->user();
        abort_unless(
            $actor->hasRole(RoleName::SystemAdministrator->value)
            || $actor->hasRole(RoleName::OperationsManager->value)
            || $actor->can(PermissionName::SystemConfigure->value),
            403
        );

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:6', 'max:500'],
        ]);

        DB::transaction(function () use ($asset, $actor, $validated, $audit, $statusGuard, $unitLinks, $notifyOffice): void {
            $now = now();

            // Pre-read affected dispatch jobs so we follow global lock order:
            // DispatchHandoff -> DispatchExecutionAttempt -> DispatchJob -> DispatchAssetAssignment -> OperationalAsset -> UnitLink.
            /** @var list<int> $affectedJobIds */
            $affectedJobIds = DispatchAssetAssignment::query()
                ->where('operational_asset_id', $asset->id)
                ->whereNull('active_until')
                ->pluck('dispatch_job_id')
                ->map(static fn (int|string $id): int => (int) $id)
                ->unique()
                ->sort()
                ->values()
                ->all();

            /** @var Collection<int, DispatchHandoff> $lockedHandoffs */
            $lockedHandoffs = collect();
            /** @var Collection<int, DispatchExecutionAttempt> $lockedAttempts */
            $lockedAttempts = collect();
            /** @var Collection<int, DispatchJob> $lockedJobs */
            $lockedJobs = collect();
            /** @var Collection<int, DispatchAssetAssignment> $activeAssignments */
            $activeAssignments = collect();

            if ($affectedJobIds !== []) {
                /** @var list<int> $handoffIds */
                $handoffIds = DispatchHandoff::query()
                    ->whereIn('legacy_dispatch_job_id', $affectedJobIds)
                    ->orderBy('id')
                    ->pluck('id')
                    ->map(static fn (int|string $id): int => (int) $id)
                    ->all();

                if ($handoffIds !== []) {
                    $lockedHandoffs = DispatchHandoff::query()
                        ->whereIn('id', $handoffIds)
                        ->orderBy('id')
                        ->lockForUpdate()
                        ->get();
                }

                $lockedAttempts = DispatchExecutionAttempt::query()
                    ->where(static function ($query) use ($affectedJobIds, $handoffIds): void {
                        $query->whereIn('legacy_dispatch_job_id', $affectedJobIds);
                        if ($handoffIds !== []) {
                            $query->orWhereIn('handoff_id', $handoffIds);
                        }
                    })
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();

                $lockedJobs = DispatchJob::query()
                    ->whereIn('id', $affectedJobIds)
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();

                $activeAssignments = DispatchAssetAssignment::query()
                    ->where('operational_asset_id', $asset->id)
                    ->whereIn('dispatch_job_id', $affectedJobIds)
                    ->whereNull('active_until')
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();
            }

            /** @var OperationalAsset $lockedAsset */
            $lockedAsset = OperationalAsset::query()->lockForUpdate()->findOrFail($asset->id);
            $beforeState = ['status' => $lockedAsset->status->value];

            // 1. Close active dispatch assignments, release unit links, and cancel pending handovers
            if ($activeAssignments->isNotEmpty()) {
                DispatchAssetAssignment::query()
                    ->whereIn('id', $activeAssignments->pluck('id')->all())
                    ->update(['active_until' => $now]);
            }

            $unitLinks->forAsset((int) $lockedAsset->id, UnitLinkReleaseReason::SafetyLockout);

            EquipmentHandover::query()
                ->where('asset_code', $lockedAsset->code)
                ->whereNull('claimed_at')
                ->whereNull('cancelled_at')
                ->update(['cancelled_at' => $now]);

            // 2. Set asset status to Unavailable (Lockdown) via status guard
            $statusGuard->transition($lockedAsset, AssetStatus::Unavailable, new AssetUsageRequest(
                assetId: (int) $lockedAsset->id,
                usageType: AssetUsageType::AssetStatusChange,
                targetStatus: AssetStatus::Unavailable,
                source: new AssetUsageSource('admin_override', (int) $lockedAsset->id),
            ));

            // 3. Record asset Audit Event
            $audit->handle(
                actor: $actor,
                subject: $lockedAsset,
                action: 'asset.safety_lockdown',
                before: $beforeState,
                after: ['status' => $lockedAsset->status->value],
                reason: $validated['reason']
            );

            // 4. Bump versions, audit, and notify office for each affected non-terminal dispatch job
            /** @var array<int, bool> $bumpedAttemptIds */
            $bumpedAttemptIds = [];
            $handoffsByJobId = $lockedHandoffs->groupBy('legacy_dispatch_job_id');

            foreach ($lockedJobs as $affectedJob) {
                if ($affectedJob->status->isTerminal()) {
                    continue;
                }

                $previousVersion = (int) $affectedJob->version;
                $affectedJob->update(['version' => $previousVersion + 1]);

                /** @var list<int> $jobHandoffIds */
                $jobHandoffIds = $handoffsByJobId->get($affectedJob->id, collect())
                    ->pluck('id')
                    ->map(static fn (int|string $id): int => (int) $id)
                    ->all();

                foreach ($lockedAttempts as $attempt) {
                    if (isset($bumpedAttemptIds[$attempt->id]) || $attempt->status->isTerminal()) {
                        continue;
                    }

                    $belongsToJob = $attempt->legacy_dispatch_job_id === $affectedJob->id
                        || ($jobHandoffIds !== [] && in_array($attempt->handoff_id, $jobHandoffIds, true));

                    if ($belongsToJob) {
                        $attempt->update(['version' => $attempt->version + 1]);
                        $bumpedAttemptIds[$attempt->id] = true;
                    }
                }

                $remainingActiveAssetsCount = DispatchAssetAssignment::query()
                    ->where('dispatch_job_id', $affectedJob->id)
                    ->whereNull('active_until')
                    ->count();

                $audit->handle(
                    actor: $actor,
                    subject: $affectedJob,
                    action: 'dispatch.asset_locked_down',
                    before: ['version' => $previousVersion],
                    after: [
                        'version' => $affectedJob->version,
                        'asset_id' => (int) $lockedAsset->id,
                        'asset_code' => $lockedAsset->code,
                        'reason' => $validated['reason'],
                        'remaining_active_assets_count' => $remainingActiveAssetsCount,
                    ],
                    reason: $validated['reason'],
                );

                $isUrgent = $remainingActiveAssetsCount === 0;
                $alertMessage = $isUrgent
                    ? "URGENT: {$lockedAsset->code} on dispatch {$affectedJob->reference} was placed on safety lockdown with no active assets remaining."
                    : "{$lockedAsset->code} on dispatch {$affectedJob->reference} was placed on safety lockdown ({$remainingActiveAssetsCount} active asset(s) remaining).";

                $notifyOffice->afterCommit(
                    [PermissionName::DispatchViewAll],
                    new OfficeAlertNotification(
                        event: 'dispatch.asset_locked_down',
                        message: $alertMessage,
                        context: [
                            'dispatch_job_id' => (int) $affectedJob->id,
                            'dispatch_reference' => $affectedJob->reference,
                            'operational_asset_id' => (int) $lockedAsset->id,
                            'asset_code' => $lockedAsset->code,
                            'remaining_active_assets_count' => $remainingActiveAssetsCount,
                            'urgent' => $isUrgent,
                        ],
                    ),
                    "dispatch.asset_locked_down:{$affectedJob->id}:{$lockedAsset->id}:{$affectedJob->version}",
                );
            }
        });

        $message = "Asset {$asset->code} placed on Emergency Safety Lockdown. Assignment eligibility revoked.";

        // The Fleet workspace submits this through an Inertia form, which needs a redirect, not JSON.
        if ($request->header('X-Inertia')) {
            return back()->with('flash', [
                'tone' => 'success',
                'message' => $message,
            ]);
        }

        return response()->json([
            'message' => $message,
            'asset' => $asset->refresh(),
        ]);
    }

    public function releaseUnitLink(
        Request $request,
        OperationalAsset $asset,
        RecordAuditEvent $audit,
        UnitLinkReleaser $unitLinks,
    ): JsonResponse|RedirectResponse {
        $actor = $request->user();
        abort_unless(
            $actor->hasRole(RoleName::SystemAdministrator->value)
            || $actor->hasRole(RoleName::OperationsManager->value)
            || $actor->can(PermissionName::AssignmentsOverride->value)
            || $actor->can(PermissionName::SystemConfigure->value),
            403
        );

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:6', 'max:500'],
        ]);

        $releasedLinks = DB::transaction(function () use ($asset, $actor, $validated, $audit, $unitLinks): Collection {
            /** @var OperationalAsset $lockedAsset */
            $lockedAsset = OperationalAsset::query()->lockForUpdate()->findOrFail($asset->id);
            $released = $unitLinks->forAsset((int) $lockedAsset->id, UnitLinkReleaseReason::OfficeOverride);

            if ($released->isNotEmpty()) {
                $first = $released->first();
                $audit->handle(
                    actor: $actor,
                    subject: $lockedAsset,
                    action: 'fleet.unit_link_force_released',
                    before: [
                        'unit_link_ids' => $released->pluck('id')->all(),
                        'user_ids' => $released->pluck('user_id')->all(),
                        'dispatch_job_id' => $first->dispatch_job_id,
                    ],
                    after: [
                        'released_count' => $released->count(),
                        'release_reason' => UnitLinkReleaseReason::OfficeOverride->value,
                    ],
                    reason: $validated['reason'],
                );
            }

            return $released;
        });

        $released = $releasedLinks->isNotEmpty();
        $message = $released
            ? "Unit link for {$asset->code} was force-released."
            : "No open unit link found for {$asset->code}.";

        if ($request->header('X-Inertia')) {
            return back()->with('flash', [
                'tone' => $released ? 'success' : 'warning',
                'message' => $message,
            ]);
        }

        return response()->json([
            'message' => $message,
            'released' => $released,
        ]);
    }
}
