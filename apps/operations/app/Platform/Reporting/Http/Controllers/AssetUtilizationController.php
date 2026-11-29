<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Reporting\AssetWeekly\AssetUtilizationQuery;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use App\Platform\Reporting\Http\Requests\AssetUtilizationRequest;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Http\JsonResponse;

/** Read-only weekly utilization (FR-AST-006) for one asset, used by the asset detail pane. */
final class AssetUtilizationController extends Controller
{
    public function show(
        AssetUtilizationRequest $request,
        OperationalAsset $operationalAsset,
        AssetUtilizationQuery $query,
    ): JsonResponse {
        // 404 rather than 403 so hidden assets are indistinguishable from missing ones.
        abort_unless(OperationalAsset::visibleTo($request->user())->whereKey($operationalAsset->id)->exists(), 404);

        return response()->json(
            ['data' => $query->forWeek($operationalAsset, AssetWeeklyReportBuilder::weekStart($request->validated('week')))],
            200,
            ['Cache-Control' => 'no-store, private'],
        );
    }
}
