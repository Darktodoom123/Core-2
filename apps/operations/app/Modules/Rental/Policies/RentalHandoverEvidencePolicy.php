<?php

namespace App\Modules\Rental\Policies;

use App\Modules\Rental\Models\RentalHandoverEvidence;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;

final class RentalHandoverEvidencePolicy
{
    public function view(User $user, RentalHandoverEvidence $evidence): bool
    {
        if (! $user->is_active) {
            return false;
        }

        if (
            $user->can(PermissionName::RentalView->value)
            || $user->can(PermissionName::RentalCheckout->value)
            || $user->can(PermissionName::RentalReturn->value)
            || $user->can(PermissionName::DispatchViewAll->value)
        ) {
            return true;
        }

        if ($evidence->dispatchJob !== null && $user->can('view', $evidence->dispatchJob)) {
            return true;
        }

        if ($user->can(PermissionName::RentalOperate->value) || $user->can(PermissionName::DispatchUpdateOwnStatus->value)) {
            $reservation = $evidence->reservation;
            if ($reservation !== null && $reservation->operatorAssignments()->where('user_id', $user->id)->exists()) {
                return true;
            }

            if ($evidence->dispatchJob !== null && $evidence->dispatchJob->personnelAssignments()->open()->where('user_id', $user->id)->exists()) {
                return true;
            }

            if ($evidence->submitted_by !== null && (int) $evidence->submitted_by === (int) $user->id) {
                return true;
            }
        }

        return false;
    }
}
