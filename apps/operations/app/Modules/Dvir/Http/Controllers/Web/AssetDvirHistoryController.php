<?php

namespace App\Modules\Dvir\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\Dvir\Support\DvirHistoryPage;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AssetDvirHistoryController extends Controller
{
    public function index(Request $request, OperationalAsset $operationalAsset): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        abort_unless(
            OperationalAsset::query()
                ->whereKey($operationalAsset->getKey())
                ->visibleTo($user)
                ->exists(),
            404,
        );

        return response()->json(
            DvirHistoryPage::respond($operationalAsset->dvirInspections()->getQuery(), $request),
        );
    }
}
