<?php

namespace App\Modules\Dvir\Support;

use App\Modules\Dvir\Models\DvirInspection;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Support\FleetHistoryAssetFilter;
use App\Shared\Support\KeysetPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Shared filtering, cursor paging and serialization for office DVIR history
 * (one asset's tab and the fleet-wide log, FR-DVR-003).
 */
final class DvirHistoryPage
{
    public const FILTERS = ['all', 'needs_attention', 'pre_trip', 'post_trip'];

    private const DEFAULT_LIMIT = 15;

    private const MAX_LIMIT = 25;

    /**
     * Apply the status filter and day range, then return one keyset page.
     *
     * @param  Builder<DvirInspection>  $query
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, has_more: bool, next: array<string, int|string>|null}}
     */
    public static function respond(Builder $query, Request $request, bool $withAsset = false): array
    {
        $filter = $request->query('filter', 'all');
        abort_unless(is_string($filter) && in_array($filter, self::FILTERS, true), 422);

        $query->with(['photos', 'checks'])
            ->whereNotNull('completed_at')
            ->when($filter === 'needs_attention', function (Builder $query): void {
                $query->where(function (Builder $query): void {
                    $query->where('has_defects', true)
                        ->orWhere('critical_defects_count', '>', 0);
                });
            })
            ->when(in_array($filter, ['pre_trip', 'post_trip'], true), function (Builder $query) use ($filter): void {
                $query->where('inspection_type', $filter);
            });
        FleetHistoryAssetFilter::applyDays($query, $request, 'completed_at');

        return KeysetPage::respond(
            $query,
            $request,
            'completed_at',
            static fn (DvirInspection $inspection): array => self::serialize($inspection, $withAsset),
            self::DEFAULT_LIMIT,
            self::MAX_LIMIT,
        );
    }

    /** @return array<string, mixed> */
    private static function serialize(DvirInspection $dvir, bool $withAsset): array
    {
        $record = [
            'id' => (int) $dvir->id,
            'reference' => $dvir->reference,
            'inspection_type' => $dvir->inspection_type->value,
            'type' => $dvir->inspection_type->value,
            'status' => $dvir->outcome()->value,
            'has_defects' => (bool) $dvir->has_defects,
            'critical_defects_count' => (int) $dvir->critical_defects_count,
            'completed_at' => $dvir->completed_at->toIso8601String(),
            'received_at' => $dvir->created_at->toIso8601String(),
            'inspector_name' => $dvir->inspector_name,
            'starting_odometer_km' => $dvir->starting_odometer_km !== null ? (float) $dvir->starting_odometer_km : null,
            'ending_odometer_km' => $dvir->ending_odometer_km !== null ? (float) $dvir->ending_odometer_km : null,
            'engine_hours' => $dvir->engine_hours !== null ? (float) $dvir->engine_hours : null,
            'remarks' => $dvir->remarks,
            'signature_captured' => (bool) $dvir->signature_captured,
            'photos' => $dvir->photos->map(static fn ($photo): array => [
                'id' => (int) $photo->id,
                'angle' => $photo->angle,
                'url' => $photo->url,
                'file_name' => $photo->file_name ?? "{$photo->angle}.jpg",
                'is_defect_photo' => str_starts_with($photo->angle, 'defect') || (bool) ($photo->is_defect_photo ?? false),
            ])->values()->all(),
            'defects' => $dvir->checks
                ->filter(static fn ($check): bool => $check->status->isDefect())
                ->map(static fn ($check): array => [
                    'id' => (int) $check->id,
                    'category' => $check->category,
                    'label' => $check->label,
                    'status' => $check->status->value,
                    'notes' => $check->notes,
                ])->values()->all(),
        ];

        if ($withAsset) {
            $asset = $dvir->operationalAsset;
            $record['asset'] = FleetHistoryAssetFilter::assetRef($asset instanceof OperationalAsset ? $asset : null);
        }

        return $record;
    }
}
