<?php

namespace App\Modules\Dvir\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Support\DvirHistoryPage;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Support\FleetHistoryAssetFilter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Fleet-wide DVIR log across every vehicle, crane and equipment asset the user can see (FR-DVR-003). */
final class FleetDvirHistoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $query = DvirInspection::query()
            ->with('operationalAsset')
            ->whereIn('operational_asset_id', FleetHistoryAssetFilter::visibleAssetIds($user, $request));

        return response()->json(DvirHistoryPage::respond($query, $request, withAsset: true));
    }
}
