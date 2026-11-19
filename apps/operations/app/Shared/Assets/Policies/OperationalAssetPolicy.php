<?php

namespace App\Shared\Assets\Policies;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;

final class OperationalAssetPolicy
{
    public function viewAny(User $user): bool
    {
        return collect([PermissionName::FleetViewAll, PermissionName::FleetViewAssigned, PermissionName::EquipmentViewAll, PermissionName::EquipmentViewAssigned])->contains(fn (PermissionName $permission): bool => $user->can($permission->value));
    }

    public function view(User $user, OperationalAsset $asset): bool
    {
        return $user->can(PermissionName::FleetViewAll->value) || $user->can(PermissionName::EquipmentViewAll->value)
            || OperationalAsset::query()->visibleTo($user)->whereKey($asset->id)->exists();
    }

    /**
     * Fleet kinds need fleet.update_status; crane and equipment kinds need
     * equipment.update_status. With no kind (or an unknown one), any holder
     * may proceed so validation, not a 403, rejects the bad input.
     */
    public function create(User $user, ?string $kind = null): bool
    {
        if (in_array($kind, OperationalAsset::FLEET_KINDS, true)) {
            return $user->can(PermissionName::FleetUpdateStatus->value);
        }

        if (in_array($kind, OperationalAsset::EQUIPMENT_KINDS, true)) {
            return $user->can(PermissionName::EquipmentUpdateStatus->value);
        }

        return $user->can(PermissionName::FleetUpdateStatus->value)
            || $user->can(PermissionName::EquipmentUpdateStatus->value);
    }
}
