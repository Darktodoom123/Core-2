<?php

namespace App\Modules\Assignment\Services;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalOperatorAssignment;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\PersonnelProfile;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Data\AssetUsageSource;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\AssetInspectionReadiness;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

final class DispatchResourceEligibility
{
    private const STANDING_ASSIGNMENT_TYPES = ['crane_operator', 'driver'];

    private const UNASSIGNABLE_AVAILABILITY = ['unavailable', 'on_leave'];

    private const BLOCKING_CREDENTIAL_STATUSES = ['missing', 'expired', 'inactive', 'not_yet_valid'];

    public function __construct(
        private readonly OperationalAssetAvailability $availability,
        private readonly AssetInspectionReadiness $inspectionReadiness,
        private readonly AssetPreventiveMaintenance $preventiveMaintenance,
    ) {}

    /**
     * @return array{
     *     eligible: bool,
     *     reasons: list<string>,
     *     availability: array{value: string, label: string},
     *     account_status: array{value: string, label: string},
     *     credential: array{kind: string|null, label: string, status: string, expires_at: string|null, expires_soon: bool},
     *     schedule_conflicts: list<array{id: int, source: 'dispatch'|'rental', reference: string, scheduled_start: string|null, scheduled_end: string|null}>,
     *     already_assigned: bool
     * }
     */
    public function personnel(
        User $user,
        string $assignmentType,
        DispatchJob $job,
        bool $ignoreCurrentJobAssignment = false,
    ): array {
        $reasons = [];

        if (! $this->roleQualifies($user, $assignmentType)) {
            $reasons[] = 'Personnel role does not qualify for this assignment type.';
        }

        $accountStatus = $this->accountStatus($user);

        if ($accountStatus['value'] !== 'active') {
            $reasons[] = "Account is {$accountStatus['label']}.";
        }

        $availability = $this->availabilityOf($user);

        if (in_array($availability['value'], self::UNASSIGNABLE_AVAILABILITY, true)) {
            $reasons[] = "Availability is {$availability['label']}.";
        }

        $credential = $this->credential($user, $assignmentType, $job->scheduled_start ?? now());
        if (in_array($credential['status'], self::BLOCKING_CREDENTIAL_STATUSES, true)) {
            $reasons[] = match ($credential['status']) {
                'missing' => "{$credential['label']} is missing.",
                'expired' => "{$credential['label']} is expired at the scheduled start.",
                'inactive' => "{$credential['label']} is inactive.",
                'not_yet_valid' => "{$credential['label']} is not valid by the scheduled start.",
            };
        }

        $conflicts = $this->personnelScheduleConflicts($user, $job);
        if ($ignoreCurrentJobAssignment) {
            $conflicts = array_values(array_filter(
                $conflicts,
                static fn (array $conflict): bool => ! ($conflict['source'] === 'dispatch' && $conflict['id'] === $job->id),
            ));
        }
        $alreadyAssigned = collect($conflicts)->contains(
            static fn (array $conflict): bool => $conflict['source'] === 'dispatch' && $conflict['id'] === $job->id,
        );

        foreach ($conflicts as $conflict) {
            if ($conflict['source'] === 'rental') {
                $reasons[] = "Schedule overlaps rental {$conflict['reference']}.";
            } else {
                $reasons[] = $conflict['id'] === $job->id
                    ? 'Personnel is already assigned to this dispatch.'
                    : "Schedule overlaps dispatch {$conflict['reference']}.";
            }
        }

        return [
            'eligible' => $reasons === [],
            'reasons' => $reasons,
            'availability' => $availability,
            'account_status' => $accountStatus,
            'credential' => $credential,
            'schedule_conflicts' => $conflicts,
            'already_assigned' => $alreadyAssigned,
        ];
    }

