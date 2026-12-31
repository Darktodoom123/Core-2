<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Support;

/**
 * Adds what a person is booked on to what is recorded about them (BR-ASG-007).
 * It only ever makes a "ready" or "available" answer more careful.
 *
 * @phpstan-type JobNow array{id: int, reference: string, title: string, status: array{value: string, label: string}}
 * @phpstan-type Readiness array{state: 'ready'|'check'|'unavailable'|'blocked', reason: string|null, roles: list<array{type: string, label: string, eligible: bool, reason: string|null}>}
 */
final class OperatorDayState
{
    /**
     * @param  Readiness  $standing
     * @param  JobNow|null  $jobNow
     * @return Readiness
     */
    public static function readiness(array $standing, ?array $jobNow, bool $hasOverlap = false): array
    {
        return match (true) {
            $standing['state'] !== 'ready' => $standing,
            $hasOverlap => [...$standing, 'state' => 'check', 'reason' => 'Booked on two jobs at the same time'],
            $jobNow !== null => [...$standing, 'state' => 'check', 'reason' => "On a job now: {$jobNow['reference']}"],
            default => $standing,
        };
    }

    /**
     * @param  array{value: string, label: string}  $recorded
     * @param  JobNow|null  $jobNow
     * @return array{value: string, label: string}
     */
    public static function availability(array $recorded, ?array $jobNow): array
    {
        return $jobNow === null || in_array($recorded['value'], ['unavailable', 'on_leave'], true)
            ? $recorded
            : ['value' => 'on_job_now', 'label' => 'On a job now'];
    }
}
