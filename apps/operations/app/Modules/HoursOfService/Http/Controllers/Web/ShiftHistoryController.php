<?php

namespace App\Modules\HoursOfService\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\HoursOfService\Queries\ShiftHistoryQuery;
use App\Platform\Identity\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Past and open operator shifts for office review of DOLE-OSHC hours. */
final class ShiftHistoryController extends Controller
{
    public function __invoke(Request $request, ShiftHistoryQuery $history): JsonResponse
    {
        /** @var User $viewer */
        $viewer = $request->user();

        abort_unless(ShiftHistoryQuery::canView($viewer), 403);

        return response()->json($history->handle($request));
    }
}
