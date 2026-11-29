<?php

namespace App\Platform\Workspace\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Notifications\Models\Notification;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Data\AssetUsageSource;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetStatusGuard;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class AdminOverrideController extends Controller
{
    public function emergencyAbortDispatch(
        Request $request,
        DispatchJob $dispatchJob,
        RecordAuditEvent $audit,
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

        DB::transaction(function () use ($dispatchJob, $actor, $validated, $beforeState, $audit, $statusGuard, $unitLinks): void {
            /** @var DispatchJob $job */
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($dispatchJob->id);

            if ($job->status->isTerminal()) {
                throw ValidationException::withMessages([
                    'status' => 'Terminal dispatch jobs cannot be force-aborted.',
                ]);
            }

            // 1. Release active personnel assignments
            DispatchPersonnelAssignment::query()
                ->where('dispatch_job_id', $job->id)
                ->whereNull('active_until')
                ->update(['active_until' => now()]);

            // 2. Release active asset assignments and transition asset status via guard
            $activeAssetAssignments = DispatchAssetAssignment::query()
                ->where('dispatch_job_id', $job->id)
                ->whereNull('active_until')
                ->lockForUpdate()
                ->get();

            foreach ($activeAssetAssignments as $assignment) {
                $assignment->update(['active_until' => now()]);
                $unitLinks->forAsset((int) $assignment->operational_asset_id, UnitLinkReleaseReason::Released);

                $lockedAsset = OperationalAsset::query()->lockForUpdate()->find($assignment->operational_asset_id);
                if ($lockedAsset instanceof OperationalAsset) {
                    $statusGuard->tryTransition($lockedAsset, AssetStatus::Available, new AssetUsageRequest(
                        assetId: (int) $lockedAsset->id,
                        usageType: AssetUsageType::AssetStatusChange,
                        targetStatus: AssetStatus::Available,
                        source: new AssetUsageSource('admin_override', (int) $job->id),
                    ));
                }
            }

            // 3. Set dispatch job status to cancelled with audit flag
            $abortReason = '[EMERGENCY ADMIN OVERRIDE] '.$validated['reason'];
            $job->transitionTo(DispatchStatus::Cancelled, [
                'cancelled_by' => $actor->id,
                'cancellation_reason' => $abortReason,
                'version' => $job->version + 1,
            ]);

            // Sync canonical execution attempt if present and non-terminal
            /** @var DispatchExecutionAttempt|null $attempt */
            $attempt = $job->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first()
                ?? $job->canonicalHandoff?->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first();
            if ($attempt !== null && ! $attempt->status->isTerminal()) {
                $attempt->update([
                    'status' => DispatchAttemptStatus::Cancelled,
                    'cancelled_by' => $actor->id,
                    'cancellation_reason' => $abortReason,
                    'version' => $attempt->version + 1,
                ]);
            }

            // 4. Record Audit Event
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

            // 5. Broadcast notification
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

        $beforeState = [
            'status' => $asset->status->value,
        ];

        DB::transaction(function () use ($asset, $actor, $validated, $beforeState, $audit, $statusGuard, $unitLinks): void {
            /** @var OperationalAsset $lockedAsset */
            $lockedAsset = OperationalAsset::query()->lockForUpdate()->findOrFail($asset->id);

            // 1. Release any active dispatch assignment and unit links
            DispatchAssetAssignment::query()
                ->where('operational_asset_id', $lockedAsset->id)
                ->whereNull('active_until')
                ->update(['active_until' => now()]);

            $unitLinks->forAsset((int) $lockedAsset->id, UnitLinkReleaseReason::SafetyLockout);

            // 2. Set asset status to Unavailable (Lockdown) via status guard
            $statusGuard->transition($lockedAsset, AssetStatus::Unavailable, new AssetUsageRequest(
                assetId: (int) $lockedAsset->id,
                usageType: AssetUsageType::AssetStatusChange,
                targetStatus: AssetStatus::Unavailable,
                source: new AssetUsageSource('admin_override', (int) $lockedAsset->id),
            ));

            // 3. Record Audit Event
            $audit->handle(
                actor: $actor,
                subject: $lockedAsset,
                action: 'asset.safety_lockdown',
                before: $beforeState,
                after: ['status' => $lockedAsset->status->value],
                reason: $validated['reason']
            );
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
}
