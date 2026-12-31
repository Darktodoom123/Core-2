<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

use App\Modules\Fleet\Enums\AssetDocumentStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;

/**
 * SQL form of AssetPermitCompliance's per-permit states. Each method narrows
 * the query to assets with at least one required permit in that state.
 */
final class AssetPermitStateFilter
{
    /**
     * Expired or revoked: a record exists but none is valid today.
     *
     * @param  Builder<OperationalAsset>  $query
     */
    public static function whereAnyExpired(Builder $query): void
    {
        self::whereAnyRequired($query, static function (Builder $permit, string $category): void {
            $permit->whereExists(static fn (QueryBuilder $doc) => self::onFile($doc, $category))
                ->whereNotExists(static fn (QueryBuilder $doc) => self::validThrough($doc, $category, self::today()));
        });
    }

    /** @param  Builder<OperationalAsset>  $query */
    public static function whereAnyMissing(Builder $query): void
    {
        self::whereAnyRequired($query, static function (Builder $permit, string $category): void {
            $permit->whereNotExists(static fn (QueryBuilder $doc) => self::onFile($doc, $category));
        });
    }

    /**
     * Valid today, with no record that stays valid past the warning window.
     *
     * @param  Builder<OperationalAsset>  $query
     */
    public static function whereAnyExpiring(Builder $query): void
    {
        $pastWindow = self::today()->addDays((int) config('fleet.permit_warning_days', 30) + 1);

        self::whereAnyRequired($query, static function (Builder $permit, string $category) use ($pastWindow): void {
            $permit->whereExists(static fn (QueryBuilder $doc) => self::validThrough($doc, $category, self::today()))
                ->whereNotExists(static fn (QueryBuilder $doc) => self::validThrough($doc, $category, $pastWindow));
        });
    }

    /**
     * @param  Builder<OperationalAsset>  $query
     * @param  callable(Builder<OperationalAsset>, string): void  $state
     */
    private static function whereAnyRequired(Builder $query, callable $state): void
    {
        $query->where(static function (Builder $any) use ($state): void {
            $any->whereRaw('1 = 0');

            foreach ((array) config('fleet.required_permits', []) as $kind => $categories) {
                $categories = is_array($categories) ? array_values(array_filter($categories, 'is_string')) : [];
                if ($categories === []) {
                    continue;
                }

                $any->orWhere(static function (Builder $ofKind) use ($kind, $categories, $state): void {
                    $ofKind->whereRaw('LOWER(operational_assets.kind) = ?', [strtolower((string) $kind)])
                        ->where(static function (Builder $permits) use ($categories, $state): void {
                            foreach ($categories as $category) {
                                $permits->orWhere(static fn (Builder $permit) => $state($permit, $category));
                            }
                        });
                });
            }
        });
    }

    private static function today(): CarbonImmutable
    {
        return CarbonImmutable::now('Asia/Manila')->startOfDay();
    }

    private static function onFile(QueryBuilder $doc, string $category): void
    {
        $doc->selectRaw('1')
            ->from('asset_documents')
            ->whereColumn('asset_documents.operational_asset_id', 'operational_assets.id')
            ->whereNull('asset_documents.deleted_at')
            ->where('asset_documents.category', $category)
            ->where('asset_documents.status', '!=', AssetDocumentStatus::Superseded->value);
    }

    private static function validThrough(QueryBuilder $doc, string $category, CarbonImmutable $date): void
    {
        self::onFile($doc, $category);
        $doc->where('asset_documents.status', AssetDocumentStatus::Active->value)
            ->where(static function (QueryBuilder $expiry) use ($date): void {
                $expiry->whereNull('asset_documents.expires_at')
                    ->orWhereDate('asset_documents.expires_at', '>=', $date->toDateString());
            });
    }
}
