<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Enums;

enum IntegrationPeer: string
{
    case Core1 = 'core1';
    case Core3 = 'core3';
    case Core4 = 'core4';
    case CoreHr = 'core_hr';
    case Wfm = 'wfm';

    public function label(): string
    {
        return match ($this) {
            self::Core1 => 'Core 1',
            self::Core3 => 'Core 3',
            self::Core4 => 'Core 4',
            self::CoreHr => 'Core HR',
            self::Wfm => 'Workforce Management',
        };
    }

    /** @return list<string> */
    public static function values(): array
    {
        return array_map(static fn (self $peer): string => $peer->value, self::cases());
    }
}
