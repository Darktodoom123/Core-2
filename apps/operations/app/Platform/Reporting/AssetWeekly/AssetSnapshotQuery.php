<?php

declare(strict_types=1);

namespace App\Platform\Reporting\AssetWeekly;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Fuel\AssetBurnRate;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Time\ManilaWeek;
use Illuminate\Database\Eloquent\Builder;

/**
 * What the asset pane says about one unit this week (FR-AST-008). A part the user
 * may not see is null and named in `restricted`, so it never reads as "none".
 */
final class AssetSnapshotQuery
{
    private const UTILIZATION_KEYS = ['utilized_minutes', 'scheduled_minutes', 'utilization_percent', 'utilization_capped', 'actual_percent', 'measured_until'];

    public function __construct(private readonly AssetUtilizationQuery $utilization) {}

    /** @return array<string, mixed> */
    public function forAsset(User $user, OperationalAsset $asset): array
    {
        $week = ManilaWeek::fromDate(null);
        $weekData = $week->toArray();
        $allowed = [
            'next_job' => $user->can(PermissionName::DispatchViewAll->value),
            'fuel' => $user->can(PermissionName::FuelViewAll->value),
            'utilization' => AssetWeeklyReportBuilder::canView($user),
        ];

        return [
            'week' => ['start' => $weekData['start'], 'end' => $weekData['end'], 'label' => $weekData['label']],
            'next_job' => $allowed['next_job'] ? $this->nextJob($asset) : null,
            'fuel' => $allowed['fuel'] ? $this->fuel($asset, $week) : null,
            'utilization' => $allowed['utilization'] ? $this->utilization($asset, $week) : null,
            'restricted' => array_keys(array_filter($allowed, static fn (bool $canSee): bool => ! $canSee)),
        ];
    }

    /** @return array<string, mixed>|null */
    private function nextJob(OperationalAsset $asset): ?array
    {
        $job = DispatchJob::query()
            ->whereNotIn('status', [DispatchStatus::Completed->value, DispatchStatus::Cancelled->value])
            ->where('scheduled_start', '>', now())
            ->whereHas('assetAssignments', static fn (Builder $assignment) => $assignment
                ->where('operational_asset_id', $asset->id)
                ->where(static fn (Builder $open) => $open->whereNull('active_until')->orWhere('active_until', '>', now())))
            ->orderBy('scheduled_start')
            ->orderBy('id')
            ->first(['id', 'reference', 'title', 'site', 'status', 'scheduled_start', 'scheduled_end']);

        return $job === null ? null : [
            'id' => (int) $job->id,
            'reference' => $job->reference,
            'title' => $job->title,
            'site' => $job->site,
            'status' => ['value' => $job->status->value, 'label' => $job->status->label()],
            'scheduled_start' => $job->scheduled_start?->toIso8601String(),
            'scheduled_end' => $job->scheduled_end?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function fuel(OperationalAsset $asset, ManilaWeek $week): array
    {
        $logs = FuelLog::query()
            ->whereIn('fuel_request_id', FuelRequest::query()->where('operational_asset_id', $asset->id)->select('id'))
            ->whereBetween('recorded_at', $week->utcRange())
            ->orderBy('id')
            ->get(['id', 'fuel_request_id', 'quantity_litres', 'effective_burn_rate', 'burn_rate_unit', 'is_anomaly', 'anomaly_reviewed_at']);
        $rate = AssetBurnRate::summarize($asset, $logs);

        return [
            'litres' => round((float) $logs->sum(static fn (FuelLog $log): float => (float) $log->quantity_litres), 2),
            'logs_count' => $logs->count(),
            'requested_litres' => $logs->isEmpty() ? 0.0
                : round((float) FuelRequest::query()->whereIn('id', $logs->pluck('fuel_request_id'))->sum('quantity_litres'), 2),
            'burn_rate' => $rate['average_burn_rate'],
            'baseline_burn_rate' => $rate['baseline_burn_rate'],
            'burn_rate_unit' => $rate['burn_rate_unit'],
            'variance_percent' => $rate['over_percent'],
            'anomalies_count' => $logs->filter(static fn (FuelLog $log): bool => $log->requiresAnomalyReview())->count(),
        ];
    }

    /** @return array<string, mixed> */
    private function utilization(OperationalAsset $asset, ManilaWeek $week): array
    {
        $figures = $this->utilization->forWeek($asset, $week->start);

        return array_combine(self::UTILIZATION_KEYS, array_map(static fn (string $key): mixed => $figures[$key], self::UTILIZATION_KEYS));
    }
}
