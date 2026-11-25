<?php

namespace App\Modules\Dvir\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Support\DvirHistoryPage;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Fleet-wide DVIR log across every vehicle, crane and equipment asset the user can see (FR-DVR-003). */
final class FleetDvirHistoryController extends Controller
{
    private const CATEGORIES = ['all', 'tower_cranes', 'mobile_cranes', 'heavy_equipment', 'transport'];

    private const MAX_SEARCH_LENGTH = 100;

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $scope = $request->query('scope', 'all');
        abort_unless(is_string($scope) && ($scope === 'all' || WorkspaceAssetsQuery::scope($scope) !== null), 422);

        $category = $request->query('category', 'all');
        abort_unless(is_string($category) && in_array($category, self::CATEGORIES, true), 422);

        $search = $request->query('search', '');
        abort_unless(is_string($search) && mb_strlen($search) <= self::MAX_SEARCH_LENGTH, 422);
        $search = trim($search);

        $query = DvirInspection::query()
            ->with('operationalAsset')
            ->whereIn('operational_asset_id', $this->visibleAssetIds($user, $scope, $category, $search));

        return response()->json(DvirHistoryPage::respond($query, $request, withAsset: true));
    }

    /**
     * Ids of the non-deleted assets this user may see that match the filters.
     *
     * @return Builder<OperationalAsset>
     */
    private function visibleAssetIds(User $user, string $scope, string $category, string $search): Builder
    {
        $assets = OperationalAsset::query()->select('id')->visibleTo($user);
        WorkspaceAssetsQuery::applyScope($assets, $scope);
        WorkspaceAssetsQuery::applyCategoryFilter($assets, $category);

        if ($search !== '') {
            // Bound parameter; a stray % or _ only widens matches within the visible set.
            $term = '%'.mb_strtolower($search).'%';
            $assets->where(function (Builder $match) use ($term): void {
                $match->whereRaw('LOWER(code) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(name) LIKE ?', [$term]);
            });
        }

        return $assets;
    }
}
