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
     * @return array{burn_rate_unit: string|null, baseline_burn_rate: float|null, average_burn_rate: float|null, over_percent: float|null, over_litres: float|null, over_cost: float|null}
     */
    public static function summarize(?OperationalAsset $asset, iterable $logs): array
    {
        $rates = [];
        $ratios = [];
        $logUnit = null;
        $overLitres = [];
        $overCosts = [];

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
            $over = self::overExpected($log, $asset);
            if ($over !== null) {
                $overLitres[] = $over['litres'];
                $overCosts[] = $over['litres'] === 0.0 ? 0.0 : $over['cost'];
            }
        }

        $storedUnit = $asset?->burn_rate_unit;
        $hasUnit = $storedUnit !== null && trim($storedUnit) !== '';
        // The unit the expected rate was saved in, or the logs' own when the unit has none.
        $sourceUnit = $hasUnit ? $storedUnit : $logUnit;
        $unit = BurnRateComparison::consumptionUnit($sourceUnit) === FuelBurnRateUnit::LitresPerKm->value
            ? FuelBurnRateUnit::KmPerLitre->value
            : $sourceUnit;
        $baseline = self::number($asset?->baseline_burn_rate);
        if ($sourceUnit !== null && $unit !== $sourceUnit) {
            $baseline = self::rounded(BurnRateComparison::convert($baseline, $sourceUnit, $unit));
        }

        return [
            'burn_rate_unit' => $unit,
            'baseline_burn_rate' => $baseline,
            'average_burn_rate' => $rates === [] ? null
                : self::rounded(BurnRateComparison::convert(array_sum($rates) / count($rates), $logUnit, $unit)),
            'over_percent' => $ratios === [] ? null : self::percent(array_sum($ratios) / count($ratios)),
            'over_litres' => $overLitres === [] ? null : array_sum($overLitres),
            // A sum that leaves out unpriced fills would understate the cost.
            'over_cost' => $overCosts === [] || in_array(null, $overCosts, true) ? null : round(array_sum($overCosts), 2),
        ];
    }

    /**
     * What one fill used beyond the expected rate (negative when under), in whole litres so that
     * fills add up to their unit's figure, and in pesos when the fill has a price. Null when it
     * cannot be judged.
     *
     * @return array{litres: float, cost: float|null, percent: float}|null
     */
    public static function overExpected(FuelLog $log, ?OperationalAsset $asset): ?array
    {
        $ratio = self::excessRatio($log, $asset);
        $filled = (float) $log->quantity_litres;
        if ($ratio === null || $ratio <= -1.0 || $filled <= 0.0) {
            return null;
        }

        // Adding 0.0 turns a rounded -0.0 into 0.0.
        $litres = round($filled * $ratio / (1.0 + $ratio)) + 0.0;
        $total = self::number($log->total_cost);

        return [
            'litres' => $litres,
            'cost' => $total !== null && $total > 0.0 ? round($litres * $total / $filled, 2) + 0.0 : null,
            'percent' => self::percent($ratio),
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

    private static function number(mixed $value): ?float
    {
        return is_numeric($value) ? (float) $value : null;
    }

    private static function rounded(?float $value): ?float
    {
        return $value === null ? null : round($value, 2);
    }
}
