<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Support\ReportPeriod;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Database\Query\Expression;
use Illuminate\Database\Eloquent\Builder;

abstract class AbstractReportExportDataset implements ReportExportDataset
{
    public function summary(User $actor, array $filters): array
    {
        return [];
    }

    /**
     * Keep the records of the chosen Manila days, both days included. Either day may be missing.
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     * @param  array<string, mixed>  $filters
     * @return Builder<TModel>
     */
    protected function applyDateFilters(Builder $query, array $filters, string|Expression $column): Builder
    {
        if (is_string($filters['date_from'] ?? null)) {
            $query->where($column, '>=', ReportPeriod::day($filters['date_from'])->utc());
        }
        if (is_string($filters['date_to'] ?? null)) {
            $query->where($column, '<', ReportPeriod::day($filters['date_to'])->addDay()->utc());
        }

        return $query;
    }

    /** A stored moment in Manila time, so the printed day is the day the filter used. */
    protected static function manila(?CarbonInterface $moment): ?string
    {
        return $moment === null ? null : CarbonImmutable::instance($moment)->setTimezone(ReportPeriod::TIMEZONE)->toIso8601String();
    }

    protected static function hours(int $minutes): float
    {
        return round($minutes / 60, 2);
    }

    /** @param array<string, mixed> $filters */
    protected static function text(array $filters, string $key, string $default): string
    {
        $value = $filters[$key] ?? null;

        return is_string($value) && $value !== '' ? $value : $default;
    }
}
