<?php

namespace App\Modules\Dispatch\Enums;

enum DispatchAssignmentOfferStatus: string
{
    case Proposed = 'proposed';
    case Offered = 'offered';
    case Accepted = 'accepted';
    case Rejected = 'rejected';
    case Withdrawn = 'withdrawn';
    case Expired = 'expired';
    case Ended = 'ended';

    public function terminal(): bool
    {
        return in_array($this, [self::Rejected, self::Withdrawn, self::Expired, self::Ended], true);
    }

    /**
     * proposed → offered → accepted / rejected / withdrawn / expired; an
     * accepted offer can still be withdrawn or ended. A proposal that was
     * never sent can only be sent or withdrawn.
     *
     * @return list<self>
     */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Proposed => [self::Offered, self::Withdrawn],
            self::Offered => [self::Accepted, self::Rejected, self::Withdrawn, self::Expired],
            self::Accepted => [self::Withdrawn, self::Ended],
            self::Rejected, self::Withdrawn, self::Expired, self::Ended => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    /** @return list<self> */
    public static function openValues(): array
    {
        return [self::Proposed, self::Offered, self::Accepted];
    }
}
