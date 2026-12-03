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
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Atomically voids a Verified fuel authorization (preserving its old PO number)
 * and releases a linked replacement request with updated source/station/PO.
 */
final class ReissueFuelPo
{
    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly FuelNotifier $notifier,
        private readonly FuelAuthorizationResolver $authResolver,
        private readonly FuelPoNumberGenerator $poNumberGenerator,
    ) {}

    /**
     * @param  array<string, mixed>  $payload
     */
    public function handle(User $actor, FuelRequest $fuel, array $payload): FuelRequest
    {
        if (! $actor->can(PermissionName::FuelApprove->value) || ! $actor->can(PermissionName::FuelVerify->value)) {
            throw new AuthorizationException;
        }

        // BR-FUL-014: requesters and submitters cannot reissue their own fuel authorization.
        if ($fuel->isSelfActor($actor)) {
            throw new AuthorizationException;
        }

        $reason = isset($payload['reason']) && is_string($payload['reason']) ? trim($payload['reason']) : '';
        if ($reason === '') {
            throw ValidationException::withMessages([
                'reason' => 'Give a reason for reissuing this fuel authorization.',
            ]);
        }

        $decisionReason = isset($payload['decision_reason']) && is_string($payload['decision_reason']) && trim($payload['decision_reason']) !== ''
            ? trim($payload['decision_reason'])
            : $reason;

        return $this->authResolver->runWithExternalPoConflictGuard(fn (): FuelRequest => DB::transaction(function () use ($actor, $fuel, $payload, $reason, $decisionReason): FuelRequest {
            // Strict lock order: lock the original fuel_requests row FIRST, before fuel_po_sequences.
            /** @var FuelRequest $original */
            $original = FuelRequest::query()->with('asset')->lockForUpdate()->findOrFail($fuel->id);

            if ($original->status !== FuelRequestStatus::Verified) {
                throw ValidationException::withMessages([
                    'status' => 'Only verified fuel requests can be reissued.',
                ]);
            }

            if ($original->logs()->exists()) {
                throw ValidationException::withMessages([
                    'status' => 'This fuel request has already been logged and cannot be reissued.',
                ]);
            }

            $resolved = $this->authResolver->resolve(
                payload: $payload,
                asset: $original->asset,
                reason: $decisionReason,
                ignoreRequestId: $original->id,
                requireExplicitSource: true,
            );

            $now = now();

            // Cancel original first so any reused external_po_number clears PostgreSQL's partial unique index.
            $originalBefore = [
                'status' => $original->status->value,
                'po_number' => $original->po_number,
            ];
            $original->update([
                'status' => FuelRequestStatus::Cancelled,
                'cancelled_by' => $actor->id,
                'cancelled_at' => $now,
                'cancellation_reason' => $reason,
            ]);

            $poNumber = null;
            $poIssuedAt = null;
            $poIssuedBy = null;
            $poExpiresAt = null;
            if ($resolved['fuel_source'] === FuelSource::PetronPartner) {
                $poNumber = $this->poNumberGenerator->generate();
                $poIssuedAt = $now;
                $poIssuedBy = $actor->id;
                $poExpiresAt = $now->copy()->addHours($resolved['po_validity_hours']);
            }

            $replacement = FuelRequest::query()->create([
                'reference' => 'FUEL-'.$now->format('YmdHis').'-'.Str::lower(Str::random(8)),
                'requester_id' => $original->requester_id,
                'submitted_by' => $original->submitted_by,
                'dispatch_job_id' => $original->dispatch_job_id,
                'operational_asset_id' => $original->operational_asset_id,
                'operator_shift_id' => $original->operator_shift_id,
                'quantity_litres' => $original->quantity_litres,
                'fuel_type' => $original->fuel_type,
                'purpose' => $original->purpose,
                'urgency' => $original->urgency,
                'needed_by' => $original->needed_by,
                'current_fuel_level_percent' => $original->current_fuel_level_percent,
                'status' => FuelRequestStatus::Verified,
                'reviewed_by' => $actor->id,
                'reviewed_at' => $now,
                'approved_by' => $actor->id,
                'approved_at' => $now,
                'verified_by' => $actor->id,
                'verified_at' => $now,
                'decision_reason' => $decisionReason,
                'fuel_source' => $resolved['fuel_source'],
                'authorized_station_code' => $resolved['authorized_station_code'],
                'authorized_station_name' => $resolved['authorized_station_name'],
                'po_number' => $poNumber,
                'external_po_number' => $resolved['external_po_number'],
                'po_issued_at' => $poIssuedAt,
                'po_issued_by' => $poIssuedBy,
                'po_expires_at' => $poExpiresAt,
                'po_validity_hours' => $resolved['fuel_source'] === FuelSource::PetronPartner
                    ? $resolved['po_validity_hours']
                    : null,
                'superseded_from_request_id' => $original->id,
            ]);

            $this->audit->handle(
                $actor,
                $original,
                'fuel.cancelled',
                $originalBefore,
                [
                    'status' => FuelRequestStatus::Cancelled->value,
                    'po_number' => $original->po_number,
                    'superseded_by_request_id' => $replacement->id,
                ],
                $reason,
            );

            $this->audit->handle(
                $actor,
                $replacement,
                'fuel.reissued',
                [
                    'superseded_from_request_id' => $original->id,
                    'superseded_from_po_number' => $original->po_number,
                ],
                [
                    'status' => FuelRequestStatus::Verified->value,
                    'fuel_source' => $replacement->fuel_source?->value,
                    'po_number' => $replacement->po_number,
                    'external_po_number' => $replacement->external_po_number,
                    'authorized_station_name' => $replacement->authorized_station_name,
                    'po_expires_at' => $replacement->po_expires_at?->toIso8601String(),
                ],
                $reason,
            );

            // Send ONE clear requester notification for the new replacement authorization.
            $this->notifier->statusChanged($replacement);

            return $replacement->refresh();
        }));
    }
}
