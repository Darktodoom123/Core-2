<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelAuthorizationResolver;
use App\Modules\Fuel\Services\FuelPoNumberGenerator;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Single reviewer decision (1-step Approve & Release when the actor also holds
 * fuel.verify; split-role fallback stopping at Approved otherwise).
 */
final class ReviewFuelRequest
{
    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly FuelNotifier $notifier,
        private readonly FuelAuthorizationResolver $authResolver,
        private readonly FuelPoNumberGenerator $poNumberGenerator,
    ) {}

    /**
     * @param  array<string, mixed>  $authorization
     */
    public function handle(
        User $actor,
        FuelRequest $fuel,
        FuelRequestStatus $decision,
        ?string $reason = null,
        array $authorization = [],
    ): FuelRequest {
        if ($decision !== FuelRequestStatus::Approved && $decision !== FuelRequestStatus::Rejected) {
            throw ValidationException::withMessages(['decision' => 'Choose approve or reject.']);
        }

        if (! $actor->can(PermissionName::FuelApprove->value)) {
            throw new AuthorizationException;
        }

        // BR-FUL-014: requesters and submitters cannot approve, reject, or verify their own fuel requests.
        if ($fuel->isSelfActor($actor)) {
            throw new AuthorizationException;
        }

        $reason = $reason !== null && trim($reason) !== '' ? trim($reason) : null;

        if ($decision === FuelRequestStatus::Rejected && $reason === null) {
            throw ValidationException::withMessages(['reason' => 'Give the requester a reason for declining.']);
        }

        return $this->authResolver->runWithExternalPoConflictGuard(fn (): FuelRequest => DB::transaction(function () use ($actor, $fuel, $decision, $reason, $authorization): FuelRequest {
            /** @var FuelRequest $locked */
            $locked = FuelRequest::query()->with('asset')->lockForUpdate()->findOrFail($fuel->id);

            if (! $locked->status->isAwaitingDecision()) {
                throw ValidationException::withMessages(['status' => "This request is already {$locked->status->label()}."]);
            }

            if ($locked->status === FuelRequestStatus::Submitted && ! $actor->can(PermissionName::FuelForward->value)) {
                throw new AuthorizationException;
            }

            $resolved = null;
            if ($decision === FuelRequestStatus::Approved) {
                $resolved = $this->authResolver->resolve(
                    payload: $authorization,
                    asset: $locked->asset,
                    reason: $reason,
                    ignoreRequestId: $locked->id,
                );
            }

            $now = now();

            if ($locked->status === FuelRequestStatus::Submitted) {
                $before = ['status' => $locked->status->value];
                $locked->update([
                    'status' => FuelRequestStatus::Forwarded,
                    'reviewed_by' => $actor->id,
                    'reviewed_at' => $now,
                ]);
                $this->audit->handle($actor, $locked, 'fuel.status_updated', $before, ['status' => FuelRequestStatus::Forwarded->value], null);
            }

            if ($decision === FuelRequestStatus::Rejected) {
                $before = ['status' => $locked->status->value];
                $locked->update([
                    'status' => FuelRequestStatus::Rejected,
                    'approved_by' => $actor->id,
                    'approved_at' => $now,
                    'decision_reason' => $reason,
                ]);
                $this->audit->handle($actor, $locked, 'fuel.status_updated', $before, ['status' => FuelRequestStatus::Rejected->value], $reason);
                $this->notifier->statusChanged($locked);

                return $locked->refresh();
            }

            /** @var array{fuel_source: FuelSource, authorized_station_code: string|null, authorized_station_name: string|null, external_po_number: string|null, po_validity_hours: int} $resolved */
            $approveBefore = ['status' => $locked->status->value];
            $approveUpdate = [
                'status' => FuelRequestStatus::Approved,
                'approved_by' => $actor->id,
                'approved_at' => $now,
                'fuel_source' => $resolved['fuel_source'],
                'authorized_station_code' => $resolved['authorized_station_code'],
                'authorized_station_name' => $resolved['authorized_station_name'],
                'external_po_number' => $resolved['external_po_number'],
                'po_validity_hours' => $resolved['fuel_source'] === FuelSource::PetronPartner
                    ? $resolved['po_validity_hours']
                    : null,
            ];
            if ($reason !== null) {
                $approveUpdate['decision_reason'] = $reason;
            }
            $locked->update($approveUpdate);
            $this->audit->handle($actor, $locked, 'fuel.status_updated', $approveBefore, [
                'status' => FuelRequestStatus::Approved->value,
                'fuel_source' => $resolved['fuel_source']->value,
                'authorized_station_code' => $resolved['authorized_station_code'],
                'authorized_station_name' => $resolved['authorized_station_name'],
                'external_po_number' => $resolved['external_po_number'],
            ], $reason);

            if (! $actor->can(PermissionName::FuelVerify->value)) {
                $this->notifier->statusChanged($locked);

                return $locked->refresh();
            }

            $verifyBefore = ['status' => $locked->status->value];
            $verifyUpdate = [
                'status' => FuelRequestStatus::Verified,
                'verified_by' => $actor->id,
                'verified_at' => $now,
            ];

            if ($resolved['fuel_source'] === FuelSource::PetronPartner) {
                $poNumber = $this->poNumberGenerator->generate();
                $verifyUpdate['po_number'] = $poNumber;
                $verifyUpdate['po_issued_at'] = $now;
                $verifyUpdate['po_issued_by'] = $actor->id;
                $verifyUpdate['po_expires_at'] = $now->copy()->addHours($resolved['po_validity_hours']);
            }

            $locked->update($verifyUpdate);
            $this->audit->handle($actor, $locked, 'fuel.status_updated', $verifyBefore, [
                'status' => FuelRequestStatus::Verified->value,
                'fuel_source' => $resolved['fuel_source']->value,
                'po_number' => $locked->po_number,
                'external_po_number' => $locked->external_po_number,
                'authorized_station_name' => $locked->authorized_station_name,
                'po_expires_at' => $locked->po_expires_at?->toIso8601String(),
            ], $reason);

            // Suppress the intermediate Approved notification; send ONE released Verified notification.
            $this->notifier->statusChanged($locked);

            return $locked->refresh();
        }));
    }
}
