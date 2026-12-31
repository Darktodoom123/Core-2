<?php

declare(strict_types=1);

namespace App\Modules\Fuel\Support;

use App\Modules\Fuel\Enums\FuelBurnRateUnit;

/** Compares recorded burn rates with an expected rate in one direction: litres used, so more is worse (BR-FUL-031). */
final class BurnRateComparison
{
    /**
     * How far the actual rate is over the expected one, as a ratio (0.15 = 15% over).
     * Null when either is missing or the two cannot be compared. An expected rate
     * saved without a unit is read in the unit of the recorded rate, as when the log was flagged.
     */
    public static function excessRatio(?float $actual, ?string $actualUnit, ?float $expected, ?string $expectedUnit): ?float
    {
        $expectedUnit = $expectedUnit === null || trim($expectedUnit) === '' ? $actualUnit : $expectedUnit;
        $used = self::convert($actual, $actualUnit, self::consumptionUnit($actualUnit));
        $allowed = self::convert($expected, $expectedUnit, self::consumptionUnit($actualUnit));

        if ($used === null || $allowed === null || $allowed <= 0.0) {
            return null;
        }

        return ($used - $allowed) / $allowed;
    }

    /** The rate in another unit, or null when the units measure different things. */
    public static function convert(?float $rate, ?string $from, ?string $to): ?float
    {
        $fromUnit = self::unit($from);
        $toUnit = self::unit($to);

        if ($rate === null || $fromUnit === null || $toUnit === null) {
            return null;
        }
        if ($fromUnit === $toUnit) {
            return $rate;
        }

        $isDistance = $fromUnit !== FuelBurnRateUnit::LitresPerHour && $toUnit !== FuelBurnRateUnit::LitresPerHour;

        return $isDistance && $rate > 0.0 ? 1.0 / $rate : null;
    }

    /**
     * A rate as people read it: road vehicles in km/L, everything else as stored (BR-FUL-031).
     *
     * @return array{0: float|null, 1: string|null} the rate and its unit
     */
    public static function shown(?float $rate, ?string $unit): array
    {
        if (self::unit($unit) !== FuelBurnRateUnit::LitresPerKm) {
            return [$rate, $unit];
        }

        $converted = self::convert($rate, $unit, FuelBurnRateUnit::KmPerLitre->value);

        return [$converted === null ? null : round($converted, 2), FuelBurnRateUnit::KmPerLitre->value];
    }

    /** The "litres per something" unit of the same kind of meter. */
    public static function consumptionUnit(?string $unit): ?string
    {
        return match (self::unit($unit)) {
            FuelBurnRateUnit::LitresPerHour => FuelBurnRateUnit::LitresPerHour->value,
            FuelBurnRateUnit::LitresPerKm, FuelBurnRateUnit::KmPerLitre => FuelBurnRateUnit::LitresPerKm->value,
            null => null,
        };
    }

    private static function unit(?string $value): ?FuelBurnRateUnit
    {
        foreach (FuelBurnRateUnit::cases() as $unit) {
            if (strcasecmp($unit->value, trim((string) $value)) === 0) {
                return $unit;
            }
        }

        return null;
    }
}
