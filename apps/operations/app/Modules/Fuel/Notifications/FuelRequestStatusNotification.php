<?php

namespace App\Modules\Fuel\Notifications;

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Notifications\Data\PushPayload;
use Illuminate\Bus\Queueable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Notifications\Notification;

/**
 * Tells the requester their fuel request moved to a decision stage or had its PO updated.
 * Deliberately carries no dispatch_job_id so mobile taps open Fuel, not Dispatch.
 */
final class FuelRequestStatusNotification extends Notification
{
    use Queueable;

    public function __construct(
        public readonly FuelRequest $fuel,
        public readonly ?string $eventOverride = null,
    ) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['database'];
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return [
            'event' => $this->eventOverride ?? 'fuel.status_changed',
            'fuel_request_id' => $this->fuel->id,
            'reference' => $this->fuel->reference,
            'status' => $this->fuel->status->value,
            'job_reference' => $this->fuel->job?->reference,
            'asset_code' => $this->fuel->asset?->code,
            'fuel_source' => $this->fuel->fuel_source?->value,
            'authorized_station_name' => $this->fuel->authorized_station_name,
            'po_number' => $this->fuel->po_number,
            'external_po_number' => $this->fuel->external_po_number,
            'po_expires_at' => $this->fuel->po_expires_at?->toIso8601String(),
            'reason' => $this->fuel->status === FuelRequestStatus::Cancelled
                ? $this->fuel->cancellation_reason
                : $this->fuel->decision_reason,
            'message' => $this->message(),
        ];
    }

    public function toPush(object $notifiable): PushPayload
    {
        $isHighPriority = in_array($this->fuel->status, [FuelRequestStatus::Rejected, FuelRequestStatus::Cancelled], true);

        return new PushPayload(
            title: $this->title(),
            body: $this->message(),
            data: [
                'event' => $this->eventOverride ?? 'fuel.status_changed',
                'recipient_id' => $notifiable instanceof Model ? $notifiable->getKey() : null,
                'fuel_request_id' => $this->fuel->id,
                'reference' => $this->fuel->reference,
                'status' => $this->fuel->status->value,
                'po_number' => $this->fuel->po_number,
                'fuel_source' => $this->fuel->fuel_source?->value,
                'authorized_station_name' => $this->fuel->authorized_station_name,
                'po_expires_at' => $this->fuel->po_expires_at?->toIso8601String(),
            ],
            channelId: 'dispatch-updates',
            priority: $isHighPriority ? 'high' : 'default',
            ttl: 86400,
        );
    }

    private function title(): string
    {
        if ($this->eventOverride === 'fuel.po_extended') {
            return 'Fuel PO updated';
        }

        return match ($this->fuel->status) {
            FuelRequestStatus::Approved => 'Fuel request approved',
            FuelRequestStatus::Verified => $this->fuel->po_number !== null
                ? "Fuel PO released ({$this->fuel->po_number})"
                : 'Ready to refuel',
            FuelRequestStatus::Rejected => 'Fuel request declined',
            FuelRequestStatus::Cancelled => 'Fuel authorization cancelled',
            default => 'Fuel request updated',
        };
    }

    private function message(): string
    {
        $reference = $this->fuel->reference;
        $validUntil = $this->fuel->po_expires_at?->copy()->setTimezone('Asia/Manila')->format('M j, Y g:i A');

        if ($this->eventOverride === 'fuel.po_extended') {
            $po = $this->fuel->po_number ?? $reference;

            return $validUntil !== null
                ? "{$po} ({$reference}) was updated and is valid until {$validUntil}."
                : "{$po} ({$reference}) was updated.";
        }

        if ($this->fuel->status === FuelRequestStatus::Verified) {
            if ($this->fuel->fuel_source === FuelSource::PetronPartner && $this->fuel->po_number !== null) {
                $station = $this->fuel->authorized_station_name ?? 'Petron partner station';
                $expiryText = $validUntil !== null ? " Valid until {$validUntil}." : '';

                return "{$reference} is released with PO {$this->fuel->po_number} for {$station}.{$expiryText}";
            }

            if ($this->fuel->fuel_source === FuelSource::OnSiteBowser) {
                $station = $this->fuel->authorized_station_name ?? 'On-site bowser';

                return "{$reference} is released for {$station}. Refuel from the bowser and record the litres in Fuel.";
            }

            return "{$reference} is ready. Refuel, then capture the receipt in Fuel.";
        }

        return match ($this->fuel->status) {
            FuelRequestStatus::Approved => "{$reference} was approved. The office will confirm the allocation next.",
            FuelRequestStatus::Rejected => $this->fuel->decision_reason !== null && $this->fuel->decision_reason !== ''
                ? "{$reference} was declined: {$this->fuel->decision_reason}"
                : "{$reference} was declined.",
            FuelRequestStatus::Cancelled => $this->fuel->cancellation_reason !== null && $this->fuel->cancellation_reason !== ''
                ? "{$reference} was cancelled: {$this->fuel->cancellation_reason}"
                : "{$reference} was cancelled.",
            default => "{$reference} is now {$this->fuel->status->label()}.",
        };
    }
}
