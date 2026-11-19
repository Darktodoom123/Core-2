<?php

use App\Platform\Tracking\Data\LocationSampleDto;
use App\Platform\Tracking\Services\AssetTripHistoryBuilder;
use Illuminate\Support\Collection;

function builderSample(int $id, string $capturedAt, float $latitude, float $longitude, bool $sharing = true): LocationSampleDto
{
    return LocationSampleDto::fromArray([
        'id' => $id,
        'user_id' => 5,
        'operational_asset_id' => 9,
        'latitude' => $latitude,
        'longitude' => $longitude,
        'sharing_enabled' => $sharing,
        'captured_at' => $capturedAt,
    ]);
}

/** @param array<int, LocationSampleDto> $samples */
function builderBuild(array $samples, int $limit = 1000): array
{
    return (new AssetTripHistoryBuilder)->build(new Collection($samples), $limit);
}

it('sorts unordered samples into ascending capture order', function (): void {
    $result = builderBuild([
        builderSample(3, '2026-11-18T01:20:00+00:00', 14.60, 120.98),
        builderSample(1, '2026-11-18T01:00:00+00:00', 14.59, 120.98),
        builderSample(2, '2026-11-18T01:10:00+00:00', 14.595, 120.98),
    ]);

    expect(array_column($result['points'], 'captured_at'))->toBe([
        '2026-11-18T01:00:00+00:00',
        '2026-11-18T01:10:00+00:00',
        '2026-11-18T01:20:00+00:00',
    ])
        ->and($result['start']['captured_at'])->toBe('2026-11-18T01:00:00+00:00')
        ->and($result['end']['captured_at'])->toBe('2026-11-18T01:20:00+00:00');
});

it('does not emit a stop shorter than five minutes', function (): void {
    $result = builderBuild([
        builderSample(1, '2026-11-18T01:00:00+00:00', 14.5995, 120.9842),
        builderSample(2, '2026-11-18T01:02:00+00:00', 14.59952, 120.98421),
        builderSample(3, '2026-11-18T01:04:00+00:00', 14.59951, 120.98423),
    ]);

    expect($result['stops'])->toBe([]);
});

it('emits each separate stop with the correct duration', function (): void {
    $result = builderBuild([
        // First stop: 10 minutes near the origin.
        builderSample(1, '2026-11-18T01:00:00+00:00', 14.5995, 120.9842),
        builderSample(2, '2026-11-18T01:05:00+00:00', 14.59951, 120.98421),
        builderSample(3, '2026-11-18T01:10:00+00:00', 14.59952, 120.98422),
        // Move well outside the 150 m radius.
        builderSample(4, '2026-11-18T01:20:00+00:00', 14.6300, 121.0200),
        // Second stop: 7 minutes.
        builderSample(5, '2026-11-18T01:30:00+00:00', 14.6201, 121.0001),
        builderSample(6, '2026-11-18T01:37:00+00:00', 14.62011, 121.00011),
    ]);

    expect($result['stops'])->toHaveCount(2)
        ->and($result['stops'][0]['duration_seconds'])->toBe(600)
        ->and($result['stops'][0]['arrived_at'])->toBe('2026-11-18T01:00:00+00:00')
        ->and($result['stops'][0]['departed_at'])->toBe('2026-11-18T01:10:00+00:00')
        ->and($result['stops'][1]['duration_seconds'])->toBe(420)
        ->and($result['stops'][1]['arrived_at'])->toBe('2026-11-18T01:30:00+00:00');
});

it('measures route distance with the haversine formula within one percent', function (): void {
    // 0.01 degrees of latitude is about 1112 m.
    $result = builderBuild([
        builderSample(1, '2026-11-18T01:00:00+00:00', 14.5995, 120.9842),
        builderSample(2, '2026-11-18T01:05:00+00:00', 14.6095, 120.9842),
    ]);

    expect($result['distance_metres'])->toBeGreaterThanOrEqual(1101)
        ->and($result['distance_metres'])->toBeLessThanOrEqual(1123);
});

it('excludes samples that are not shared or have no coordinates', function (): void {
    $result = builderBuild([
        builderSample(1, '2026-11-18T01:00:00+00:00', 14.5995, 120.9842),
        builderSample(2, '2026-11-18T01:05:00+00:00', 14.7000, 121.1000, false),
        builderSample(3, '2026-11-18T01:10:00+00:00', 14.5996, 120.9843),
    ]);

    expect($result['point_count'])->toBe(2)
        ->and(array_column($result['points'], 'latitude'))->not->toContain(14.7)
        ->and($result['end']['latitude'])->toBe(14.5996);

    $withoutCoordinates = (new AssetTripHistoryBuilder)->build(
        new Collection([LocationSampleDto::fromArray([
            'user_id' => 5,
            'latitude' => null,
            'longitude' => null,
            'sharing_enabled' => true,
            'captured_at' => '2026-11-18T01:00:00+00:00',
        ])]),
        1000,
    );

    expect($withoutCoordinates['point_count'])->toBe(0)
        ->and($withoutCoordinates['start'])->toBeNull();
});

it('flags truncation when the raw sample count reaches the limit', function (): void {
    $samples = [
        builderSample(1, '2026-11-18T01:00:00+00:00', 14.5995, 120.9842),
        builderSample(2, '2026-11-18T01:01:00+00:00', 14.5996, 120.9843),
    ];

    expect(builderBuild($samples, 2)['truncated'])->toBeTrue()
        ->and(builderBuild($samples, 3)['truncated'])->toBeFalse();
});

it('ignores impossible GPS jumps when measuring the route', function (): void {
    $result = builderBuild([
        builderSample(1, '2026-11-03T04:00:00+00:00', 14.5547, 121.0244),
        builderSample(2, '2026-11-03T04:10:00+00:00', 39.2372, -123.1500),
        builderSample(3, '2026-11-03T04:20:00+00:00', 14.5600, 121.0300),
    ]);

    expect($result['point_count'])->toBe(2)
        ->and($result['distance_metres'])->toBeLessThan(1500)
        ->and(collect($result['points'])->pluck('latitude')->all())->not->toContain(39.2372);
});