    /**
     * Whether an Operator could be assigned on a given day, before any job is chosen.
     * Schedule conflicts and hours of service are not part of this: they depend on the job.
     *
     * @return array{
     *     state: 'ready'|'check'|'unavailable'|'blocked',
     *     reason: string|null,
     *     roles: list<array{type: string, label: string, eligible: bool, reason: string|null}>
     * }
     */
    public function standing(User $user, ?CarbonInterface $at = null): array
    {
        $at ??= now('Asia/Manila');
        $account = $this->accountStatus($user);
        $availability = $this->availabilityOf($user);
        $onHold = in_array($availability['value'], self::UNASSIGNABLE_AVAILABILITY, true);
        $accountReason = $account['value'] === 'active' ? null : 'Account is '.strtolower($account['label']);

        $roles = [];
        $credentials = [];
        foreach (self::STANDING_ASSIGNMENT_TYPES as $type) {
            $credential = $this->credential($user, $type, $at);
            $blockedByCredential = in_array($credential['status'], self::BLOCKING_CREDENTIAL_STATUSES, true);
            $reason = match (true) {
                $accountReason !== null => $accountReason,
                ! $this->roleQualifies($user, $type) => 'Role does not qualify for assignment',
                $blockedByCredential => $this->standingCredentialReason($credential),
                $onHold => $availability['label'],
                default => null,
            };
            $credentials[] = $credential;
            $roles[] = [
                'type' => $type,
                'label' => $this->personnelAssignmentLabel($type),
                'eligible' => $reason === null,
                'reason' => $reason,
            ];
        }

        $credentialBlocked = array_filter(
            $credentials,
            static fn (array $credential): bool => ! in_array($credential['status'], self::BLOCKING_CREDENTIAL_STATUSES, true),
        ) === [];

        [$state, $reason] = match (true) {
            $accountReason !== null => ['blocked', $accountReason],
            $credentialBlocked => ['blocked', $this->standingCredentialSummary($credentials)],
            $onHold => ['unavailable', $availability['label']],
            ! in_array(true, array_column($roles, 'eligible'), true) => ['blocked', $roles[0]['reason']],
            $availability['value'] === 'not_recorded' => ['check', 'Availability not recorded'],
            $availability['value'] !== 'available' => ['check', 'Availability recorded as '.strtolower($availability['label'])],
            default => ['ready', null],
        };

        return ['state' => $state, 'reason' => $reason, 'roles' => $roles];
    }

