<?php

namespace App\Shared\Assets\Support;

use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/**
 * The asset filters shared by the fleet-wide history logs (DVIR, workshop
 * inspections, maintenance): visibility, asset group, equipment type and an
 * asset code or name search. Unknown values are rejected with 422.
 */
final class FleetHistoryAssetFilter
{
    public const CATEGORIES = ['all', 'tower_cranes', 'mobile_cranes', 'heavy_equipment', 'transport'];

    private const MAX_SEARCH_LENGTH = 100;

    /**
     * Ids of the non-deleted assets this user may see that match the request.
     *
     * @return Builder<OperationalAsset>
     */
    public static function visibleAssetIds(User $user, Request $request): Builder
    {
        $scope = $request->query('scope', 'all');
        abort_unless(is_string($scope) && ($scope === 'all' || WorkspaceAssetsQuery::scope($scope) !== null), 422);

        $category = $request->query('category', 'all');
        abort_unless(is_string($category) && in_array($category, self::CATEGORIES, true), 422);

        $search = $request->query('search', '');
        abort_unless(is_string($search) && mb_strlen($search) <= self::MAX_SEARCH_LENGTH, 422);
        $search = trim($search);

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

    /** @return array{id: int, code: string, name: string, kind: string|null, subtype: string|null}|null */
    public static function assetRef(?OperationalAsset $asset): ?array
    {
        return $asset === null ? null : [
            'id' => (int) $asset->id,
            'code' => $asset->code,
            'name' => $asset->name,
            'kind' => $asset->kind,
            'subtype' => $asset->subtype,
        ];
    }

    /**
     * Apply an optional `days` look-back (1–365) on a timestamp column.
     *
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     */
    public static function applyDays(Builder $query, Request $request, string $column): void
    {
        if ($request->filled('days')) {
            $days = min(max($request->integer('days'), 1), 365);
            $query->where($column, '>=', now()->subDays($days)->startOfDay());
        }
    }
}
