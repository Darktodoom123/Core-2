<?php

namespace App\Platform\Attachments\Policies;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fleet\Models\AssetDocument;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Attachments\Services\AttachmentOwnerResolver;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\Relation;

class AttachmentPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->can(PermissionName::ReportsViewAll->value)
            || $user->can(PermissionName::ReportsViewDispatch->value)
            || $user->can(PermissionName::DispatchViewAll->value);
    }

    public function view(User $user, Attachment $attachment): bool
    {
        return $this->canAccess($user, $attachment);
    }

    public function download(User $user, Attachment $attachment): bool
    {
        return $this->canAccess($user, $attachment);
    }

    public function create(User $user): bool
    {
        return $user->is_active;
    }

    public function uploadTo(User $user, Model $owner): bool
    {
        if (! $user->is_active) {
            return false;
        }

        return match (true) {
            $owner instanceof DispatchJob => $user->can('update', $owner),
            $owner instanceof AssetDocument => $user->can('update', $owner),
            $owner instanceof PersonnelCredential => $user->can('update', $owner),
            $owner instanceof OperationalAsset => $user->can(PermissionName::FleetUpdateStatus->value)
                || $user->can(PermissionName::FleetMaintain->value)
                || $user->can(PermissionName::FleetInspect->value)
                || $user->can(PermissionName::EquipmentUpdateStatus->value)
                || $user->can(PermissionName::EquipmentMaintain->value)
                || $user->can(PermissionName::EquipmentInspect->value),
            $owner instanceof FuelRequest => (
                $user->can(PermissionName::FuelRecord->value)
                || $user->can(PermissionName::FuelVerify->value)
                || $user->can(PermissionName::FuelRequest->value)
            ) && (
                (int) $owner->requester_id === (int) $user->id
                || $user->can(PermissionName::FuelViewAll->value)
            ),
            $owner instanceof FuelLog => (
                $user->can(PermissionName::FuelRecord->value)
                || $user->can(PermissionName::FuelRecordProxy->value)
                || $user->can(PermissionName::FuelVerify->value)
            ) && $this->canUploadToFuelLog($user, $owner),
            $owner instanceof JobReport => $this->canUploadToJobReport($user, $owner),
            $owner instanceof User => (int) $user->id === (int) $owner->id || $user->can(PermissionName::UsersManage->value),
            default => false,
        };
    }

    public function delete(User $user, Attachment $attachment): bool
    {
        return $user->id === $attachment->uploaded_by || $user->can(PermissionName::SystemConfigure->value);
    }

    private function canUploadToJobReport(User $user, JobReport $report): bool
    {
        if ((int) $user->id === (int) $report->author_id) {
            return true;
        }

        if ($user->can(PermissionName::DispatchUpdate->value) && $user->can('view', $report)) {
            return true;
        }

        if (! $user->can(PermissionName::ReportsViewOwn->value)
            && ! $user->can(PermissionName::DispatchUpdateOwnStatus->value)) {
            return false;
        }

        return $report->job()
            ->whereHas('personnelAssignments', static function ($query) use ($user): void {
                $query->where(static function ($open): void {
                    $open->whereNull('active_until')->orWhere('active_until', '>', now());
                })
                    ->where('user_id', $user->id)
                    ->where(static function ($statusQuery): void {
                        $statusQuery->whereNull('response_status')
                            ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
                    });
            })
            ->exists();
    }

    private function canUploadToFuelLog(User $user, FuelLog $fuelLog): bool
    {
        /** @var FuelRequest|null $fuelRequest */
        $fuelRequest = $fuelLog->relationLoaded('request')
            ? $fuelLog->request
            : $fuelLog->request()->first();

        return $fuelRequest !== null
            && ((int) $fuelRequest->requester_id === (int) $user->id || $user->can(PermissionName::FuelViewAll->value));
    }

    private function canAccess(User $user, Attachment $attachment): bool
    {
        if ((int) $user->id === (int) $attachment->uploaded_by) {
            return true;
        }

        $owner = $this->resolveOwner($attachment);
        if (! $owner) {
            return false;
        }

        return match (true) {
            $owner instanceof JobReport => $user->can('view', $owner),
            $owner instanceof DispatchJob => $user->can('view', $owner),
            $owner instanceof OperationalAsset => $user->can('view', $owner),
            $owner instanceof FuelRequest => $user->can('view', $owner),
            $owner instanceof FuelLog => $user->can('view', $owner),
            $owner instanceof PersonnelCredential => $user->can('view', $owner),
            $owner instanceof AssetDocument => $user->can('view', $owner),
            $owner instanceof User => (int) $user->id === (int) $owner->id || $user->can(PermissionName::UsersManage->value),
            default => false,
        };
    }

    private function resolveOwner(Attachment $attachment): ?Model
    {
        if ($attachment->relationLoaded('owner')) {
            $loaded = $attachment->getRelation('owner');

            return $loaded instanceof Model ? $loaded : null;
        }

        $ownerType = (string) $attachment->owner_type;
        if ($ownerType === '') {
            return null;
        }

        $ownerClass = Relation::getMorphedModel($ownerType)
            ?? AttachmentOwnerResolver::classFor($ownerType)
            ?? match (strtolower($ownerType)) {
                'user', 'users' => User::class,
                default => null,
            };

        if ($ownerClass === null && class_exists($ownerType) && is_subclass_of($ownerType, Model::class)) {
            $ownerClass = $ownerType;
        }

        if ($ownerClass === null) {
            return null;
        }

        return $ownerClass::query()->find($attachment->owner_id);
    }
}
