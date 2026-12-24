<?php

namespace App\Modules\Rental\Actions;

use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Modules\Rental\Support\RentalAuditSnapshot;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchCancellationNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class CancelRentalReservation
{
    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly UnitLinkReleaser $unitLinkReleaser,
    ) {}

    public function handle(User $actor, RentalReservation $reservation, string $reason): RentalReservation
    {
        Gate::forUser($actor)->authorize(PermissionName::RentalCancel->value);

        $trimmedReason = trim($reason);
        if ($trimmedReason === '') {
            throw ValidationException::withMessages([
                'reason' => 'A cancellation reason is required.',
            ]);
        }

        return DB::transaction(function () use ($actor, $reservation, $trimmedReason): RentalReservation {
            $locked = RentalReservation::query()->lockForUpdate()->findOrFail($reservation->id);
            Gate::forUser($actor)->authorize(PermissionName::RentalCancel->value);

            if (! $locked->status->canCancel()) {
                throw ValidationException::withMessages([
                    'status' => 'Only requested or reserved rentals can be cancelled.',
                ]);
            }

            $now = CarbonImmutable::now();
            $before = RentalAuditSnapshot::fromReservation($locked);

            $openOperatorAssignmentIds = $locked->operatorAssignments()
                ->where('active_until', '>', $now)
                ->orderBy('id')
                ->lockForUpdate()
                ->pluck('id');
            if ($openOperatorAssignmentIds->isNotEmpty()) {
                $locked->operatorAssignments()
                    ->whereKey($openOperatorAssignmentIds)
                    ->update(['active_until' => $now]);
            }

            if ($locked->dispatch_job_id !== null) {
                $this->cancelLinkedDispatch($actor, $locked, $trimmedReason, $now);
            }

            $locked->update([
                'status' => RentalReservationStatus::Cancelled,
                'cancelled_by' => $actor->id,
                'cancelled_at' => $now,
                'cancellation_reason' => $trimmedReason,
            ]);

            $this->audit->handle(
                $actor,
                $locked,
                'rental_reservation.cancelled',
                $before,
                RentalAuditSnapshot::fromReservation($locked->fresh()),
                $trimmedReason,
            );

            return $locked->fresh(['items.asset', 'client', 'operatorAssignments']);
        });
    }

    private function cancelLinkedDispatch(
        User $actor,
        RentalReservation $reservation,
        string $trimmedReason,
        CarbonImmutable $now,
    ): void {
        $dispatchJobId = (int) $reservation->dispatch_job_id;

        // Global lock order: DispatchHandoff -> DispatchExecutionAttempt -> DispatchJob -> Dispatch*Assignments -> User -> OperationalAsset -> UnitLink.
        $handoffIds = DispatchHandoff::query()
            ->where('legacy_dispatch_job_id', $dispatchJobId)
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all();

        $attempts = DispatchExecutionAttempt::query()
            ->whereNull('archived_at')
            ->whereNotIn('status', [
                DispatchAttemptStatus::Completed->value,
                DispatchAttemptStatus::Cancelled->value,
            ])
            ->where(function ($query) use ($dispatchJobId, $handoffIds): void {
                $query->where('legacy_dispatch_job_id', $dispatchJobId);
                if ($handoffIds !== []) {
                    $query->orWhereIn('handoff_id', $handoffIds);
                }
            })
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $job = DispatchJob::query()->lockForUpdate()->find($dispatchJobId);

        if (! $job instanceof DispatchJob || $job->trashed() || $job->status->isTerminal()) {
            return;
        }

        $personnelAssignments = $job->personnelAssignments()
            ->where(function ($query) use ($now): void {
                $query->whereNull('active_until')->orWhere('active_until', '>', $now);
            })
            ->orderBy('id')
            ->lockForUpdate()
            ->get();
        $userIds = $personnelAssignments->pluck('user_id')
            ->filter()
            ->map(static fn (mixed $id): int => (int) $id)
            ->unique()
            ->values()
            ->all();
        sort($userIds);

        if ($personnelAssignments->isNotEmpty()) {
            $job->personnelAssignments()
                ->whereKey($personnelAssignments->modelKeys())
                ->update(['active_until' => $now]);
        }

        $assetAssignments = $job->assetAssignments()
            ->where(function ($query) use ($now): void {
                $query->whereNull('active_until')->orWhere('active_until', '>', $now);
            })
            ->orderBy('id')
            ->lockForUpdate()
            ->get();
        $assetIds = $assetAssignments->pluck('operational_asset_id')
            ->filter()
            ->map(static fn (mixed $id): int => (int) $id)
            ->unique()
            ->values()
            ->all();
        sort($assetIds);

        if ($assetAssignments->isNotEmpty()) {
            $job->assetAssignments()
                ->whereKey($assetAssignments->modelKeys())
                ->update(['active_until' => $now]);
        }

        $pendingHandoverIds = EquipmentHandover::query()
            ->where('dispatch_job_id', $job->id)
            ->pending()
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id');
        if ($pendingHandoverIds->isNotEmpty()) {
            EquipmentHandover::query()
                ->whereKey($pendingHandoverIds)
                ->update(['cancelled_at' => $now]);
        }

        $affectedUsers = $userIds !== []
            ? User::query()->whereKey($userIds)->orderBy('id')->lockForUpdate()->get()
            : collect();

        if ($assetIds !== []) {
            OperationalAsset::query()->whereKey($assetIds)->orderBy('id')->lockForUpdate()->get();
        }

        $pairCount = max(count($assetIds), count($userIds));
        for ($i = 0; $i < $pairCount; $i++) {
            $assetId = $assetIds[$i] ?? null;
            $userId = $userIds[$i] ?? null;

            if ($assetId !== null && $userId !== null) {
                $this->unitLinkReleaser->forAssetOrUser($assetId, $userId, UnitLinkReleaseReason::Released);
            } elseif ($assetId !== null) {
                $this->unitLinkReleaser->forAsset($assetId, UnitLinkReleaseReason::Released);
            } elseif ($userId !== null) {
                $this->unitLinkReleaser->forUser($userId, UnitLinkReleaseReason::Released);
            }
        }

        $dispatchReason = "Rental {$reservation->reference} cancelled: {$trimmedReason}";
        $jobBefore = $job->only(['status', 'version', 'cancelled_by', 'cancellation_reason']);
        $job->cancelled_at = $now;
        $job->transitionTo(DispatchStatus::Cancelled, [
            'cancelled_by' => $actor->id,
            'cancellation_reason' => $dispatchReason,
            'version' => $job->version + 1,
        ]);

        foreach ($attempts as $attempt) {
            if ($attempt->status->canTransitionTo(DispatchAttemptStatus::Cancelled)) {
                $attempt->update([
                    'status' => DispatchAttemptStatus::Cancelled,
                    'cancelled_by' => $actor->id,
                    'cancellation_reason' => $dispatchReason,
                    'version' => $attempt->version + 1,
                ]);
            }
        }

        $this->audit->handle(
            $actor,
            $job,
            'dispatch.cancelled',
            $jobBefore,
            $job->only(['status', 'version', 'cancelled_by', 'cancellation_reason']),
            $dispatchReason,
        );

        DB::afterCommit(static function () use ($job, $affectedUsers, $dispatchReason): void {
            foreach ($affectedUsers as $user) {
                if ($user->isAccountActive()) {
                    SendQueuedNotificationJob::dispatch(
                        $user,
                        new DispatchCancellationNotification($job, $dispatchReason),
                    );
                }
            }
        });
    }
}
