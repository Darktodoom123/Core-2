<?php

namespace App\Platform\Gpt\Services;

use Carbon\CarbonImmutable;

final class DispatchAdviceQualityGate
{
    /** A full ISO date-time with its offset, which names one exact moment. */
    private const ISO_MOMENT = '/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s?(?:Z\b|[+-]\d{2}:?\d{2}\b)/';

    /** Skips codes such as CR-09AM, but not the end of a range such as 8 AM-9 PM or NOON-9 PM. */
    private const TWELVE_HOUR = '/(?<![\d:])(?<!(?-i:(?![AP]M-|ON-)[A-Z]{2}-))(0?[1-9]|1[0-2])(?::([0-5]\d))?\s?([ap])\.?m\b\.?/i';

    private const TWENTY_FOUR_HOUR = '/(?<![\d:+-])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/';

    /** @param array<string, mixed> $payload
     * @param  array<string, mixed>  $context
     */
    public function hasSupportedClockTimes(array $payload, array $context): bool
    {
        $job = $context['job'] ?? [];
        $start = is_array($job) ? ($job['scheduled_start'] ?? null) : null;
        $end = is_array($job) ? ($job['scheduled_end'] ?? null) : null;
        $timezone = is_array($job) ? ($job['schedule_timezone'] ?? null) : null;

        [$moments, $clocks] = $this->times(json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        if ($moments === [] && $clocks === []) {
            return true;
        }
        if (! is_string($start) || ! is_string($end) || ! is_string($timezone) || $timezone === '') {
            return false;
        }

        // Clock times are read on the local calendar days the job covers.
        $windowStart = CarbonImmutable::parse($start)->setTimezone($timezone);
        $windowEnd = CarbonImmutable::parse($end)->setTimezone($timezone);
        foreach ($moments as $moment) {
            if (! CarbonImmutable::parse($moment)->betweenIncluded($windowStart, $windowEnd)) {
                return false;
            }
        }
        foreach ($clocks as $clock) {
            if (! $windowStart->setTimeFromTimeString($clock)->betweenIncluded($windowStart, $windowEnd)
                && ! $windowEnd->setTimeFromTimeString($clock)->betweenIncluded($windowStart, $windowEnd)) {
                return false;
            }
        }

        return true;
    }

    /** @return array{list<string>, list<string>} exact moments, then 24-hour clock times */
    private function times(string $text): array
    {
        preg_match_all(self::ISO_MOMENT, $text, $isoMatches);
        $text = (string) preg_replace(self::ISO_MOMENT, ' ', $text);

        $clocks = [];
        preg_match_all(self::TWELVE_HOUR, $text, $twelveHour, PREG_SET_ORDER);
        foreach ($twelveHour as [, $hour, $minute, $half]) {
            $clocks[] = sprintf('%02d:%02d', ((int) $hour % 12) + (strtolower($half) === 'p' ? 12 : 0), (int) $minute);
        }
        $text = (string) preg_replace(self::TWELVE_HOUR, ' ', $text);
        preg_match_all(self::TWENTY_FOUR_HOUR, $text, $twentyFourHour);

        return [$isoMatches[0], [...$clocks, ...$twentyFourHour[0]]];
    }
}
