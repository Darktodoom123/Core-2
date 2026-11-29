<?php

namespace App\Shared\Assets\Enums;

enum MaintenanceWorkOrderStatus: string
{
    case Pending = 'pending';
    case UnderMaintenance = 'under_maintenance';
    case RepairCompleted = 'repair_completed';
    case ReadyForService = 'ready_for_service';

    /** @return list<self> */
    public function allowedTransitions(): array
    {
        return match ($this) {
            self::Pending => [self::UnderMaintenance, self::RepairCompleted, self::ReadyForService],
            self::UnderMaintenance => [self::RepairCompleted, self::ReadyForService],
            self::RepairCompleted => [self::ReadyForService],
            self::ReadyForService => [],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    public function isReleased(): bool
    {
        return $this === self::ReadyForService;
    }
}
