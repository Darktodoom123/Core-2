<?php

namespace App\Modules\Dispatch\Http\Controllers\Api\V2;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Http\Requests\Api\V2\ArchiveDispatchJobV2Request;
use App\Modules\Dispatch\Http\Requests\Api\V2\CancelDispatchJobV2Request;
use App\Modules\Dispatch\Http\Requests\Api\V2\DispatchV2ActionRequest;
use App\Modules\Dispatch\Http\Requests\Api\V2\ProgressDispatchJobV2Request;
use App\Modules\Dispatch\Http\Requests\Api\V2\ReopenDispatchJobV2Request;
use App\Modules\Dispatch\Http\Resources\V2\DispatchJobV2Resource;
use App\Modules\Dispatch\Http\Resources\V2\DispatchReadinessResource;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Idempotency\Services\IdempotentCommandService;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchCancellationNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Shared\Http\Exceptions\VersionConflictException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class DispatchJobV2Controller extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        /** @var User $actor */
        $actor = $request->user();

        Gate::forUser($actor)->authorize('viewAny', DispatchJob::class);

        $query = DispatchJob::query()
            ->with([
                'currentAttempt.designatedLeadOffer.user',
                'currentAttempt.activePlanVersion',
                'currentAttempt.offers.user',
                'attempts.designatedLeadOffer.user',
            ])
            ->latest('id');

        if (! $actor->can(PermissionName::DispatchViewAll->value)) {
            $query->where(function ($q) use ($actor): void {
                $q->whereIn('id', DispatchPersonnelAssignment::query()
                    ->open()
                    ->where('user_id', $actor->id)
                    ->select('dispatch_job_id'))
                    ->orWhereHas('attempts.offers', function ($oq) use ($actor): void {
                        $oq->where('user_id', $actor->id)
                            ->whereIn('status', [
                                DispatchAssignmentOfferStatus::Offered->value,
                                DispatchAssignmentOfferStatus::Accepted->value,
                            ]);
                    });
            });
        }

        $jobs = $query->paginate(25);

        return DispatchJobV2Resource::collection($jobs);
    }

    public function show(Request $request, DispatchJob $dispatchJob, DispatchV2Commands $commands): DispatchJobV2Resource
    {
        /** @var User $actor */
        $actor = $request->user();

        $this->authorizeView($actor, $dispatchJob);

        $attempt = $this->resolveAttempt($dispatchJob);
        $readiness = null;

        if ($attempt !== null) {
            try {
                $readiness = $commands->readiness($actor, $attempt);
            } catch (\Throwable) {
                // Return resource without readiness if query fails
            }
        }

        return (new DispatchJobV2Resource($dispatchJob->load([
            'currentAttempt.designatedLeadOffer.user',
            'currentAttempt.activePlanVersion.approvals',
            'currentAttempt.offers.user',
        ])))->additional(['readiness' => $readiness]);
    }

    public function readiness(Request $request, DispatchJob $dispatchJob, DispatchV2Commands $commands): DispatchReadinessResource
    {
        /** @var User $actor */
        $actor = $request->user();

        $this->authorizeView($actor, $dispatchJob);

        $attempt = $this->resolveAttempt($dispatchJob);
        if ($attempt === null) {
            abort(404, 'No execution attempt found for dispatch job.');
        }

        $readiness = $commands->readiness($actor, $attempt);
        $plan = $attempt->activePlanVersion ?? $attempt->planVersions()->latest('version')->first();

        return (new DispatchReadinessResource($readiness))->additional([
            'plan_status' => $plan !== null ? $plan->status->value : null,
        ]);
    }

    public function dispatch(
        DispatchV2ActionRequest $request,
        DispatchJob $dispatchJob,
        DispatchV2Commands $commands,
        IdempotentCommandService $idempotency,
        CraneTypeConfirmations $craneTypes,
    ): Response {
        /** @var User $actor */
        $actor = $request->user();

        $attempt = $this->resolveAttempt($dispatchJob);
        if ($attempt === null) {
            abort(404, 'No execution attempt found for dispatch job.');
        }

        $commandId = $idempotency->resolveCommandId($request);
        $actionName = 'dispatch_v2.dispatch';
        $expectedVersion = (int) $request->validated('version');

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $request, $craneTypes): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: $request->validated('reason'),
            );

            try {
                DB::transaction(function () use ($commands, $actor, $attempt, $mutation, $dispatchJob, $craneTypes): void {
                    $updatedAttempt = $commands->dispatch($actor, $attempt, $mutation);
                    $dispatchJob->transitionTo(DispatchStatus::Dispatched, [
                        'activated_by' => $actor->id,
                        'version' => $updatedAttempt->version,
                    ]);
                    $craneTypes->recordUnconfirmed($actor, $dispatchJob, $craneTypes->current($dispatchJob, $updatedAttempt), 'api_v2_dispatch');
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            return (new DispatchJobV2Resource($dispatchJob->fresh([
                'currentAttempt.designatedLeadOffer.user',
                'currentAttempt.activePlanVersion',
                'currentAttempt.offers.user',
            ])))->response();
        };

        if ($commandId !== null) {
            return $idempotency->process($actor, $commandId, $actionName, $expectedVersion, $execute, $request->all());
        }

        return $execute();
    }

    public function progress(
        ProgressDispatchJobV2Request $request,
        DispatchJob $dispatchJob,
        DispatchV2Commands $commands,
        IdempotentCommandService $idempotency
    ): Response {
        /** @var User $actor */
        $actor = $request->user();

        $attempt = $this->resolveAttempt($dispatchJob);
        if ($attempt === null) {
            abort(404, 'No execution attempt found for dispatch job.');
        }

        $commandId = $idempotency->resolveCommandId($request);
        $actionName = 'dispatch_v2.progress';
        $expectedVersion = (int) $request->validated('version');
        $nextStatus = DispatchAttemptStatus::from((string) $request->validated('status'));

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $nextStatus, $request): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: $request->validated('reason'),
            );

            try {
                DB::transaction(function () use ($commands, $actor, $attempt, $nextStatus, $mutation, $dispatchJob): void {
                    $updatedAttempt = $commands->progress($actor, $attempt, $nextStatus, $mutation);
                    $dispatchJob->transitionTo(DispatchStatus::from($nextStatus->value), [
                        'version' => $updatedAttempt->version,
                    ]);
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            return (new DispatchJobV2Resource($dispatchJob->fresh([
                'currentAttempt.designatedLeadOffer.user',
                'currentAttempt.activePlanVersion',
                'currentAttempt.offers.user',
            ])))->response();
        };

        if ($commandId !== null) {
            return $idempotency->process($actor, $commandId, $actionName, $expectedVersion, $execute, $request->all());
        }

        return $execute();
    }

    public function cancel(
        CancelDispatchJobV2Request $request,
        DispatchJob $dispatchJob,
        DispatchV2Commands $commands,
        IdempotentCommandService $idempotency,
        RecordAuditEvent $audit,
    ): Response {
        /** @var User $actor */
        $actor = $request->user();

        $attempt = $this->resolveAttempt($dispatchJob);
        if ($attempt === null) {
            abort(404, 'No execution attempt found for dispatch job.');
        }

        $commandId = $idempotency->resolveCommandId($request);
        $actionName = 'dispatch_v2.cancel';
        $expectedVersion = (int) $request->validated('version');
        $reason = trim((string) $request->validated('reason'));

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $reason, $audit): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: $reason,
            );

            try {
                DB::transaction(function () use ($commands, $actor, $attempt, $mutation, $dispatchJob, $reason, $audit): void {
                    $handoff = DispatchHandoff::query()->whereKey($attempt->handoff_id)->lockForUpdate()->first();
                    $lockedAttempt = DispatchExecutionAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
                    $lockedJob = DispatchJob::query()->whereKey($dispatchJob->id)->lockForUpdate()->firstOrFail();

                    $now = now()->toImmutable();
                    $affectedPersonnel = $lockedJob->personnelAssignments()
                        ->whereNull('active_until')
                        ->orderBy('id')
                        ->with('user')
                        ->get();

                    $updatedAttempt = $commands->cancel($actor, $lockedAttempt, $mutation);

                    $before = $lockedJob->only(['status', 'version', 'cancelled_by', 'cancellation_reason']);
                    $lockedJob->cancelled_at = $now;
                    $lockedJob->transitionTo(DispatchStatus::Cancelled, [
                        'cancelled_by' => $actor->id,
                        'cancellation_reason' => $reason,
                        'version' => $updatedAttempt->version,
                    ]);

                    $audit->handle(
                        $actor,
                        $lockedJob,
                        'dispatch.cancelled',
                        $before,
                        $lockedJob->only(['status', 'version', 'cancelled_by', 'cancellation_reason']),
                        $reason,
                    );

                    DB::afterCommit(function () use ($lockedJob, $affectedPersonnel, $reason): void {
                        foreach ($affectedPersonnel as $assignment) {
                            $user = $assignment->user;
                            if ($user && $user->isAccountActive()) {
                                SendQueuedNotificationJob::dispatch(
                                    $user,
                                    new DispatchCancellationNotification($lockedJob, $reason)
                                );
                            }
                        }
                    });
                    unset($handoff);
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            return (new DispatchJobV2Resource($dispatchJob->fresh([
                'currentAttempt.designatedLeadOffer.user',
                'currentAttempt.activePlanVersion',
                'currentAttempt.offers.user',
            ])))->response();
        };

        if ($commandId !== null) {
            return $idempotency->process($actor, $commandId, $actionName, $expectedVersion, $execute, $request->all());
        }

        return $execute();
    }

    public function reopen(
        ReopenDispatchJobV2Request $request,
        DispatchJob $dispatchJob,
        DispatchV2Commands $commands,
        IdempotentCommandService $idempotency,
        RecordAuditEvent $audit,
    ): Response {
        /** @var User $actor */
        $actor = $request->user();

        $attempt = $this->resolveAttempt($dispatchJob);
        if ($attempt === null) {
            abort(404, 'No execution attempt found for dispatch job.');
        }

        $commandId = $idempotency->resolveCommandId($request);
        $actionName = 'dispatch_v2.reopen';
        $expectedVersion = (int) $request->validated('version');
        $rawReason = $request->validated('reason');
        $reason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $reason, $audit): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: $reason,
            );

            try {
                DB::transaction(function () use ($commands, $actor, $attempt, $mutation, $dispatchJob, $reason, $audit): void {
                    $handoff = DispatchHandoff::query()->whereKey($attempt->handoff_id)->lockForUpdate()->first();
                    $lockedAttempt = DispatchExecutionAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
                    $lockedJob = DispatchJob::query()->whereKey($dispatchJob->id)->lockForUpdate()->firstOrFail();

                    $replacement = $commands->reopen($actor, $lockedAttempt, $mutation);

                    $before = $lockedJob->only(['status', 'version', 'cancelled_by', 'cancellation_reason']);
                    $lockedJob->transitionTo(DispatchStatus::Draft, [
                        'cancelled_by' => null,
                        'cancellation_reason' => null,
                        'version' => $replacement->version,
                    ]);

                    $audit->handle(
                        $actor,
                        $lockedJob,
                        'dispatch.reopened',
                        $before,
                        $lockedJob->only(['status', 'version', 'cancelled_by', 'cancellation_reason']),
                        $reason,
                    );
                    unset($handoff);
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            return (new DispatchJobV2Resource($dispatchJob->fresh([
                'currentAttempt.designatedLeadOffer.user',
                'currentAttempt.activePlanVersion',
                'currentAttempt.offers.user',
            ])))->response();
        };

        if ($commandId !== null) {
            return $idempotency->process($actor, $commandId, $actionName, $expectedVersion, $execute, $request->all());
        }

        return $execute();
    }

    public function archive(
        ArchiveDispatchJobV2Request $request,
        DispatchJob $dispatchJob,
        DispatchV2Commands $commands,
        IdempotentCommandService $idempotency,
        RecordAuditEvent $audit,
    ): Response {
        /** @var User $actor */
        $actor = $request->user();

        $attempt = $this->resolveAttempt($dispatchJob);
        if ($attempt === null) {
            abort(404, 'No execution attempt found for dispatch job.');
        }

        $commandId = $idempotency->resolveCommandId($request);
        $actionName = 'dispatch_v2.archive';
        $expectedVersion = (int) $request->validated('version');
        $rawReason = $request->validated('reason');
        $reason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $reason, $audit): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: $reason,
            );

            try {
                DB::transaction(function () use ($commands, $actor, $attempt, $mutation, $dispatchJob, $reason, $audit): void {
                    $handoff = DispatchHandoff::query()->whereKey($attempt->handoff_id)->lockForUpdate()->first();
                    $lockedAttempt = DispatchExecutionAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
                    $lockedJob = DispatchJob::query()->whereKey($dispatchJob->id)->lockForUpdate()->firstOrFail();

                    if (in_array($lockedJob->status, [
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

                    $activePersonnelIds = $lockedJob->personnelAssignments()->whereNull('active_until')->orderBy('id')->pluck('id')->all();
                    $activeAssetIds = $lockedJob->assetAssignments()->whereNull('active_until')->orderBy('id')->pluck('id')->all();
                    $before = [
                        ...$lockedJob->only(['status', 'version', 'deleted_at']),
                        'active_personnel_assignment_ids' => $activePersonnelIds,
                        'active_asset_assignment_ids' => $activeAssetIds,
                    ];

                    $commands->archive($actor, $lockedAttempt, $mutation);

                    $now = now();
                    $lockedJob->personnelAssignments()->whereNull('active_until')->update(['active_until' => $now]);
                    $lockedJob->assetAssignments()->whereNull('active_until')->update(['active_until' => $now]);
                    $lockedJob->update(['version' => $lockedJob->version + 1]);
                    if (! $lockedJob->trashed()) {
                        $lockedJob->delete();
                    }

                    $audit->handle(
                        $actor,
                        $lockedJob,
                        'dispatch.archived',
                        $before,
                        [
                            ...$lockedJob->only(['status', 'version']),
                            'deleted_at' => $lockedJob->deleted_at?->toIso8601String(),
                            'ended_at' => $now->toIso8601String(),
                        ],
                        $reason,
                    );
                    unset($handoff);
                });
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            $freshJob = DispatchJob::withTrashed()->with([
                'currentAttempt.designatedLeadOffer.user',
                'currentAttempt.activePlanVersion',
                'currentAttempt.offers.user',
            ])->findOrFail($dispatchJob->id);

            return (new DispatchJobV2Resource($freshJob))->response();
        };

        if ($commandId !== null) {
            return $idempotency->process($actor, $commandId, $actionName, $expectedVersion, $execute, $request->all());
        }

        return $execute();
    }

    private function resolveAttempt(DispatchJob $job): ?DispatchExecutionAttempt
    {
        return $job->canonicalHandoff?->attempts()->latest('attempt_number')->first()
            ?? $job->currentAttempt
            ?? $job->attempts()->latest('attempt_number')->first();
    }

    private function authorizeView(User $actor, DispatchJob $job): void
    {
        Gate::forUser($actor)->authorize('viewV2', $job);
    }

    private function handleCommandException(
        DispatchV2CommandException $e,
        DispatchExecutionAttempt $attempt,
        DispatchJob $job
    ): never {
        if ($e->getErrorCode() === DispatchV2CommandCode::NotReady) {
            throw ValidationException::withMessages([
                'readiness' => [$e->getMessage()],
            ]);
        }

        if ($e->getErrorCode() === DispatchV2CommandCode::StaleVersion) {
            throw new VersionConflictException(
                $e->getMessage(),
                $attempt->fresh()->version,
                (new DispatchJobV2Resource($job->fresh()))->resolve()
            );
        }

        if ($e->getErrorCode() === DispatchV2CommandCode::Forbidden) {
            abort(403, $e->getMessage());
        }

        abort($e->status, $e->getMessage());
    }
}
