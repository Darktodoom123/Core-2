<?php

declare(strict_types=1);

namespace App\Modules\Dvir\Queries;

use App\Modules\Dvir\Enums\DvirCheckStatus;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Models\DvirInspectionCheck;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Time\ManilaWeek;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/** Defects reported on DVIRs, grouped by the category stored with each checklist item (FR-DVR-005). */
final class DvirDefectCausesQuery
{
    public const DAYS = 90;

    private const OTHER = 'other';

    /** The categories the phone files checklist items under; anything else counts as "other". */
    private const LABELS = [
        'hydraulics' => 'Hydraulics',
        'electrical' => 'Electrical',
        'structural' => 'Structural',
        'tires_tracks' => 'Tires & tracks',
        'safety_devices' => 'Safety devices',
        'fluids' => 'Fluids',
        self::OTHER => 'Other / not categorised',
    ];

    /**
     * @param  Builder<OperationalAsset>  $assetIds
     * @return array{data: list<array{category: string, label: string, defects_count: int, critical_count: int, assets_count: int}>, meta: array{days: int, from: string, defects_count: int, inspections_count: int}}
     */
    public function forAssets(Builder $assetIds): array
    {
        // Days are Manila days; `completed_at` is stored in UTC.
        $from = now(ManilaWeek::TIMEZONE)->subDays(self::DAYS)->startOfDay();
        $since = $from->copy()->utc();
        $known = array_keys(array_diff_key(self::LABELS, [self::OTHER => true]));

        $defects = DvirInspectionCheck::query()
            ->join('dvir_inspections', 'dvir_inspections.id', '=', 'dvir_inspection_checks.dvir_inspection_id')
            ->whereIn('dvir_inspections.operational_asset_id', clone $assetIds)
            ->where('dvir_inspections.completed_at', '>=', $since)
            ->whereIn('dvir_inspection_checks.status', [DvirCheckStatus::ATTENTION->value, DvirCheckStatus::CRITICAL->value])
            ->select(['dvir_inspection_checks.status', 'dvir_inspections.operational_asset_id'])
            ->selectRaw(
                'CASE WHEN dvir_inspection_checks.category IN ('.implode(', ', array_fill(0, count($known), '?')).') THEN dvir_inspection_checks.category ELSE ? END AS cause',
                [...$known, self::OTHER],
            );

        // Grouped outside the subquery: PostgreSQL would not match two bound copies of the CASE.
        $causes = DB::query()->fromSub($defects->toBase(), 'defects')
            ->select('cause')
            ->selectRaw('COUNT(*) AS defects_count')
            ->selectRaw('COUNT(CASE WHEN status = ? THEN 1 END) AS critical_count', [DvirCheckStatus::CRITICAL->value])
            ->selectRaw('COUNT(DISTINCT operational_asset_id) AS assets_count')
            ->groupBy('cause')
            ->get()
            ->map(static fn (object $row): array => [
                'category' => (string) $row->cause,
                'label' => self::LABELS[$row->cause],
                'defects_count' => (int) $row->defects_count,
                'critical_count' => (int) $row->critical_count,
                'assets_count' => (int) $row->assets_count,
            ])
            ->sort(static fn (array $a, array $b): int => [$a['category'] === self::OTHER, -$a['defects_count'], $a['label']]
                <=> [$b['category'] === self::OTHER, -$b['defects_count'], $b['label']]);

        return [
            'data' => array_values($causes->all()),
            'meta' => [
                'days' => self::DAYS,
                'from' => $from->toIso8601String(),
                'defects_count' => (int) $causes->sum('defects_count'),
                'inspections_count' => DvirInspection::query()
                    ->whereIn('operational_asset_id', clone $assetIds)
                    ->where('completed_at', '>=', $since)
                    ->count(),
            ],
        ];
    }
}
