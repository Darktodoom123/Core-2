<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Cancels an Approved or Verified fuel authorization without destroying its
 * issued PO number so financial reconciliation retains a permanent audit record.
 */
final class CancelFuelRequest
{
    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly FuelNotifier $notifier,
    ) {}

    public function handle(User $actor, FuelRequest $fuel, ?string $reason): FuelRequest
    {
        if (! $actor->can(PermissionName::FuelApprove->value) && ! $actor->can(PermissionName::FuelVerify->value)) {
            throw new AuthorizationException;
        }

        // BR-FUL-014: requesters and submitters cannot cancel their own fuel requests.
        if ($fuel->isSelfActor($actor)) {
            throw new AuthorizationException;
        }

        $trimmedReason = $reason !== null ? trim($reason) : '';
        if ($trimmedReason === '') {
            throw ValidationException::withMessages([
                'reason' => 'Give a reason for cancelling this fuel authorization.',
            ]);
        }

        return DB::transaction(function () use ($actor, $fuel, $trimmedReason): FuelRequest {
            /** @var FuelRequest $locked */
            $locked = FuelRequest::query()->lockForUpdate()->findOrFail($fuel->id);

            if (! $locked->status->canTransitionTo(FuelRequestStatus::Cancelled)) {
                throw ValidationException::withMessages([
                    'status' => "This fuel request is {$locked->status->label()} and cannot be cancelled.",
                ]);
            }

            if ($locked->logs()->exists()) {
                throw ValidationException::withMessages([
                    'status' => 'This fuel request has already been logged and cannot be cancelled.',
                ]);
            }

            $before = [
                'status' => $locked->status->value,
                'po_number' => $locked->po_number,
            ];

            $locked->update([
                'status' => FuelRequestStatus::Cancelled,
                'cancelled_by' => $actor->id,
                'cancelled_at' => now(),
                'cancellation_reason' => $trimmedReason,
            ]);

            $this->audit->handle(
                $actor,
                $locked,
                'fuel.cancelled',
                $before,
                [
                    'status' => FuelRequestStatus::Cancelled->value,
                    'po_number' => $locked->po_number,
                ],
                $trimmedReason,
            );

            $this->notifier->statusChanged($locked);

            return $locked->refresh();
        });
    }
}
