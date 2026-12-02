<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Models\FuelRequest;
use App\Shared\Assets\Models\OperationalAsset;

final class CalculateFuelVarianceAndBurnRate
{
    public const float ANOMALY_VARIANCE_PERCENT_THRESHOLD = 15.0;

    public const float ANOMALY_BURN_RATE_EXCESS_RATIO = 0.15;

    private const float MAX_VARIANCE_PERCENT = 99999999.99;

    private const float MAX_BURN_RATE = 999999.9999;

    public function execute(FuelRequest $request, float $actualLitres, ?int $newOdometer, ?float $newHours): FuelVarianceResult
    {
        $requestedLitres = (float) $request->quantity_litres;
        $varianceLitres = round($actualLitres - $requestedLitres, 2);
        $rawVariancePercentage = $requestedLitres > 0
            ? round((($actualLitres - $requestedLitres) / $requestedLitres) * 100.0, 2)
            : 0.0;
        $variancePercentage = max(-self::MAX_VARIANCE_PERCENT, min(self::MAX_VARIANCE_PERCENT, $rawVariancePercentage));

        $effectiveBurnRate = null;
        $burnRateUnit = null;
        $burnRateAnomalyReason = null;
        $reasons = [];

        /** @var OperationalAsset|null $asset */
        $asset = $request->asset;

        if ($asset !== null) {
            $isOdometer = in_array($asset->meter_type, ['odometer', 'odometer_km'], true);
            $isHourMeter = in_array($asset->meter_type, ['hour_meter', 'engine_hours'], true);

            if ($isOdometer) {
                $burnRateUnit = FuelBurnRateUnit::LitresPerKm->value;
                $previousMeter = $asset->meter_value !== null ? (float) $asset->meter_value : null;

                if ($newOdometer !== null && $previousMeter !== null && $newOdometer > $previousMeter) {
                    $deltaDistance = $newOdometer - $previousMeter;
                    if ($deltaDistance > 0) {
                        $effectiveBurnRate = min(self::MAX_BURN_RATE, round($actualLitres / $deltaDistance, 4));
                    }
                }
            } elseif ($isHourMeter) {
                $burnRateUnit = FuelBurnRateUnit::LitresPerHour->value;
                $previousMeter = $asset->meter_value !== null ? (float) $asset->meter_value : null;

                if ($newHours !== null && $previousMeter !== null && $newHours > $previousMeter) {
                    $deltaHours = $newHours - $previousMeter;
                    if ($deltaHours > 0) {
                        $effectiveBurnRate = min(self::MAX_BURN_RATE, round($actualLitres / $deltaHours, 4));
                    }
                }
            } elseif ($asset->burn_rate_unit !== null) {
                $burnRateUnit = $asset->burn_rate_unit;
            }

            if ($effectiveBurnRate !== null && $asset->baseline_burn_rate !== null) {
                $baseline = (float) $asset->baseline_burn_rate;
                if ($baseline > 0) {
                    if ($isOdometer && strcasecmp((string) $asset->burn_rate_unit, FuelBurnRateUnit::KmPerLitre->value) === 0) {
                        $baselineLPerKm = 1.0 / $baseline;
                        $burnRateExcessRatio = ($effectiveBurnRate - $baselineLPerKm) / $baselineLPerKm;
                        if (round($burnRateExcessRatio, 6) >= self::ANOMALY_BURN_RATE_EXCESS_RATIO && $effectiveBurnRate > 0) {
                            $effectiveKmPerLitre = 1.0 / $effectiveBurnRate;
                            $excessPct = round($burnRateExcessRatio * 100.0, 1);
                            $burnRateAnomalyReason = sprintf(
                                'Effective burn rate (%.2f km/L) exceeds fuel burn baseline (%.2f km/L) by +%.1f%%',
                                $effectiveKmPerLitre,
                                $baseline,
                                $excessPct
                            );
                        }
                    } else {
                        $burnRateExcessRatio = ($effectiveBurnRate - $baseline) / $baseline;
                        if (round($burnRateExcessRatio, 6) >= self::ANOMALY_BURN_RATE_EXCESS_RATIO) {
                            $excessPct = round($burnRateExcessRatio * 100.0, 1);
                            $unit = $burnRateUnit ?? FuelBurnRateUnit::LitresPerHour->value;
                            $burnRateAnomalyReason = sprintf(
                                'Effective burn rate (%.2f %s) exceeds baseline (%.2f %s) by +%.1f%%',
                                $effectiveBurnRate,
                                $unit,
                                $baseline,
                                $unit,
                                $excessPct
                            );
                        }
                    }
                }
            }
        }

        // Anomaly Evaluation 1: Quantity Variance exceeds threshold
        if ($variancePercentage >= self::ANOMALY_VARIANCE_PERCENT_THRESHOLD) {
            $reasons[] = sprintf(
                'Quantity variance (+%.1f%%) exceeds %d%% threshold (Requested: %.2f L, Actual: %.2f L)',
                $variancePercentage,
                (int) self::ANOMALY_VARIANCE_PERCENT_THRESHOLD,
                $requestedLitres,
                $actualLitres
            );
        }

        // Anomaly Evaluation 2: Effective Burn Rate exceeds Asset Baseline by threshold
        if ($burnRateAnomalyReason !== null) {
            $reasons[] = $burnRateAnomalyReason;
        }

        $isAnomaly = count($reasons) > 0;
        $anomalyReason = $isAnomaly ? implode(' | ', $reasons) : null;

        return new FuelVarianceResult(
            varianceLitres: $varianceLitres,
            variancePercentage: $variancePercentage,
            effectiveBurnRate: $effectiveBurnRate,
            burnRateUnit: $burnRateUnit,
            isAnomaly: $isAnomaly,
            anomalyReason: $anomalyReason,
        );
    }
}
