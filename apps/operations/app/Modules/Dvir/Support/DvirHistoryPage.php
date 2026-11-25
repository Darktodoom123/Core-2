<?php

namespace App\Modules\Dvir\Support;

use App\Modules\Dvir\Models\DvirInspection;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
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
     * Apply the status filter, day range and cursor, then return one page.
     *
     * @param  Builder<DvirInspection>  $query
     * @return array{data: list<array<string, mixed>>, meta: array<string, mixed>}
     */
    public static function respond(Builder $query, Request $request, bool $withAsset = false): array
    {
        $limit = min(max($request->integer('limit', self::DEFAULT_LIMIT), 1), self::MAX_LIMIT);
        $filter = (string) $request->query('filter', 'all');
        abort_unless(in_array($filter, self::FILTERS, true), 422);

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
            })
            ->when($request->filled('days'), function (Builder $query) use ($request): void {
                $days = min(max($request->integer('days'), 1), 365);
                $query->where('completed_at', '>=', now()->subDays($days)->startOfDay());
            });

        $total = (clone $query)->count();
        $page = (clone $query)->orderByDesc('completed_at')->orderByDesc('id');
        self::applyCursor($page, $request);

        /** @var list<DvirInspection> $records */
        $records = $page->limit($limit + 1)->get()->all();
        $hasMore = count($records) > $limit;
        if ($hasMore) {
            $records = array_slice($records, 0, $limit);
        }

        $last = $records === [] ? null : $records[array_key_last($records)];

        return [
            'data' => array_map(
                static fn (DvirInspection $inspection): array => self::serialize($inspection, $withAsset),
                $records,
            ),
            'meta' => [
                'total' => $total,
                'has_more' => $hasMore,
                'next' => $hasMore && $last !== null ? [
                    'before_id' => (int) $last->getKey(),
                    'before_completed_at' => $last->completed_at->toIso8601String(),
                ] : null,
            ],
        ];
    }

    /** @param  Builder<DvirInspection>  $query */
    private static function applyCursor(Builder $query, Request $request): void
    {
        $beforeId = $request->integer('before_id') ?: null;
        $beforeCompletedAt = $request->query('before_completed_at');
        if ($beforeId === null || ! is_string($beforeCompletedAt) || $beforeCompletedAt === '') {
            return;
        }

        try {
            $before = CarbonImmutable::parse($beforeCompletedAt);
        } catch (\Throwable) {
            abort(422, 'The DVIR history cursor is invalid.');
        }

        $query->where(function (Builder $query) use ($before, $beforeId): void {
            $query->where('completed_at', '<', $before)
                ->orWhere(function (Builder $query) use ($before, $beforeId): void {
                    $query->where('completed_at', $before)
                        ->where('id', '<', $beforeId);
                });
        });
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
            $record['asset'] = $asset instanceof OperationalAsset ? [
                'id' => (int) $asset->id,
                'code' => $asset->code,
                'name' => $asset->name,
                'kind' => $asset->kind,
                'subtype' => $asset->subtype,
            ] : null;
        }

        return $record;
    }
}
