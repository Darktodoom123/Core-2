<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelAuthorizationResolver;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Extends the validity window and/or updates the accounting external PO number
 * on an active Verified Petron PO while preserving the same internal PO number.
 */
final class ExtendFuelPo
{
    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly FuelNotifier $notifier,
        private readonly FuelAuthorizationResolver $authResolver,
    ) {}

    /**
     * @param  array<string, mixed>  $payload
     */
    public function handle(User $actor, FuelRequest $fuel, array $payload): FuelRequest
    {
        if (! $actor->can(PermissionName::FuelVerify->value)) {
            throw new AuthorizationException;
        }

        // BR-FUL-014: requesters and submitters cannot extend or alter their own fuel PO.
        if ($fuel->isSelfActor($actor)) {
            throw new AuthorizationException;
        }

        $reason = isset($payload['reason']) && is_string($payload['reason']) ? trim($payload['reason']) : '';
        if ($reason === '') {
            throw ValidationException::withMessages([
                'reason' => 'Give a reason for updating this PO.',
            ]);
        }

        $hasValidity = array_key_exists('po_validity_hours', $payload)
            && $payload['po_validity_hours'] !== null
            && $payload['po_validity_hours'] !== '';
        $hasExternalPo = array_key_exists('external_po_number', $payload);

        if (! $hasValidity && ! $hasExternalPo) {
            throw ValidationException::withMessages([
                'po_validity_hours' => 'Provide a new PO validity window or an external PO number.',
            ]);
        }

        $validityHours = $hasValidity
            ? $this->authResolver->resolveValidityHours($payload['po_validity_hours'])
            : null;

        return $this->authResolver->runWithExternalPoConflictGuard(fn (): FuelRequest => DB::transaction(function () use ($actor, $fuel, $payload, $reason, $validityHours, $hasExternalPo): FuelRequest {
            /** @var FuelRequest $locked */
            $locked = FuelRequest::query()->lockForUpdate()->findOrFail($fuel->id);

            if (
                $locked->status !== FuelRequestStatus::Verified
                || $locked->fuel_source !== FuelSource::PetronPartner
                || $locked->po_number === null
            ) {
                throw ValidationException::withMessages([
                    'status' => 'Only verified Petron PO requests can have their PO extended or updated.',
                ]);
            }

            if ($locked->logs()->exists()) {
                throw ValidationException::withMessages([
                    'status' => 'This fuel request has already been logged.',
                ]);
            }

            $before = [
                'po_number' => $locked->po_number,
                'po_expires_at' => $locked->po_expires_at?->toIso8601String(),
                'external_po_number' => $locked->external_po_number,
            ];

            $update = [];
            if ($validityHours !== null) {
                $newExpiry = now()->addHours($validityHours);
                if ($locked->po_expires_at !== null && $newExpiry->lte($locked->po_expires_at)) {
                    throw ValidationException::withMessages([
                        'po_validity_hours' => 'The new validity window must extend past the current PO expiry.',
                    ]);
                }
                $update['po_expires_at'] = $newExpiry;
                $update['po_validity_hours'] = $validityHours;
            }

            if ($hasExternalPo) {
                $update['external_po_number'] = $this->authResolver->normalizeAndAssertExternalPo(
                    $payload['external_po_number'],
                    $locked->id,
                );
            }

            $locked->update($update);

            $this->audit->handle(
                $actor,
                $locked,
                'fuel.po_extended',
                $before,
                [
                    'po_number' => $locked->po_number,
                    'po_expires_at' => $locked->po_expires_at?->toIso8601String(),
                    'external_po_number' => $locked->external_po_number,
                ],
                $reason,
            );

            $this->notifier->poExtended($locked);

            return $locked->refresh();
        }));
    }
}
