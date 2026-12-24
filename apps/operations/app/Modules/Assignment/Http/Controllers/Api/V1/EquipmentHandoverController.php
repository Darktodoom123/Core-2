<?php

namespace App\Modules\Assignment\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Actions\ClaimEquipmentHandover;
use App\Modules\Assignment\Actions\InitiateEquipmentHandover;
use App\Modules\Assignment\Http\Requests\Api\V1\ClaimHandoverByUnitRequest;
use App\Modules\Assignment\Http\Requests\Api\V1\ClaimHandoverRequest;
use App\Modules\Assignment\Http\Requests\Api\V1\InitiateHandoverRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use Illuminate\Http\JsonResponse;

final class EquipmentHandoverController extends Controller
{
    public function initiate(
        InitiateHandoverRequest $request,
        DispatchJob $dispatchJob,
        InitiateEquipmentHandover $action,
    ): JsonResponse {
        /** @var User $actor */
        $actor = $request->user();

        $payload = $action->handle($actor, $dispatchJob, $request->validated());

        return response()->json([
            'message' => 'Equipment handover initiated successfully.',
            'data' => $payload,
        ], 200);
    }

    public function claim(
        ClaimHandoverRequest $request,
        DispatchJob $dispatchJob,
        ClaimEquipmentHandover $action,
    ): JsonResponse {
        if (! $request->hasValidCredentials()) {
            return response()->json([
                'message' => 'Either handover_token or pin is required to claim equipment handover.',
            ], 422);
        }

        /** @var User $actor */
        $actor = $request->user();

        return $this->claimed($action->byJob(
            $actor,
            $dispatchJob,
            $request->filled('handover_token') ? (string) $request->input('handover_token') : null,
            $request->filled('pin') ? (string) $request->input('pin') : null,
        ));
    }

    /** A relief operator with no job on their phone claims by unit code and PIN. */
    public function claimByUnit(ClaimHandoverByUnitRequest $request, ClaimEquipmentHandover $action): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();

        return $this->claimed($action->byUnit(
            $actor,
            (string) $request->validated('asset_code'),
            (string) $request->validated('pin'),
        ));
    }

    /** @param array<string, mixed> $data */
    private function claimed(array $data): JsonResponse
    {
        return response()->json([
            'message' => 'Equipment handover claimed successfully. Asset bound to relief operator.',
            'data' => $data,
        ], 200);
    }
}
