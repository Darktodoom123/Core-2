<?php

namespace App\Shared\Assets\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Support\FleetHistoryAssetFilter;
use App\Shared\Support\KeysetPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Fleet-wide workshop inspection log (FR-AST-003): every recorded inspection, newest first. */
final class FleetInspectionHistoryController extends Controller
{
    private const RESULTS = ['all', 'passed', 'failed', 'conditional'];

    private const TYPES = ['all', 'pre_operation', 'post_operation', 'maintenance', 'safety', 'post_repair'];

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $result = $request->query('result', 'all');
        abort_unless(is_string($result) && in_array($result, self::RESULTS, true), 422);
        $type = $request->query('type', 'all');
        abort_unless(is_string($type) && in_array($type, self::TYPES, true), 422);

        $query = Inspection::query()
            ->with(['asset', 'technician:id,name'])
            ->whereNotNull('completed_at')
            ->whereIn('operational_asset_id', FleetHistoryAssetFilter::visibleAssetIds($user, $request))
            ->when($result !== 'all', fn ($q) => $q->where('result', $result))
            ->when($type !== 'all', fn ($q) => $q->where('type', $type));
        FleetHistoryAssetFilter::applyDays($query, $request, 'completed_at');

        return response()->json(KeysetPage::respond(
            $query,
            $request,
            'completed_at',
            static fn (Inspection $inspection): array => [
                'id' => (int) $inspection->id,
                'type' => $inspection->type,
                'result' => $inspection->result,
                'checklist' => $inspection->checklist ?? [],
                'findings' => $inspection->findings,
                'completed_at' => $inspection->completed_at?->toIso8601String(),
                'technician_name' => $inspection->technician?->name,
                'asset' => FleetHistoryAssetFilter::assetRef($inspection->asset),
            ],
        ));
    }
}
