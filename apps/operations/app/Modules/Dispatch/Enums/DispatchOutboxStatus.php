<?php

namespace App\Modules\Dispatch\Enums;

enum DispatchOutboxStatus: string
{
    case Pending = 'pending';
    case Processing = 'processing';
    case Failed = 'failed';
    case Delivered = 'delivered';

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Pending, self::Failed => [self::Processing],
            self::Processing => [self::Delivered, self::Failed],
            self::Delivered => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    public function canClaimForDelivery(): bool
    {
        return $this->canTransitionTo(self::Processing);
    }
}