    /**
     * @param  list<int>  $excludedAssignmentIds
     * @return array{
     *     eligible: bool,
     *     reasons: list<string>,
     *     activation_constraints: list<string>,
     *     readiness: array{value: string, label: string},
     *     blocking_maintenance_count: int,
     *     schedule_conflicts: list<array{id: int, reference: string, scheduled_start: string|null, scheduled_end: string|null}>,
     *     already_assigned: bool
     * }
     */
    public function asset(
        OperationalAsset $asset,
        string $assignmentType,
        DispatchJob $job,
        array $excludedAssignmentIds = [],
        bool $excludeCurrentJob = false,
        bool $requireActivationClearance = false,
    ): array {
        $reasons = [];

        $matchesKind = $asset->kind === $assignmentType
            || ($assignmentType === 'crane' && $asset->kind === 'mobile_crane');

        if (! $matchesKind) {
            $reasons[] = "Asset kind {$asset->kind} does not match {$assignmentType}.";
        }

        $needsClearance = $excludeCurrentJob || $requireActivationClearance;
        $assessment = $this->availability->assess(new AssetUsageRequest(
            assetId: (int) $asset->id,
            usageType: $excludeCurrentJob
                ? AssetUsageType::DispatchActivate
                : ($excludedAssignmentIds === [] ? AssetUsageType::DispatchAssign : AssetUsageType::DispatchReassign),
            windowStart: $job->scheduled_start?->toImmutable(),
            windowEnd: $job->scheduled_end?->toImmutable(),
            source: new AssetUsageSource('dispatch_job', (int) $job->id),
            excludedAssignmentIds: $excludedAssignmentIds,
            requireActivationClearance: $requireActivationClearance,
        ));
        $conflicts = [];
        $alreadyAssigned = false;
        $blockingMaintenanceCount = 0;
        foreach ($assessment->conflicts as $conflict) {
            if ($conflict->code === 'asset.not_dispatchable') {
                $reasons[] = "Readiness is {$asset->status->label()}.";
            } elseif ($conflict->code === 'asset.maintenance_block') {
                $count = (int) ($conflict->details['count'] ?? 1);
                $blockingMaintenanceCount = $count;
                $reasons[] = $count === 1 ? 'One open maintenance item blocks dispatch.' : "{$count} open maintenance items block dispatch.";
            } elseif ($conflict->code === 'dispatch.assignment_overlap') {
                $details = $conflict->details;
                $sourceId = $conflict->source === null ? 0 : $conflict->source->aggregateId;
                $scheduledStart = isset($details['scheduled_start']) ? (string) $details['scheduled_start'] : null;
                $scheduledEnd = isset($details['scheduled_end']) ? (string) $details['scheduled_end'] : null;
                $conflicts[] = [
                    'id' => $sourceId,
                    'reference' => (string) ($details['reference'] ?? 'another dispatch'),
                    'scheduled_start' => $scheduledStart,
                    'scheduled_end' => $scheduledEnd,
                ];
                $alreadyAssigned = $sourceId === $job->id;
                $reasons[] = $alreadyAssigned ? 'Asset is already assigned to this dispatch.' : "Schedule overlaps dispatch {$details['reference']}.";
            } else {
                $reasons[] = $conflict->message;
            }
        }

        $asset->loadMissing(['inspections', 'latestDvirInspection']);
        $defectiveDvir = $this->inspectionReadiness->latestDefectiveDvir($asset);
        $inspectionBlocked = $needsClearance
            ? $this->inspectionReadiness->lacksPassingClearance($asset->inspections, $asset->latestDvirInspection, $defectiveDvir)
            : $this->inspectionReadiness->hasUnsafeEvidence($asset->inspections, $asset->latestDvirInspection, $defectiveDvir);
        if ($inspectionBlocked) {
            $reasons[] = $needsClearance
                ? 'A completed passing workshop inspection is required before activation; a later defect removes clearance.'
                : 'Recorded failed inspection or DVIR defects must be cleared before assignment.';
        }

        $activationConstraints = $this->inspectionReadiness->lacksPassingClearance($asset->inspections, $asset->latestDvirInspection, $defectiveDvir)
            ? ['A passing workshop inspection is still required.']
            : [];
        $maintenanceDueAt = $needsClearance ? null : $this->preventiveMaintenance->dueBefore($asset, $job->scheduled_end);
        if ($maintenanceDueAt !== null) {
            $activationConstraints[] = 'Preventive maintenance is due '.$this->preventiveMaintenance->describe($maintenanceDueAt).'; complete it before activation.';
        }

        return [
            'eligible' => $reasons === [] && $conflicts === [],
            'reasons' => array_values(array_unique($reasons)),
            'activation_constraints' => $activationConstraints,
            'readiness' => [
                'value' => $asset->status->value,
                'label' => $asset->status->label(),
            ],
            'blocking_maintenance_count' => $blockingMaintenanceCount,
            'schedule_conflicts' => $conflicts,
            'already_assigned' => $alreadyAssigned,
        ];
    }

    public function personnelAssignmentType(User $user): ?string
    {
        return match (true) {
            $user->hasRole(RoleName::CraneOperator->value) => RoleName::CraneOperator->value,
            default => null,
        };
    }

    public function personnelAssignmentLabel(string $assignmentType): string
    {
        return match ($assignmentType) {
            'driver' => 'Driver',
            'crane_operator', 'operator', 'lead', 'foreman', 'field_foreman' => 'Crane operator',
            default => 'Personnel',
        };
    }

    public function assetAssignmentLabel(string $assignmentType): string
    {
        return match ($assignmentType) {
            'truck' => 'Truck',
            'vehicle' => 'Vehicle',
            'crane' => 'Crane',
            'mobile_crane' => 'Mobile Crane',
            'tower_crane' => 'Tower Crane',
            'equipment' => 'Equipment',
            default => 'Asset',
        };
    }

    private function personnelRole(string $assignmentType): ?RoleName
    {
        return match ($assignmentType) {
            'crane_operator', 'operator', 'driver', 'lead', 'foreman', 'field_foreman' => RoleName::CraneOperator,
            default => null,
        };
    }

    private function roleQualifies(User $user, string $assignmentType): bool
    {
        $expectedRole = $this->personnelRole($assignmentType);

        return $expectedRole !== null && $user->hasRole($expectedRole->value);
    }

    /** @return array{value: string, label: string} */
    private function accountStatus(User $user): array
    {
        return match (true) {
            ! $user->is_active => ['value' => 'inactive', 'label' => 'Inactive'],
            $user->suspended_at !== null => ['value' => 'suspended', 'label' => 'Suspended'],
            default => ['value' => 'active', 'label' => 'Active'],
        };
    }

