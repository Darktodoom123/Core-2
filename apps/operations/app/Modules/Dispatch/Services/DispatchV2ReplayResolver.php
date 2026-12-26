<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use Illuminate\Database\Eloquent\Model;

/**
 * Resolves the stored result of a replayed (idempotent) dispatch command and checks
 * command results, for DispatchV2CommandService.
 */
final class DispatchV2ReplayResolver
{
    /** @param array<string, mixed> $payload */
    public function replayAttempt(array $payload, string $workspaceKey): DispatchExecutionAttempt
    {
        $id = $payload['resource_id'] ?? null;
        $result = is_numeric($id)
            ? DispatchExecutionAttempt::query()->whereKey((int) $id)->where('workspace_key', $workspaceKey)->first()
            : null;

        if (! $result instanceof DispatchExecutionAttempt) {
            throw new DispatchV2CommandException(DispatchV2CommandCode::ObjectNotFound, 'The requested dispatch is not available.', status: 404);
        }

        return $result;
    }

    /** @param array<string, mixed> $payload */
    public function replayPlan(array $payload, string $workspaceKey): DispatchPlanVersion
    {
        $id = $payload['resource_id'] ?? null;
        $result = is_numeric($id) ? DispatchPlanVersion::query()->whereKey((int) $id)->where('workspace_key', $workspaceKey)->first() : null;
        if (! $result instanceof DispatchPlanVersion) {
            throw new DispatchV2CommandException(DispatchV2CommandCode::ObjectNotFound, 'The requested plan is not available.', status: 404);
        }

        return $result;
    }

    public function asAttempt(Model $result): DispatchExecutionAttempt
    {
        return $result instanceof DispatchExecutionAttempt ? $result : throw new DispatchV2CommandException(DispatchV2CommandCode::InvalidCommand, 'The command returned an invalid dispatch result.');
    }

    public function asPlan(Model $result): DispatchPlanVersion
    {
        return $result instanceof DispatchPlanVersion ? $result : throw new DispatchV2CommandException(DispatchV2CommandCode::InvalidCommand, 'The command returned an invalid plan result.');
    }
}
