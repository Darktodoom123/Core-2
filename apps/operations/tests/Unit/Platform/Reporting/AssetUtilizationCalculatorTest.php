<?php

use App\Platform\Reporting\AssetWeekly\AssetUtilizationCalculator;
use Carbon\CarbonImmutable;

// Pure unit tests: no database, no facades, no TestCase. Times are explicit UTC instants.

/** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
function utilizationPeriod(): array
{
    return [
        CarbonImmutable::parse('2026-09-21 00:00:00', 'UTC'),
        CarbonImmutable::parse('2026-09-28 00:00:00', 'UTC'),
    ];
}

function utilizationAt(string $value): CarbonImmutable
{
    return CarbonImmutable::parse($value, 'UTC');
}

beforeEach(function (): void {
    $this->calculator = new AssetUtilizationCalculator;
    [$this->from, $this->to] = utilizationPeriod();
    $this->now = utilizationAt('2026-09-30 00:00:00');
});

it('reports null utilization when the asset has no scheduled time', function (): void {
    $result = $this->calculator->calculate(0, [], $this->from, $this->to, $this->now);

    expect($result)->toBe([
        'utilized_minutes' => 0,
        'scheduled_minutes' => 0,
        'utilization_percent' => null,
        'utilization_capped' => false,
        'actual_percent' => null,
    ]);
});

it('reports 0 percent, not null, when time is scheduled but nothing was used', function (): void {
    $windows = [[utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')]];

    $result = $this->calculator->calculate(0, $windows, $this->from, $this->to, $this->now);

    expect($result['scheduled_minutes'])->toBe(480)
        ->and($result['utilization_percent'])->toBe(0.0)
        ->and($result['utilization_capped'])->toBeFalse();
});

it('divides used minutes by scheduled minutes as a percentage', function (): void {
    $windows = [[utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')]];

    $result = $this->calculator->calculate(300, $windows, $this->from, $this->to, $this->now);

    expect($result)->toBe([
        'utilized_minutes' => 300,
        'scheduled_minutes' => 480,
        'utilization_percent' => 62.5,
        'utilization_capped' => false,
        'actual_percent' => 62.5,
    ]);
});

it('caps utilization at 100 and flags it when use exceeds assigned time', function (): void {
    $windows = [[utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')]];

    $result = $this->calculator->calculate(600, $windows, $this->from, $this->to, $this->now);

    expect($result['utilization_percent'])->toBe(100.0)
        ->and($result['utilization_capped'])->toBeTrue()
        ->and($result['actual_percent'])->toBe(125.0)
        ->and($result['utilized_minutes'])->toBe(600);
});

it('rounds the percentage to one decimal place', function (): void {
    $windows = [[utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')]];

    expect($this->calculator->calculate(160, $windows, $this->from, $this->to, $this->now)['utilization_percent'])->toBe(33.3)
        ->and($this->calculator->calculate(320, $windows, $this->from, $this->to, $this->now)['utilization_percent'])->toBe(66.7);
});

it('counts overlapping assignment windows once', function (): void {
    $windows = [
        [utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')],
        [utilizationAt('2026-09-22 04:00:00'), utilizationAt('2026-09-22 10:00:00')],
    ];

    $scheduled = $this->calculator->scheduledMinutes($windows, $this->from, $this->to, $this->now);

    expect($scheduled)->toBe(600);
});

it('counts a window nested inside another once and merges touching windows', function (): void {
    $nested = [
        [utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')],
        [utilizationAt('2026-09-22 02:00:00'), utilizationAt('2026-09-22 04:00:00')],
    ];
    $touching = [
        [utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 04:00:00')],
        [utilizationAt('2026-09-22 04:00:00'), utilizationAt('2026-09-22 08:00:00')],
    ];

    expect($this->calculator->scheduledMinutes($nested, $this->from, $this->to, $this->now))->toBe(480)
        ->and($this->calculator->scheduledMinutes($touching, $this->from, $this->to, $this->now))->toBe(480);
});

it('clips windows that start before or end after the week', function (): void {
    $windows = [
        [utilizationAt('2026-09-20 22:00:00'), utilizationAt('2026-09-21 02:00:00')],
        [utilizationAt('2026-09-27 23:00:00'), utilizationAt('2026-09-28 03:00:00')],
    ];

    expect($this->calculator->scheduledMinutes($windows, $this->from, $this->to, $this->now))->toBe(180);
});

it('measures an open-ended window only up to now', function (): void {
    $now = utilizationAt('2026-09-23 06:00:00');
    $windows = [[utilizationAt('2026-09-23 00:00:00'), null]];

    expect($this->calculator->scheduledMinutes($windows, $this->from, $this->to, $now))->toBe(360);
});

it('excludes the part of the week that has not happened yet', function (): void {
    $now = utilizationAt('2026-09-23 06:00:00');
    $windows = [[utilizationAt('2026-09-24 00:00:00'), utilizationAt('2026-09-24 08:00:00')]];

    $result = $this->calculator->calculate(0, $windows, $this->from, $this->to, $now);

    expect($result['scheduled_minutes'])->toBe(0)
        ->and($result['utilization_percent'])->toBeNull();
});

it('ignores inverted windows and windows wholly outside the week', function (): void {
    $windows = [
        [utilizationAt('2026-09-22 08:00:00'), utilizationAt('2026-09-22 06:00:00')],
        [utilizationAt('2026-09-10 00:00:00'), utilizationAt('2026-09-10 08:00:00')],
    ];

    expect($this->calculator->scheduledMinutes($windows, $this->from, $this->to, $this->now))->toBe(0);
});

it('treats negative used minutes as zero', function (): void {
    $windows = [[utilizationAt('2026-09-22 00:00:00'), utilizationAt('2026-09-22 08:00:00')]];

    $result = $this->calculator->calculate(-5, $windows, $this->from, $this->to, $this->now);

    expect($result['utilized_minutes'])->toBe(0)
        ->and($result['utilization_percent'])->toBe(0.0);
});

it('returns null from percent() when there is no scheduled time', function (): void {
    expect($this->calculator->percent(100, 0))->toBeNull()
        ->and($this->calculator->percent(100, -5))->toBeNull()
        ->and($this->calculator->percent(-10, 480))->toBe(0.0);
});