    /** @return array{value: string, label: string} */
    private function availabilityOf(User $user): array
    {
        $profile = $user->getRelationValue('personnelProfile');
        $value = $profile instanceof PersonnelProfile ? $profile->availability_status : 'not_recorded';

        return ['value' => $value, 'label' => $this->availabilityLabel($value)];
    }

    /** @param  array{kind: string|null, status: string, expires_at: string|null}  $credential */
    private function standingCredentialReason(array $credential): string
    {
        $name = $credential['kind'] === 'driver_license' ? 'driver licence' : 'operator certification';

        return match ($credential['status']) {
            'missing' => "No {$name} recorded",
            'expired' => ucfirst($name).' expired '.Carbon::parse((string) $credential['expires_at'])->format('j M Y'),
            'not_yet_valid' => ucfirst($name).' is not valid yet',
            default => ucfirst($name).' is not active',
        };
    }

    /** @param  list<array{kind: string|null, status: string, expires_at: string|null}>  $credentials */
    private function standingCredentialSummary(array $credentials): string
    {
        foreach ($credentials as $credential) {
            if ($credential['status'] !== 'missing') {
                return $this->standingCredentialReason($credential);
            }
        }

        return 'No operator certification or driver licence recorded';
    }

    /** @return array{kind: string|null, label: string, status: string, expires_at: string|null, expires_soon: bool} */
    private function credential(User $user, string $assignmentType, CarbonInterface $referenceAt): array
    {
        $kind = match ($assignmentType) {
            'driver' => 'driver_license',
            'crane_operator', 'operator', 'field_foreman', 'foreman', 'lead' => 'operator_certification',
            default => null,
        };

        if ($kind === null) {
            return [
                'kind' => null,
                'label' => 'No credential required',
                'status' => 'not_required',
                'expires_at' => null,
                'expires_soon' => false,
            ];
        }

        $credentials = $this->credentials($user)
            ->where('kind', $kind)
            ->sortByDesc(static fn (PersonnelCredential $credential): string => $credential->expires_at?->toDateString() ?? '9999-12-31')
            ->values();
        $scheduledDate = $referenceAt->toDateString();
        $valid = $credentials->first(static fn (PersonnelCredential $credential): bool => $credential->status === 'active'
            && ($credential->issued_at === null || $credential->issued_at->toDateString() <= $scheduledDate)
            && ($credential->expires_at === null || $credential->expires_at->toDateString() >= $scheduledDate));
        $label = match ($kind) {
            'driver_license' => 'Driver license',
            default => 'Operator certification',
        };

        if ($valid instanceof PersonnelCredential) {
            return [
                'kind' => $kind,
                'label' => $label,
                'status' => 'valid',
                'expires_at' => $valid->expires_at?->toDateString(),
                'expires_soon' => $valid->expiresSoon($referenceAt),
            ];
        }

        $latest = $credentials->first();
        if (! $latest instanceof PersonnelCredential) {
            return ['kind' => $kind, 'label' => $label, 'status' => 'missing', 'expires_at' => null, 'expires_soon' => false];
        }

        $status = match (true) {
            $latest->status !== 'active' => 'inactive',
            $latest->issued_at !== null && $latest->issued_at->toDateString() > $scheduledDate => 'not_yet_valid',
            default => 'expired',
        };

        return [
            'kind' => $kind,
            'label' => $label,
            'status' => $status,
            'expires_at' => $latest->expires_at?->toDateString(),
            'expires_soon' => false,
        ];
    }

    /** @return Collection<int, PersonnelCredential> */
    private function credentials(User $user): Collection
    {
        if ($user->relationLoaded('personnelCredentials')) {
            /** @var Collection<int, PersonnelCredential> $credentials */
            $credentials = $user->getRelation('personnelCredentials');

            return $credentials;
        }

        return $user->personnelCredentials()->get();
    }

