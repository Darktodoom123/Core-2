<?php

namespace App\Modules\Dispatch\Actions;

use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class ArchiveDispatchJob
{
    public function __construct(
        private RecordAuditEvent $audit,
        private ?UnitLinkReleaser $unitLinks = null,
    ) {}

    public function handle(User $actor, DispatchJob $job, ?string $reason = null): DispatchJob
    {
        Gate::forUser($actor)->authorize('archive', $job);

        return DB::transaction(function () use ($actor, $job, $reason): DispatchJob {
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);
            Gate::forUser($actor)->authorize('archive', $job);

            if (in_array($job->status, [
                DispatchStatus::Dispatched,
                DispatchStatus::Accepted,
                DispatchStatus::EnRoute,
                DispatchStatus::Arrived,
                DispatchStatus::Working,
            ], true)) {
                throw ValidationException::withMessages([
                    'status' => 'Active field jobs cannot be archived. Cancel or complete the dispatch first.',
                ]);
            }

            $activePersonnelAssignments = $job->personnelAssignments()
                ->whereNull('active_until')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            $activeAssetAssignments = $job->assetAssignments()
                ->whereNull('active_until')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            $before = [
                ...$job->only(['status', 'version', 'deleted_at']),
                'active_personnel_assignment_ids' => $activePersonnelAssignments->modelKeys(),
                'active_asset_assignment_ids' => $activeAssetAssignments->modelKeys(),
            ];
            $trimmedReason = $reason !== null ? trim($reason) : null;
            $auditReason = $trimmedReason !== '' ? $trimmedReason : null;
            $now = now();

            $userIds = $activePersonnelAssignments->pluck('user_id')->map(static fn (mixed $id): int => (int) $id)->all();
            $assetIds = $activeAssetAssignments->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->all();

            $activePersonnelAssignments->each->update(['active_until' => $now]);
            $activeAssetAssignments->each->update(['active_until' => $now]);

            ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchJob(
                $job->id,
                UnitLinkReleaseReason::DispatchCancelled,
                $userIds,
                $assetIds,
            );
            EquipmentHandover::cancelPendingForJob($job->id);
            ApprovalRequest::closePendingForDispatch($job->id, $actor, 'Dispatch job was archived.', $this->audit);

            $job->update(['version' => $job->version + 1]);

            $job->delete();

            $this->audit->handle(
                $actor,
                $job,
                'dispatch.archived',
                $before,
                [
                    ...$job->only(['status', 'version']),
                    'deleted_at' => $job->deleted_at?->toIso8601String(),
                    'ended_at' => $now->toIso8601String(),
                ],
                $auditReason,
            );

            return $job;
        });
    }
}
