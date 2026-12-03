<?php

namespace App\Platform\Safety\Http\Resources;

use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosIncident;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin SosIncident */
final class SosIncidentResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'status' => $this->status->value,
            'category' => $this->category->value,
            'category_label' => $this->category->label(),
            'worker_note' => $this->worker_note,
            'note' => $this->worker_note,
            'delivery_state' => match ($this->status->value) {
                'acknowledged' => 'acknowledged',
                'escalated' => 'escalated',
                'resolved' => 'resolved',
                'cancelled' => 'cancelled',
                default => 'delivered',
            },
            'device_activated_at' => $this->device_activated_at->toIso8601String(),
            'received_at' => $this->received_at->toIso8601String(),
            'escalation_due_at' => $this->escalation_due_at->toIso8601String(),
            'acknowledged_at' => $this->acknowledged_at?->toIso8601String(),
            'acknowledged_by' => $this->when($this->relationLoaded('acknowledgedBy') && $this->acknowledgedBy !== null, fn (): array => [
                'id' => $this->acknowledgedBy->id,
                'name' => $this->acknowledgedBy->name,
            ]),
            'reporter' => $this->when($this->relationLoaded('reporter') && $this->reporter !== null, fn (): array => [
                'id' => $this->reporter->id,
                'name' => $this->reporter->name,
            ]),
            'responder' => $this->when($this->relationLoaded('acknowledgedBy') && $this->acknowledgedBy !== null, fn (): array => [
                'name' => $this->acknowledgedBy->name,
                'acknowledged_at' => $this->acknowledged_at?->toIso8601String(),
            ]),
            'escalated_at' => $this->escalated_at?->toIso8601String(),
            'resolved_at' => $this->resolved_at?->toIso8601String(),
            'resolved_by' => $this->when($this->relationLoaded('resolvedBy') && $this->resolvedBy !== null, fn (): array => [
                'id' => $this->resolvedBy->id,
                'name' => $this->resolvedBy->name,
            ]),
            'resolution_code' => $this->resolution_code,
            'resolution_code_label' => is_string($this->resolution_code) && $this->resolution_code !== ''
                ? (SosResolutionCode::tryFrom($this->resolution_code)?->label() ?? $this->resolution_code)
                : null,
            'resolution_notes' => $this->resolution_notes,
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'cancelled_by' => $this->when($this->relationLoaded('cancelledBy') && $this->cancelledBy !== null, fn (): array => [
                'id' => $this->cancelledBy->id,
                'name' => $this->cancelledBy->name,
            ]),
            'cancellation_reason' => $this->cancellation_reason,
            'dispatch' => $this->when($this->relationLoaded('dispatchJob') && $this->dispatchJob !== null, fn (): array => [
                'id' => $this->dispatchJob->id,
                'reference' => $this->dispatchJob->reference,
                'title' => $this->dispatchJob->title,
                'label' => $this->dispatchJob->title,
            ]),
            'asset' => $this->when($this->relationLoaded('operationalAsset') && $this->operationalAsset !== null, fn (): array => [
                'id' => $this->operationalAsset->id,
                'code' => $this->operationalAsset->code,
                'name' => $this->operationalAsset->name,
                'label' => $this->operationalAsset->name,
            ]),
            'location' => $this->when($this->location_pruned_at === null && $this->location_captured_at !== null, [
                'latitude' => $this->latitude,
                'longitude' => $this->longitude,
                'accuracy_metres' => $this->accuracy_metres,
                'captured_at' => $this->location_captured_at?->toIso8601String(),
                'place' => app(PlaceNameResolver::class)->describe($this->latitude, $this->longitude),
            ]),
            'location_pruned_at' => $this->location_pruned_at?->toIso8601String(),
            'version' => $this->version,
        ];
    }
}
