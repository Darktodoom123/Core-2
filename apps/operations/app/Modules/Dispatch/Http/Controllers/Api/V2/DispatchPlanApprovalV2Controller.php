<?php

namespace App\Modules\Dispatch\Http\Controllers\Api\V2;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Commands\DispatchV2Commands;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Http\Requests\Api\V2\GrantEmergencyOverrideV2Request;
use App\Modules\Dispatch\Http\Requests\Api\V2\SubmitPlanV2Request;
use App\Modules\Dispatch\Http\Resources\V2\DispatchEmergencyOverrideResource;
use App\Modules\Dispatch\Http\Resources\V2\DispatchJobV2Resource;
use App\Modules\Dispatch\Http\Resources\V2\DispatchPlanVersionResource;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Idempotency\Services\IdempotentCommandService;
use App\Platform\Identity\Models\User;
use App\Shared\Http\Exceptions\VersionConflictException;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class DispatchPlanApprovalV2Controller extends Controller
{
    public function submitPlan(
        SubmitPlanV2Request $request,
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
        $actionName = 'dispatch_v2.plan.submit';
        $expectedVersion = (int) $request->validated('version');

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $request): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: $request->validated('reason'),
                payload: ['snapshot' => (array) $request->validated('snapshot')],
            );

            try {
                $plan = $commands->submitPlan($actor, $attempt, $mutation);
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            return response()->json([
                'data' => [
                    'plan' => (new DispatchPlanVersionResource($plan))->resolve(),
                    'job' => (new DispatchJobV2Resource($dispatchJob->fresh()))->resolve(),
                ],
            ]);
        };

        if ($commandId !== null) {
            return $idempotency->process($actor, $commandId, $actionName, $expectedVersion, $execute, $request->all());
        }

        return $execute();
    }

    public function grantEmergencyOverride(
        GrantEmergencyOverrideV2Request $request,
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
        $actionName = 'dispatch_v2.override.grant';
        $expectedVersion = (int) $request->validated('version');

        $execute = function () use ($actor, $attempt, $dispatchJob, $commands, $expectedVersion, $commandId, $request): JsonResponse {
            $mutation = DispatchV2Mutation::forVersion(
                expectedVersion: $expectedVersion,
                idempotencyKey: $commandId,
                reason: (string) $request->validated('reason'),
                payload: array_filter([
                    'blocker_codes' => $request->validated('blocker_codes'),
                    'expires_at' => $request->validated('expires_at'),
                    'plan_version_id' => $request->validated('plan_version_id'),
                ], static fn (mixed $value): bool => $value !== null),
            );

            try {
                $override = $commands->grantEmergencyOverride($actor, $attempt, $mutation);
            } catch (DispatchV2CommandException $e) {
                $this->handleCommandException($e, $attempt, $dispatchJob);
            }

            return response()->json([
                'data' => [
                    'override' => (new DispatchEmergencyOverrideResource($override))->resolve(),
                    'job' => (new DispatchJobV2Resource($dispatchJob->fresh()))->resolve(),
                ],
            ]);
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

    private function handleCommandException(
        DispatchV2CommandException $e,
        DispatchExecutionAttempt $attempt,
        DispatchJob $job
    ): never {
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
