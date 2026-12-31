<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\AssetWeekly\AssetSnapshotQuery;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/** Read-only next job, fuel and use of one asset this week (FR-AST-008), for the asset pane. */
final class AssetSnapshotController extends Controller
{
    public function show(Request $request, OperationalAsset $operationalAsset, AssetSnapshotQuery $query): JsonResponse
    {
        Gate::authorize('viewAny', OperationalAsset::class);

        /** @var User $user */
        $user = $request->user();
        // 404 rather than 403 so hidden assets are indistinguishable from missing ones.
        abort_unless($user->can('view', $operationalAsset), 404);

        return response()->json(
            ['data' => $query->forAsset($user, $operationalAsset)],
            200,
            ['Cache-Control' => 'no-store, private'],
        );
    }
}
