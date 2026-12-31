<?php

namespace App\Modules\Dispatch\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Dispatch\Actions\ActivateDispatchJob;
use App\Modules\Dispatch\Actions\ArchiveDispatchJob;
use App\Modules\Dispatch\Actions\CancelDispatchJob;
use App\Modules\Dispatch\Actions\ReopenDispatchJob;
use App\Modules\Dispatch\Actions\RestoreDispatchJob;
use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Http\Requests\ActivateDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\ArchiveDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\CancelDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\ReopenDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\RestoreDispatchJobRequest;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Planning\Services\ProjectShiftLifecycle;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Notifications\DispatchCancellationNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Shared\Http\Exceptions\VersionConflictException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class DispatchWorkflowController extends Controller
{
    public function activate(
        ActivateDispatchJobRequest $request,
        DispatchJob $dispatchJob,
        ActivateDispatchJob $action,
        DispatchV2Commands $commands,
        RecordAuditEvent $audit,
        CraneTypeConfirmations $craneTypes,
    ): RedirectResponse {
        $expectedVersion = (int) $request->validated('version');
        $craneTypeConfirmations = $request->validated('crane_type_confirmations', []);
        $attempt = $this->resolveV2Attempt($dispatchJob);

        if (config('dispatch.v2_commands_enabled') && $attempt !== null && $attempt->planVersions()->whereIn('status', ['approved', 'submitted'])->exists()) {
            try {
                $this->underAttemptAndJobVersion($dispatchJob, $attempt, $expectedVersion, function (DispatchJob $locked, DispatchExecutionAttempt $lockedAttempt) use ($commands, $request, $audit, $craneTypes, $craneTypeConfirmations): void {
                    $commands->dispatch($request->user(), $lockedAttempt, DispatchV2Mutation::forVersion(
                        expectedVersion: $lockedAttempt->version,
                        reason: 'Activated via web workflow',
                    ));
                    $confirmed = $craneTypes->assertActivation($locked, $craneTypes->current($locked, $lockedAttempt), $craneTypeConfirmations);

                    $before = $locked->only(['status', 'version']);
                    $locked->transitionTo(DispatchStatus::Dispatched, [
                        'activated_by' => $request->user()->id,
                        'version' => $locked->version + 1,
                    ]);

                    $audit->handle(
                        $request->user(),
                        $locked,
                        'dispatch.activated',
                        $before,
                        $locked->only(['status', 'version']),
                    );
                    $craneTypes->recordConfirmed($request->user(), $locked, $confirmed, 'activate');
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $dispatchJob, $attempt);
            }
        } else {
            $action->handle($request->user(), $dispatchJob, $expectedVersion, $attempt, $craneTypeConfirmations);
        }

        return to_route('dispatch-jobs.show', $dispatchJob)->with('flash', [
            'tone' => 'success',
            'message' => "Dispatch {$dispatchJob->reference} was activated.",
        ]);
    }

    public function cancel(
        CancelDispatchJobRequest $request,
        DispatchJob $dispatchJob,
        CancelDispatchJob $action,
        DispatchV2Commands $commands,
        ProjectShiftLifecycle $projectLifecycle,
        RecordAuditEvent $audit,
    ): RedirectResponse {
        $expectedVersion = (int) $request->validated('version');
        $reason = trim((string) $request->validated('reason'));
        $attempt = $this->resolveV2Attempt($dispatchJob);

        if (ProjectShift::query()->where('dispatch_job_id', $dispatchJob->id)->exists()) {
            $job = $projectLifecycle->cancel($request->user(), $dispatchJob, $expectedVersion, $reason);
        } elseif (config('dispatch.v2_commands_enabled') && $attempt !== null) {
            try {
                $job = $this->underAttemptAndJobVersion($dispatchJob, $attempt, $expectedVersion, function (DispatchJob $locked, DispatchExecutionAttempt $lockedAttempt) use ($commands, $request, $reason, $audit): DispatchJob {
                    $now = now()->toImmutable();
                    $affectedPersonnel = $locked->personnelAssignments()
                        ->whereNull('active_until')
                        ->orderBy('id')
                        ->with('user')
                        ->get();

                    $commands->cancel($request->user(), $lockedAttempt, DispatchV2Mutation::forVersion(
                        expectedVersion: $lockedAttempt->version,
                        reason: $reason,
                    ));

                    $before = $locked->only(['status', 'version', 'cancelled_by', 'cancellation_reason']);
                    $locked->cancelled_at = $now;
                    $locked->transitionTo(DispatchStatus::Cancelled, [
                        'cancelled_by' => $request->user()->id,
                        'cancellation_reason' => $reason,
                        'version' => $locked->version + 1,
                    ]);

                    $audit->handle(
                        $request->user(),
                        $locked,
                        'dispatch.cancelled',
                        $before,
                        $locked->only(['status', 'version', 'cancelled_by', 'cancellation_reason']),
                        $reason,
                    );

                    DB::afterCommit(function () use ($locked, $affectedPersonnel, $reason): void {
                        foreach ($affectedPersonnel as $assignment) {
                            $user = $assignment->user;
                            if ($user && $user->isAccountActive()) {
                                SendQueuedNotificationJob::dispatch(
                                    $user,
                                    new DispatchCancellationNotification($locked, $reason)
                                );
                            }
                        }
                    });

                    return $locked->fresh();
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $dispatchJob, $attempt);
            }
        } else {
            $job = $action->handle(
                $request->user(),
                $dispatchJob,
                $reason,
                $expectedVersion,
            );
        }

        return to_route('dispatch-jobs.show', $job)->with('flash', [
            'tone' => 'warning',
            'message' => "Dispatch {$job->reference} was cancelled.",
        ]);
    }

    public function reopen(
        ReopenDispatchJobRequest $request,
        DispatchJob $dispatchJob,
        ReopenDispatchJob $action,
        DispatchV2Commands $commands,
        ProjectShiftLifecycle $projectLifecycle,
        RecordAuditEvent $audit,
    ): RedirectResponse {
        $expectedVersion = (int) $request->validated('version');
        $rawReason = $request->validated('reason');
        $reason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;
        $attempt = $this->resolveV2Attempt($dispatchJob);

        if (ProjectShift::query()->where('dispatch_job_id', $dispatchJob->id)->exists()) {
            $job = $projectLifecycle->reopen($request->user(), $dispatchJob, $expectedVersion, $reason);
        } elseif (config('dispatch.v2_commands_enabled') && $attempt !== null) {
            try {
                $job = $this->underAttemptAndJobVersion($dispatchJob, $attempt, $expectedVersion, function (DispatchJob $locked, DispatchExecutionAttempt $lockedAttempt) use ($commands, $request, $reason, $audit): DispatchJob {
                    $commands->reopen($request->user(), $lockedAttempt, DispatchV2Mutation::forVersion(
                        expectedVersion: $lockedAttempt->version,
                        reason: $reason,
                    ));

                    $before = $locked->only(['status', 'version', 'cancelled_by', 'cancellation_reason']);
                    $locked->transitionTo(DispatchStatus::Draft, [
                        'cancelled_by' => null,
                        'cancellation_reason' => null,
                        'version' => $locked->version + 1,
                    ]);

                    $audit->handle(
                        $request->user(),
                        $locked,
                        'dispatch.reopened',
                        $before,
                        $locked->only(['status', 'version', 'cancelled_by', 'cancellation_reason']),
                        $reason,
                    );

                    return $locked->fresh();
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $dispatchJob, $attempt);
            }
        } else {
            $job = $action->handle(
                $request->user(),
                $dispatchJob,
                $reason,
                $expectedVersion,
            );
        }

        return to_route('dispatch-jobs.show', $job)->with('flash', [
            'tone' => 'success',
            'message' => "Dispatch {$job->reference} was reopened as draft.",
        ]);
    }

    public function archive(
        ArchiveDispatchJobRequest $request,
        DispatchJob $dispatchJob,
        ArchiveDispatchJob $action,
        DispatchV2Commands $commands,
        RecordAuditEvent $audit,
    ): RedirectResponse {
        $attempt = $this->resolveV2Attempt($dispatchJob);
        $rawReason = $request->validated('reason');
        $reason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;

        if (config('dispatch.v2_commands_enabled') && $attempt !== null) {
            try {
                // Archive the attempt, close open assignments, and soft-delete the job together, or neither.
                DB::transaction(function () use ($commands, $request, $attempt, $reason, $dispatchJob, $audit): void {
                    $handoff = DispatchHandoff::query()->whereKey($attempt->handoff_id)->lockForUpdate()->first();
                    $lockedAttempt = DispatchExecutionAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
                    $locked = DispatchJob::query()->whereKey($dispatchJob->getKey())->lockForUpdate()->firstOrFail();

                    if (in_array($locked->status, [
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

                    $activePersonnelIds = $locked->personnelAssignments()->whereNull('active_until')->orderBy('id')->pluck('id')->all();
                    $activeAssetIds = $locked->assetAssignments()->whereNull('active_until')->orderBy('id')->pluck('id')->all();
                    $before = [
                        ...$locked->only(['status', 'version', 'deleted_at']),
                        'active_personnel_assignment_ids' => $activePersonnelIds,
                        'active_asset_assignment_ids' => $activeAssetIds,
                    ];

                    $mutation = DispatchV2Mutation::forVersion(
                        expectedVersion: $lockedAttempt->version,
                        reason: $reason,
                    );
                    $commands->archive($request->user(), $lockedAttempt, $mutation);

                    $now = now();
                    $locked->personnelAssignments()->whereNull('active_until')->update(['active_until' => $now]);
                    $locked->assetAssignments()->whereNull('active_until')->update(['active_until' => $now]);
                    $locked->update(['version' => $locked->version + 1]);
                    $locked->delete();

                    $audit->handle(
                        $request->user(),
                        $locked,
                        'dispatch.archived',
                        $before,
                        [
                            ...$locked->only(['status', 'version']),
                            'deleted_at' => $locked->deleted_at?->toIso8601String(),
                            'ended_at' => $now->toIso8601String(),
                        ],
                        $reason,
                    );
                    unset($handoff);
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $dispatchJob, $attempt);
            }
        } else {
            $action->handle(
                $request->user(),
                $dispatchJob,
                $reason,
            );
        }

        return to_route('home')->with('flash', [
            'tone' => 'info',
            'message' => "Dispatch {$dispatchJob->reference} was archived.",
        ]);
    }

    public function restore(
        RestoreDispatchJobRequest $request,
        int $dispatchJob,
        RestoreDispatchJob $action,
    ): RedirectResponse {
        $job = $action->handle(
            $request->user(),
            $dispatchJob,
            $request->validated('reason'),
        );

        return to_route('dispatch-jobs.show', $job)->with('flash', [
            'tone' => 'success',
            'message' => "Dispatch {$job->reference} was restored.",
        ]);
    }

    /**
     * Lock in canonical global order: DispatchHandoff -> DispatchExecutionAttempt -> DispatchJob.
     *
     * @template T
     *
     * @param  callable(DispatchJob, DispatchExecutionAttempt): T  $callback
     * @return T
     */
    private function underAttemptAndJobVersion(
        DispatchJob $dispatchJob,
        DispatchExecutionAttempt $attempt,
        int $expectedVersion,
        callable $callback,
    ): mixed {
        return DB::transaction(function () use ($dispatchJob, $attempt, $expectedVersion, $callback) {
            $handoff = DispatchHandoff::query()->whereKey($attempt->handoff_id)->lockForUpdate()->first();
            $lockedAttempt = DispatchExecutionAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
            $locked = DispatchJob::query()->whereKey($dispatchJob->getKey())->lockForUpdate()->firstOrFail();

            if ($locked->version !== $expectedVersion) {
                throw new VersionConflictException(
                    'The dispatch changed. Refresh and review the current state before trying again.',
                    $locked->version,
                );
            }

            unset($handoff);

            return $callback($locked, $lockedAttempt);
        });
    }

    private function resolveV2Attempt(DispatchJob $job): ?DispatchExecutionAttempt
    {
        return $job->canonicalHandoff?->attempts()->latest('attempt_number')->first()
            ?? $job->currentAttempt
            ?? $job->attempts()->latest('attempt_number')->first();
    }

    private function handleCommandException(
        DispatchV2CommandException $e,
        DispatchJob $dispatchJob,
        DispatchExecutionAttempt $attempt,
    ): never {
        if ($e->getErrorCode() === DispatchV2CommandCode::StaleVersion) {
            throw new VersionConflictException(
                $e->getMessage(),
                $attempt->fresh()->version,
            );
        }

        if ($e->getErrorCode() === DispatchV2CommandCode::Forbidden) {
            abort(403, $e->getMessage());
        }

        throw ValidationException::withMessages([
            'status' => [$e->getMessage()],
        ]);
    }
}
