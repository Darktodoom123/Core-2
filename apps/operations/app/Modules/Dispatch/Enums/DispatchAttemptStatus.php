<?php

namespace App\Modules\Dispatch\Enums;

enum DispatchAttemptStatus: string
{
    case Draft = 'draft';
    case Dispatched = 'dispatched';
    case EnRoute = 'en_route';
    case Arrived = 'arrived';
    case Working = 'working';
    case Completed = 'completed';
    case Cancelled = 'cancelled';

    public function isTerminal(): bool
    {
        return match ($this) {
            self::Completed, self::Cancelled => true,
            default => false,
        };
    }

    /**
     * Explicit state transition table for DispatchExecutionAttempt records.
     *
     * @return list<self>
     */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Draft => [self::Dispatched, self::Cancelled],
            self::Dispatched => [self::EnRoute, self::Cancelled],
            self::EnRoute => [self::Arrived, self::Cancelled],
            self::Arrived => [self::Working, self::Cancelled],
            self::Working => [self::Completed, self::Cancelled],
            self::Completed, self::Cancelled => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    public function nextProgressStatus(): ?self
    {
        return match ($this) {
            self::Dispatched => self::EnRoute,
            self::EnRoute => self::Arrived,
            self::Arrived => self::Working,
            self::Working => self::Completed,
            default => null,
        };
    }
}
