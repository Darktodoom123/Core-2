<?php

namespace App\Modules\Dvir\Policies;

use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Models\DvirInspectionPhoto;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;

final class DvirInspectionPolicy
{
    public function viewAny(User $user): bool
    {
        if (! $user->is_active) {
            return false;
        }

        return $this->hasOperatorPermission($user) || $this->hasInspectorPermission($user);
    }

    public function create(User $user): bool
    {
        if (! $user->is_active) {
            return false;
        }

        return $this->hasOperatorPermission($user) || $this->hasInspectorAuthority($user);
    }

    public function view(User $user, DvirInspection $inspection): bool
    {
        if (! $user->is_active) {
            return false;
        }

        if ((int) $inspection->user_id === (int) $user->id) {
            return true;
        }

        if ($this->hasInspectorPermission($user)) {
            return true;
        }

        if ($inspection->operational_asset_id !== null) {
            return OperationalAsset::query()
                ->visibleTo($user)
                ->whereKey($inspection->operational_asset_id)
                ->exists();
        }

        return false;
    }

    public function viewPhoto(User $user, DvirInspectionPhoto $photo): bool
    {
        if (! $user->is_active) {
            return false;
        }

        return $this->view($user, $photo->inspection);
    }

    public function hasInspectorAuthority(User $user): bool
    {
        return $user->can(PermissionName::FleetInspect->value)
            || $user->can(PermissionName::EquipmentInspect->value);
    }

    private function hasOperatorPermission(User $user): bool
    {
        return $user->can(PermissionName::FleetViewAssigned->value)
            || $user->can(PermissionName::EquipmentViewAssigned->value);
    }

    private function hasInspectorPermission(User $user): bool
    {
        return $this->hasInspectorAuthority($user)
            || $user->can(PermissionName::FleetViewAll->value)
            || $user->can(PermissionName::EquipmentViewAll->value);
    }
}
