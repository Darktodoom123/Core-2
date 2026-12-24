<?php

namespace App\Modules\Dispatch\Actions;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Services\DispatchPreTripGate;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class TransitionDispatchJob
{
    public function __construct(
        private RecordAuditEvent $audit,
        private DispatchPreTripGate $preTripGate,
        private ?UnitLinkReleaser $unitLinks = null,
    ) {}

    public function handle(User $actor, DispatchJob $job, DispatchStatus $next, int $version): DispatchJob
    {
        return DB::transaction(function () use ($actor, $job, $next, $version): DispatchJob {
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);

            $assignment = $job->personnelAssignments()
                ->open()
                ->where('user_id', $actor->id)
                ->lockForUpdate()
                ->first();
            Gate::forUser($actor)->authorize('updateOwnStatus', $job);

            if ($job->version !== $version) {
                throw ValidationException::withMessages([
                    'version' => 'This dispatch changed after you opened it. Refresh and review the current status before trying again.',
                ]);
            }

            // Older clients send "accepted" as a job status. Acceptance now lives on
            // the crew member's assignment, so record it there and leave the job
            // status alone, matching the V2 flow.
            if ($next === DispatchStatus::Accepted && $job->status === DispatchStatus::Dispatched) {
                return $this->acceptOwnAssignment($actor, $job, $assignment);
            }

            if ($job->status->nextFieldStatus() !== $next) {
                throw ValidationException::withMessages([
                    'status' => 'That step is not available from the current dispatch status. Refresh and use the next action shown.',
                ]);
            }

            if (in_array($next, [DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working], true)) {
                $lockedOut = $this->preTripGate->lockedOutAssetCodes($job);
                if ($lockedOut !== []) {
                    throw ValidationException::withMessages([
                        'assets' => 'Dispatch cannot continue while assigned asset '.implode(', ', $lockedOut).' is locked out for maintenance or unavailable.',
                    ]);
                }
            }

            if ($next === DispatchStatus::EnRoute) {
                if ($assignment?->response_status !== AssignmentResponse::Accepted) {
                    throw ValidationException::withMessages([
                        'assignment' => 'Accept your assignment before starting the route.',
                    ]);
                }

                if ($this->preTripGate->requiresActiveAsset($job)) {
                    throw ValidationException::withMessages([
                        'assets' => 'Assign an active asset before starting the route or work.',
                    ]);
                }

                $missing = $this->preTripGate->missingAssetCodes($job);
                if ($missing !== []) {
                    throw ValidationException::withMessages([
                        'dvir' => 'Complete a signed, defect-free pre-trip DVIR for '.implode(', ', $missing).' before starting the route or work.',
                    ]);
                }
            }

            if ($next === DispatchStatus::Working && $this->preTripGate->requiresActiveAsset($job)) {
                throw ValidationException::withMessages([
                    'assets' => 'Assign an active asset before starting the route or work.',
                ]);
            }

            $before = $job->only(['status', 'version']);
            $job->transitionTo($next, ['version' => $job->version + 1]);

            if ($next === DispatchStatus::Completed) {
                $userIds = $job->personnelAssignments()->whereNull('active_until')->orderBy('id')->pluck('user_id')->all();
                $assetIds = $job->assetAssignments()->whereNull('active_until')->orderBy('id')->pluck('operational_asset_id')->all();
                ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchJob(
                    $job->id,
                    UnitLinkReleaseReason::DispatchCompleted,
                    $userIds,
                    $assetIds,
                );
                EquipmentHandover::cancelPendingForJob($job->id);
                ApprovalRequest::closePendingForDispatch($job->id, $actor, 'Dispatch job was completed.', $this->audit);
            }

            $this->audit->handle($actor, $job, 'dispatch.status_updated', $before, $job->only(['status', 'version']));

            return $job->refresh();
        });
    }

    private function acceptOwnAssignment(User $actor, DispatchJob $job, ?DispatchPersonnelAssignment $assignment): DispatchJob
    {
        if ($assignment === null || $assignment->response_status === AssignmentResponse::Rejected) {
            throw ValidationException::withMessages([
                'assignment' => 'You do not have an open assignment to accept on this dispatch.',
            ]);
        }

        if ($assignment->response_status === AssignmentResponse::Accepted) {
            return $job;
        }

        $before = $assignment->only(['response_status', 'responded_at']);
        $assignment->update(['response_status' => AssignmentResponse::Accepted, 'responded_at' => now()]);
        $job->update(['version' => $job->version + 1]);
        $this->audit->handle($actor, $assignment, 'dispatch.assignment_accepted', $before, $assignment->only(['response_status', 'responded_at']));

        return $job->refresh();
    }
}
