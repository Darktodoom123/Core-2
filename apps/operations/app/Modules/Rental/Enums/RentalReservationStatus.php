<?php

namespace App\Modules\Rental\Enums;

enum RentalReservationStatus: string
{
    case Requested = 'requested';
    case Reserved = 'reserved';
    case CheckedOut = 'checked_out';
    case Returned = 'returned';
    case Cancelled = 'cancelled';

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Requested => [self::Reserved, self::Cancelled],
            self::Reserved => [self::CheckedOut, self::Cancelled],
            self::CheckedOut => [self::Returned],
            self::Returned => [],
            self::Cancelled => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    public function canApprove(): bool
    {
        return $this->canTransitionTo(self::Reserved);
    }

    public function canCheckout(): bool
    {
        return $this->canTransitionTo(self::CheckedOut);
    }

    public function canReturn(): bool
    {
        return $this->canTransitionTo(self::Returned);
    }

    public function canCancel(): bool
    {
        return $this->canTransitionTo(self::Cancelled);
    }
}
