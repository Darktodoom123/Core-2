<?php

namespace App\Modules\HoursOfService\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\HoursOfService\Actions\ForceCloseOperatorShiftAction;
use App\Modules\HoursOfService\Http\Requests\ForceCloseShiftRequest;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Queries\ShiftHistoryQuery;
use App\Platform\Identity\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;

final class ForceCloseShiftController extends Controller
{
    public function __invoke(
        ForceCloseShiftRequest $request,
        OperatorShift $operatorShift,
        ForceCloseOperatorShiftAction $action,
        ShiftHistoryQuery $history,
    ): JsonResponse {
        /** @var User $actor */
        $actor = $request->user();
        $validated = $request->validated();
        $endedAt = isset($validated['ended_at']) && is_string($validated['ended_at'])
            ? CarbonImmutable::parse($validated['ended_at'])
            : null;

        $closed = $action->execute(
            actor: $actor,
            shift: $operatorShift,
            reason: (string) $validated['reason'],
            endedAt: $endedAt,
        );

        return response()->json([
            'data' => $history->serialize($closed, CarbonImmutable::now()),
            'message' => 'Operator shift force-closed without certification.',
        ]);
    }
}
