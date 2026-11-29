<?php

namespace App\Modules\Dispatch\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Actions\ActivateDispatchJob;
use App\Modules\Dispatch\Actions\ArchiveDispatchJob;
use App\Modules\Dispatch\Actions\CancelDispatchJob;
use App\Modules\Dispatch\Actions\ReopenDispatchJob;
use App\Modules\Dispatch\Actions\RestoreDispatchJob;
use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Http\Requests\ActivateDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\ArchiveDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\CancelDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\ReopenDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\RestoreDispatchJobRequest;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Planning\Services\ProjectShiftLifecycle;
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
    ): RedirectResponse {
        $expectedVersion = (int) $request->validated('version');
        $attempt = $this->resolveV2Attempt($dispatchJob);

        if (config('dispatch.v2_commands_enabled') && $attempt !== null && $attempt->planVersions()->whereIn('status', ['approved', 'submitted'])->exists()) {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                reason: 'Activated via web workflow',
            );

            try {
                DB::transaction(function () use ($commands, $request, $attempt, $mutation, $dispatchJob): void {
                    $commands->dispatch($request->user(), $attempt, $mutation);
                    $dispatchJob->transitionTo(DispatchStatus::Dispatched, [
                        'activated_by' => $request->user()->id,
                        'version' => $attempt->fresh()->version,
                    ]);
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $dispatchJob, $attempt);
            }
        } else {
            $activatedJob = $action->handle($request->user(), $dispatchJob, $expectedVersion);
            if ($attempt !== null) {
                $attempt->update([
                    'status' => DispatchAttemptStatus::Dispatched,
                    'activated_by' => $request->user()->id,
                    'version' => $activatedJob->version,
                ]);
            }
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
    ): RedirectResponse {
        $expectedVersion = (int) $request->validated('version');
        $reason = (string) $request->validated('reason');
        $attempt = $this->resolveV2Attempt($dispatchJob);

        if (ProjectShift::query()->where('dispatch_job_id', $dispatchJob->id)->exists()) {
            $job = $projectLifecycle->cancel($request->user(), $dispatchJob, $expectedVersion, $reason);
        } elseif (config('dispatch.v2_commands_enabled') && $attempt !== null) {
            try {
                $job = $this->underJobVersion($dispatchJob, $expectedVersion, function (DispatchJob $locked) use ($commands, $request, $attempt, $reason): DispatchJob {
                    $commands->cancel($request->user(), $attempt, DispatchV2Mutation::forVersion(
                        expectedVersion: $attempt->fresh()->version,
                        reason: $reason,
                    ));
                    $locked->transitionTo(DispatchStatus::Cancelled, [
                        'cancelled_by' => $request->user()->id,
                        'cancellation_reason' => $reason,
                        'version' => $locked->version + 1,
                    ]);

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
    ): RedirectResponse {
        $expectedVersion = (int) $request->validated('version');
        $reason = (string) $request->validated('reason');
        $attempt = $this->resolveV2Attempt($dispatchJob);

        if (ProjectShift::query()->where('dispatch_job_id', $dispatchJob->id)->exists()) {
            $job = $projectLifecycle->reopen($request->user(), $dispatchJob, $expectedVersion, $reason);
        } elseif (config('dispatch.v2_commands_enabled') && $attempt !== null) {
            try {
                $job = $this->underJobVersion($dispatchJob, $expectedVersion, function (DispatchJob $locked) use ($commands, $request, $attempt, $reason): DispatchJob {
                    $commands->reopen($request->user(), $attempt, DispatchV2Mutation::forVersion(
                        expectedVersion: $attempt->fresh()->version,
                        reason: $reason,
                    ));
                    $locked->transitionTo(DispatchStatus::Draft, [
                        'cancelled_by' => null,
                        'cancellation_reason' => null,
                        'version' => $locked->version + 1,
                    ]);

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
    ): RedirectResponse {
        $attempt = $this->resolveV2Attempt($dispatchJob);
        $reason = $request->validated('reason');

        if (config('dispatch.v2_commands_enabled') && $attempt !== null) {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $attempt->version,
                reason: $reason,
            );

            try {
                // Archive the attempt, close open assignments, and soft-delete the job together, or neither.
                DB::transaction(function () use ($commands, $request, $attempt, $mutation, $dispatchJob): void {
                    $commands->archive($request->user(), $attempt, $mutation);
                    $now = now();
                    $dispatchJob->personnelAssignments()->whereNull('active_until')->update(['active_until' => $now]);
                    $dispatchJob->assetAssignments()->whereNull('active_until')->update(['active_until' => $now]);
                    $dispatchJob->delete();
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
     * The page works with the dispatch job's version, so a stale submit is rejected on that.
     * The execution attempt keeps its own counter, which crew, plan and offer edits made
     * before activation do not advance, so the V2 command is given the attempt's own
     * current version instead of the page's.
     *
     * @template T
     *
     * @param  callable(DispatchJob): T  $callback
     * @return T
     */
    private function underJobVersion(DispatchJob $dispatchJob, int $expectedVersion, callable $callback): mixed
    {
        return DB::transaction(function () use ($dispatchJob, $expectedVersion, $callback) {
            $locked = DispatchJob::query()->whereKey($dispatchJob->getKey())->lockForUpdate()->firstOrFail();

            if ($locked->version !== $expectedVersion) {
                throw new VersionConflictException(
                    'The dispatch changed. Refresh and review the current state before trying again.',
                    $locked->version,
                );
            }

            return $callback($locked);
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
