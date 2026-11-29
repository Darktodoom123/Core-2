<?php

namespace App\Modules\HoursOfService\Enums;

enum ShiftStatus: string
{
    case ACTIVE = 'active';
    case ON_BREAK = 'on_break';
    case COMPLETED = 'completed';
    case LOCKED_OUT = 'locked_out';

    public function label(): string
    {
        return match ($this) {
            self::ACTIVE => 'Active Shift',
            self::ON_BREAK => 'On Break',
            self::COMPLETED => 'Shift Completed',
            self::LOCKED_OUT => 'Rest Lockout Active',
        };
    }

    public static function fromDutyStatus(DutyStatus $dutyStatus): self
    {
        return match ($dutyStatus) {
            DutyStatus::ON_BREAK => self::ON_BREAK,
            DutyStatus::OFF_DUTY => self::COMPLETED,
            DutyStatus::OPERATING, DutyStatus::DRIVING, DutyStatus::STANDBY => self::ACTIVE,
        };
    }

    /** @return list<self> */
    public static function openValues(): array
    {
        return [self::ACTIVE, self::ON_BREAK, self::LOCKED_OUT];
    }

    public function isOpen(): bool
    {
        return in_array($this, self::openValues(), true);
    }
}
