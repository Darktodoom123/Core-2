<?php

namespace App\Modules\Fuel\Enums;

enum FuelRequestStatus: string
{
    case Submitted = 'submitted';
    case Forwarded = 'forwarded';
    case Approved = 'approved';
    case Rejected = 'rejected';
    case Verified = 'verified';
    case Logged = 'logged';
    case Withdrawn = 'withdrawn';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Submitted => 'Submitted',
            self::Forwarded => 'Forwarded',
            self::Approved => 'Approved',
            self::Rejected => 'Rejected',
            self::Verified => 'Verified',
            self::Logged => 'Logged',
            self::Withdrawn => 'Withdrawn',
            self::Cancelled => 'Cancelled',
        };
    }

    public function isAwaitingDecision(): bool
    {
        return $this === self::Submitted || $this === self::Forwarded;
    }

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Submitted => [self::Forwarded, self::Withdrawn],
            self::Forwarded => [self::Approved, self::Rejected, self::Withdrawn],
            self::Approved => [self::Verified, self::Cancelled],
            self::Verified => [self::Logged, self::Cancelled],
            self::Rejected, self::Logged, self::Withdrawn, self::Cancelled => [],
        };
    }

    public function canTransitionTo(self $next): bool
    {
        return in_array($next, $this->allowedTransitions(), true);
    }

    public function isTerminal(): bool
    {
        return $this->allowedTransitions() === [];
    }
}
