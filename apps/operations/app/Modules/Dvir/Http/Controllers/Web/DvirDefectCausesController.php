<?php

declare(strict_types=1);

namespace App\Modules\Dvir\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\Dvir\Queries\DvirDefectCausesQuery;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Support\FleetHistoryAssetFilter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Defects by cause over the last 90 days, for the assets the user can see (FR-DVR-005). */
final class DvirDefectCausesController extends Controller
{
    public function index(Request $request, DvirDefectCausesQuery $query): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json($query->forAssets(FleetHistoryAssetFilter::visibleAssetIds($user, $request)));
    }
}
