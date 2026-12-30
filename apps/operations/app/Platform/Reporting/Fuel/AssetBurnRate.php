<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Fuel;

use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Support\BurnRateComparison;
use App\Shared\Assets\Models\OperationalAsset;

/** One unit's average burn rate against its expected rate, in the unit it is shown in (BR-FUL-030..032). */
final class AssetBurnRate
{
    /**
     * @param  iterable<FuelLog>  $logs  the unit's logs
     * @return array{burn_rate_unit: string|null, baseline_burn_rate: float|null, average_burn_rate: float|null, over_percent: float|null}
     */
    public static function summarize(?OperationalAsset $asset, iterable $logs): array
    {
        $rates = [];
        $ratios = [];
        $logUnit = null;

        foreach ($logs as $log) {
            $unit = self::logUnit($log, $asset);
            $rate = BurnRateComparison::convert(self::number($log->effective_burn_rate), $unit, BurnRateComparison::consumptionUnit($unit));
            if ($rate === null) {
                continue;
            }
            $logUnit ??= BurnRateComparison::consumptionUnit($unit);
            $rates[] = $rate;
            $ratio = self::excessRatio($log, $asset);
            if ($ratio !== null) {
                $ratios[] = $ratio;
            }
        }

        $storedUnit = $asset?->burn_rate_unit;
        $hasUnit = $storedUnit !== null && trim($storedUnit) !== '';
        $unit = $hasUnit ? $storedUnit : self::displayUnit($logUnit);
        $baseline = self::number($asset?->baseline_burn_rate);
        if (! $hasUnit && $logUnit !== null && $unit !== $logUnit) {
            $baseline = self::rounded(BurnRateComparison::convert($baseline, $logUnit, $unit));
        }

        return [
            'burn_rate_unit' => $unit,
            'baseline_burn_rate' => $baseline,
            'average_burn_rate' => $rates === [] ? null
                : self::rounded(BurnRateComparison::convert(array_sum($rates) / count($rates), $logUnit, $unit)),
            'over_percent' => $ratios === [] ? null : self::percent(array_sum($ratios) / count($ratios)),
        ];
    }

    /** How far one fill was over the unit's expected rate, or null when it cannot be judged. */
    public static function excessRatio(FuelLog $log, ?OperationalAsset $asset): ?float
    {
        return BurnRateComparison::excessRatio(
            self::number($log->effective_burn_rate),
            self::logUnit($log, $asset),
            self::number($asset?->baseline_burn_rate),
            $asset?->burn_rate_unit,
        );
    }

    public static function percent(float $ratio): float
    {
        return round($ratio * 100.0, 1);
    }

    private static function logUnit(FuelLog $log, ?OperationalAsset $asset): ?string
    {
        return $log->burn_rate_unit ?? $asset?->burn_rate_unit;
    }

    private static function displayUnit(?string $consumptionUnit): ?string
    {
        return $consumptionUnit === FuelBurnRateUnit::LitresPerKm->value
            ? FuelBurnRateUnit::KmPerLitre->value
            : $consumptionUnit;
    }

    private static function number(mixed $value): ?float
    {
        return is_numeric($value) ? (float) $value : null;
    }

    private static function rounded(?float $value): ?float
    {
        return $value === null ? null : round($value, 2);
    }
}
