<?php

declare(strict_types=1);

namespace App\Platform\Tracking\Services;

use App\Platform\Tracking\Data\LocationSampleDto;
use Illuminate\Support\Collection;

/**
 * Turns one day of tracking samples into the route an asset drove or was moved along.
 *
 * Only samples that the worker chose to share and that have coordinates are kept. The Tracking
 * history endpoint returns raw coordinates even when sharing is off, so this filter is the
 * privacy boundary for the trip screen.
 */
final class AssetTripHistoryBuilder
{
    public const STOP_RADIUS_METRES = 150;

    public const MIN_STOP_SECONDS = 300;

    /** 200 km/h: faster than any truck or crane on a public road. */
    public const MAX_PLAUSIBLE_SPEED_MPS = 55.6;

    private const EARTH_RADIUS_METRES = 6371000;

    /**
     * @param  Collection<int, LocationSampleDto>  $samples
     * @return array{
     *     point_count: int,
     *     points: list<array{latitude: float, longitude: float, captured_at: string, speed: ?float}>,
     *     start: ?array{latitude: float, longitude: float, captured_at: string},
     *     end: ?array{latitude: float, longitude: float, captured_at: string},
     *     stops: list<array{latitude: float, longitude: float, arrived_at: string, departed_at: string, duration_seconds: int}>,
     *     distance_metres: int,
     *     truncated: bool
     * }
     */
    public function build(Collection $samples, int $limit): array
    {
        $shareable = $this->shareableSamples($samples);
        $points = array_map($this->presentPoint(...), $shareable);
        $first = $points[0] ?? null;
        $last = $points === [] ? null : $points[array_key_last($points)];

        return [
            'point_count' => count($points),
            'points' => $points,
            'start' => $first === null ? null : $this->presentEndpoint($first),
            'end' => $last === null ? null : $this->presentEndpoint($last),
            'stops' => $this->detectStops($shareable),
            'distance_metres' => $this->routeDistanceMetres($shareable),
            'truncated' => $samples->count() >= $limit,
        ];
    }

    /**
     * @param  Collection<int, LocationSampleDto>  $samples
     * @return list<LocationSampleDto>
     */
    private function shareableSamples(Collection $samples): array
    {
        $shareable = $samples
            ->filter(static fn (LocationSampleDto $sample): bool => $sample->sharingEnabled
                && $sample->latitude !== null
                && $sample->longitude !== null
                && $sample->capturedAt !== null)
            ->values()
            ->all();

        usort($shareable, static fn (LocationSampleDto $a, LocationSampleDto $b): int => [$a->capturedAt?->getTimestamp(), $a->id ?? 0]
            <=> [$b->capturedAt?->getTimestamp(), $b->id ?? 0]);

        return $this->withoutImpossibleJumps($shareable);
    }

    /**
     * Drops fixes that would need the unit to travel faster than
     * MAX_PLAUSIBLE_SPEED_MPS from the last accepted fix (GPS glitches,
     * emulator or mock positions), so they cannot inflate the distance,
     * fake a stop or draw a line across the map.
     *
     * @param  list<LocationSampleDto>  $points
     * @return list<LocationSampleDto>
     */
    private function withoutImpossibleJumps(array $points): array
    {
        $accepted = [];

        foreach ($points as $point) {
            $previous = $accepted === [] ? null : $accepted[array_key_last($accepted)];

            if ($previous !== null) {
                $metres = $this->distanceBetween($previous, $point);
                $seconds = max(1, $this->secondsBetween($previous, $point));

                if ($metres > self::STOP_RADIUS_METRES && $metres / $seconds > self::MAX_PLAUSIBLE_SPEED_MPS) {
                    continue;
                }
            }

            $accepted[] = $point;
        }

        return $accepted;
    }

    /**
     * @param  list<LocationSampleDto>  $points
     * @return list<array{latitude: float, longitude: float, arrived_at: string, departed_at: string, duration_seconds: int}>
     */
    private function detectStops(array $points): array
    {
        $stops = [];
        $count = count($points);
        $index = 0;

        while ($index < $count) {
            $anchor = $points[$index];
            $last = $index;

            while ($last + 1 < $count && $this->withinStopRadius($anchor, $points[$last + 1])) {
                $last++;
            }

            $duration = $this->secondsBetween($anchor, $points[$last]);

            if ($last > $index && $duration >= self::MIN_STOP_SECONDS) {
                $stops[] = [
                    'latitude' => (float) $anchor->latitude,
                    'longitude' => (float) $anchor->longitude,
                    'arrived_at' => (string) $anchor->capturedAt?->toIso8601String(),
                    'departed_at' => (string) $points[$last]->capturedAt?->toIso8601String(),
                    'duration_seconds' => $duration,
                ];
                $index = $last + 1;

                continue;
            }

            $index++;
        }

        return $stops;
    }

    /** @param list<LocationSampleDto> $points */
    private function routeDistanceMetres(array $points): int
    {
        $total = 0.0;

        for ($index = 1, $count = count($points); $index < $count; $index++) {
            $total += $this->distanceBetween($points[$index - 1], $points[$index]);
        }

        return (int) round($total);
    }

    private function withinStopRadius(LocationSampleDto $anchor, LocationSampleDto $candidate): bool
    {
        return $this->distanceBetween($anchor, $candidate) <= self::STOP_RADIUS_METRES;
    }

    private function distanceBetween(LocationSampleDto $from, LocationSampleDto $to): float
    {
        return self::haversineMetres(
            (float) $from->latitude,
            (float) $from->longitude,
            (float) $to->latitude,
            (float) $to->longitude,
        );
    }

    private function secondsBetween(LocationSampleDto $from, LocationSampleDto $to): int
    {
        return max(0, (int) ($to->capturedAt?->getTimestamp() - $from->capturedAt?->getTimestamp()));
    }

    /** @return array{latitude: float, longitude: float, captured_at: string, speed: ?float} */
    private function presentPoint(LocationSampleDto $sample): array
    {
        return [
            'latitude' => (float) $sample->latitude,
            'longitude' => (float) $sample->longitude,
            'captured_at' => (string) $sample->capturedAt?->toIso8601String(),
            'speed' => $sample->speed,
        ];
    }

    /**
     * @param  array{latitude: float, longitude: float, captured_at: string, speed: ?float}  $point
     * @return array{latitude: float, longitude: float, captured_at: string}
     */
    private function presentEndpoint(array $point): array
    {
        return [
            'latitude' => $point['latitude'],
            'longitude' => $point['longitude'],
            'captured_at' => $point['captured_at'],
        ];
    }

    private static function haversineMetres(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $deltaLat = deg2rad($lat2 - $lat1);
        $deltaLng = deg2rad($lng2 - $lng1);
        $a = sin($deltaLat / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($deltaLng / 2) ** 2;

        return 2 * self::EARTH_RADIUS_METRES * asin(min(1.0, sqrt($a)));
    }
}
