<?php

namespace App\Platform\Identity\Enums;

enum PersonnelCredentialStatus: string
{
    case Active = 'active';
    case Revoked = 'revoked';
    case Superseded = 'superseded';

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Active => [self::Revoked, self::Superseded],
            self::Revoked, self::Superseded => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }
}
