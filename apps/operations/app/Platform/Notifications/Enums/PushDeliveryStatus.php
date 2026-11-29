<?php

namespace App\Platform\Notifications\Enums;

enum PushDeliveryStatus: string
{
    case Queued = 'queued';
    case Accepted = 'accepted';
    case Delivered = 'delivered';
    case Failed = 'failed';
    case Opened = 'opened';

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Queued => [self::Accepted, self::Failed],
            self::Accepted => [self::Delivered, self::Failed, self::Opened],
            self::Delivered => [self::Opened],
            self::Failed, self::Opened => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }
}