    /**
     * @return list<array{id: int, source: 'dispatch'|'rental', reference: string, scheduled_start: string|null, scheduled_end: string|null}>
     */
    private function personnelScheduleConflicts(User $user, DispatchJob $job): array
    {
        if ($user->relationLoaded('dispatchAssignments')) {
            /** @var Collection<int, DispatchPersonnelAssignment> $assignments */
            $assignments = $user->getRelation('dispatchAssignments');
        } else {
            $assignments = $user->dispatchAssignments()
                ->whereNull('active_until')
                ->with('job')
                ->get();
        }

        if ($user->relationLoaded('rentalOperatorAssignments')) {
            /** @var Collection<int, RentalOperatorAssignment> $rentalAssignments */
            $rentalAssignments = $user->getRelation('rentalOperatorAssignments');
        } else {
            $rentalAssignments = $user->rentalOperatorAssignments()
                ->where(fn ($query) => $query->whereNull('active_until')->orWhere('active_until', '>', $job->scheduled_start ?? now()))
                ->with('reservation:id,reference,status,dispatch_job_id')
                ->get();
        }

        $conflicts = $this->scheduleConflicts($assignments, $job);
        $rentalConflicts = [];

        foreach ($rentalAssignments as $rentalAssignment) {
            $reservation = $rentalAssignment->reservation;
            if (! $reservation instanceof RentalReservation || $reservation->trashed()) {
                continue;
            }
            if (in_array($reservation->status, [RentalReservationStatus::Returned, RentalReservationStatus::Cancelled], true)) {
                continue;
            }
            if ((int) $reservation->dispatch_job_id === (int) $job->id
                || ($job->source_type === DispatchSourceType::RentalReservation->value
                    && $job->source_id !== null
                    && (int) $job->source_id === (int) $reservation->id)) {
                continue;
            }

            if (! $this->rentalAssignmentOverlapsJob($rentalAssignment, $job)) {
                continue;
            }

            $rentalConflicts['rental:'.$reservation->id] = [
                'id' => (int) $reservation->getKey(),
                'source' => 'rental',
                'reference' => (string) $reservation->reference,
                'scheduled_start' => $rentalAssignment->active_from->toIso8601String(),
                'scheduled_end' => $rentalAssignment->active_until->toIso8601String(),
            ];
        }

        return [...array_values($conflicts), ...array_values($rentalConflicts)];
    }

    /**
     * @param  iterable<DispatchPersonnelAssignment|DispatchAssetAssignment>  $assignments
     * @return array<string, array{id: int, source: 'dispatch', reference: string, scheduled_start: string|null, scheduled_end: string|null}>
     */
    private function scheduleConflicts(iterable $assignments, DispatchJob $job): array
    {
        $conflicts = [];

        foreach ($assignments as $assignment) {
            if ($assignment->active_until !== null) {
                continue;
            }

            $assignedJob = $assignment->relationLoaded('job') ? $assignment->getRelation('job') : $assignment->job;
            if (! $assignedJob instanceof DispatchJob || $assignedJob->status->isTerminal()) {
                continue;
            }
            if (! $assignedJob->is($job) && ! $this->schedulesOverlap($job, $assignedJob)) {
                continue;
            }

            $conflicts['dispatch:'.$assignedJob->id] = [
                'id' => (int) $assignedJob->getKey(),
                'source' => 'dispatch',
                'reference' => $assignedJob->reference,
                'scheduled_start' => $assignedJob->scheduled_start?->toIso8601String(),
                'scheduled_end' => $assignedJob->scheduled_end?->toIso8601String(),
            ];
        }

        return $conflicts;
    }

    private function rentalAssignmentOverlapsJob(RentalOperatorAssignment $rentalAssignment, DispatchJob $job): bool
    {
        if ($job->scheduled_start === null || $job->scheduled_end === null) {
            return $rentalAssignment->active_until->gt(now());
        }

        return $rentalAssignment->active_from->lt($job->scheduled_end)
            && $rentalAssignment->active_until->gt($job->scheduled_start);
    }

    private function schedulesOverlap(DispatchJob $left, DispatchJob $right): bool
    {
        if ($left->scheduled_start === null || $left->scheduled_end === null
            || $right->scheduled_start === null || $right->scheduled_end === null) {
            return true;
        }

        return $right->scheduled_start->lt($left->scheduled_end)
            && $right->scheduled_end->gt($left->scheduled_start);
    }

    private function availabilityLabel(string $status): string
    {
        return match ($status) {
            'available' => 'Available',
            'assigned' => 'Assigned',
            'unavailable' => 'Unavailable',
            'on_leave' => 'On leave',
            default => 'Not recorded',
        };
    }
}
