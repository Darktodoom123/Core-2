<?php

namespace App\Platform\Safety\Services;

use App\Platform\Safety\Contracts\SosEscalationDelivery;
use App\Platform\Safety\Enums\SosDeliveryAttemptStatus;
use App\Platform\Safety\Models\SosDeliveryAttempt;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\Models\SosIncident;
use Illuminate\Support\Facades\Log;

final class LogSosEscalationDelivery implements SosEscalationDelivery
{
    private const CHANNEL = 'log';

    private const TARGET_TYPE = 'company_contact';

    public function deliver(SosIncident $incident): void
    {
        $hasCoordinates = $incident->latitude !== null
            && $incident->longitude !== null
            && $incident->location_pruned_at === null;

        $contacts = SosEmergencyContact::query()
            ->active()
            ->reorder()
            ->orderBy('escalation_order')
            ->orderBy('id')
            ->get();

        foreach ($contacts as $contact) {
            $attemptedAt = now();

            $attempt = SosDeliveryAttempt::query()->firstOrCreate(
                [
                    'sos_incident_id' => $incident->id,
                    'channel' => self::CHANNEL,
                    'target_type' => self::TARGET_TYPE,
                    'target_id' => (string) $contact->id,
                ],
                [
                    'attempt_status' => SosDeliveryAttemptStatus::Delivered,
                    'attempted_at' => $attemptedAt,
                    'delivered_at' => $attemptedAt,
                    'retry_count' => 0,
                ],
            );

            if (! $attempt->wasRecentlyCreated) {
                if ($this->isDelivered($attempt)) {
                    continue;
                }

                $attempt->forceFill([
                    'attempt_status' => SosDeliveryAttemptStatus::Delivered,
                    'failure_code' => null,
                    'attempted_at' => $attemptedAt,
                    'delivered_at' => $attemptedAt,
                    'retry_count' => min(65535, $attempt->retry_count + 1),
                ])->save();
            }

            Log::critical('SOS escalation recorded via log driver.', [
                'incident_id' => $incident->id,
                'contact_id' => $contact->id,
                'role_label' => $contact->role_label,
                'escalation_order' => $contact->escalation_order,
                'status' => $incident->status->value,
                'category' => $incident->category->value,
                'received_at' => $incident->received_at->toIso8601String(),
                'escalated_at' => $incident->escalated_at?->toIso8601String(),
                'has_coordinates' => $hasCoordinates,
            ]);
        }
    }

    private function isDelivered(SosDeliveryAttempt $attempt): bool
    {
        $status = $attempt->getAttribute('attempt_status');

        return $status === SosDeliveryAttemptStatus::Delivered
            || $status === SosDeliveryAttemptStatus::Delivered->value;
    }
}
