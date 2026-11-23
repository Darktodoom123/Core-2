<?php

namespace App\Modules\Dispatch\Planning\Enums;

enum ProjectPlanStatus: string
{
    case Draft = 'draft';
    case Approved = 'approved';

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Draft => [self::Approved],
            self::Approved => [self::Draft],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    public function isApproved(): bool
    {
        return $this === self::Approved;
    }
}
