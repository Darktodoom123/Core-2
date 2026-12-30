<?php

namespace App\Platform\Safety\Services;

use App\Platform\Notifications\Data\PushPayload;
use App\Platform\Notifications\Jobs\SendPushNotificationJob;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Safety\Contracts\SosResponderDelivery;
use App\Platform\Safety\Data\SosNewestDetails;
use App\Platform\Safety\Enums\SosDeliveryAttemptStatus;
use App\Platform\Safety\Models\SosDeliveryAttempt;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRecipient;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Platform\Workspace\Events\WorkspaceUpdated;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

final class DatabaseSosResponderDelivery implements SosResponderDelivery
{
    public function deliver(SosIncidentRecipient $recipient): void
    {
        $incident = $recipient->incident()->with(['reporter', 'dispatchJob', 'operationalAsset'])->firstOrFail();
        $recipient->loadMissing('user');
        $newest = SosNewestDetails::of($incident);
        $this->notification($incident, $recipient, $newest);

        if ($this->recordFirstAlert($incident, $recipient)) {
            $this->push($incident, $recipient, $newest, 'Emergency SOS alert received for active operations.', 'sos_push:'.$incident->id.':'.$recipient->user_id);
            $this->refreshWorkspace($incident, $recipient);
        }
    }

    /** The same notification comes back unread on top of the list; the push has a key of its own for each repeat (BR-SOS-009). */
    public function deliverRepeat(SosIncidentRecipient $recipient, SosIncidentRepeat $repeat): void
    {
        $incident = $recipient->incident()->with(['reporter', 'dispatchJob', 'operationalAsset'])->firstOrFail();
        $recipient->loadMissing('user');
        $newest = SosNewestDetails::of($incident, $repeat);
        $notification = $this->notification($incident, $recipient, $newest);
        $notification->forceFill([
            'dispatch_job_id' => $newest->job?->id,
            'status' => 'unread',
            'read_at' => null,
            'created_at' => now(),
            'data' => [...$notification->data, ...$this->details($incident, $newest)],
        ])->save();

        $this->recordFirstAlert($incident, $recipient);
        $this->push($incident, $recipient, $newest, 'The operator pressed SOS again. Open the incident now.', 'sos_push:'.$incident->id.':'.$recipient->user_id.':'.$repeat->command_id);
        $this->refreshWorkspace($incident, $recipient);
    }

    private function notification(SosIncident $incident, SosIncidentRecipient $recipient, SosNewestDetails $newest): Notification
    {
        return Notification::query()->firstOrCreate(
            [
                'notifiable_type' => $recipient->user->getMorphClass(),
                'notifiable_id' => $recipient->user_id,
                'type' => 'sos.incident',
                'sos_incident_id' => $incident->id,
            ],
            [
                'id' => (string) Str::uuid(),
                'dispatch_job_id' => $newest->job?->id,
                'status' => 'unread',
                'data' => [
                    'event' => 'safety.sos_received',
                    'incident_id' => $incident->id,
                    ...$this->details($incident, $newest),
                    'reporter_name' => $incident->reporter->name,
                ],
            ],
        );
    }

    /** @return array{status: string, category: string, received_at: string, dispatch_reference: string|null} */
    private function details(SosIncident $incident, SosNewestDetails $newest): array
    {
        return [
            'status' => $incident->status->value,
            'category' => $newest->category->value,
            'received_at' => $newest->receivedAt->toIso8601String(),
            'dispatch_reference' => $newest->job?->reference,
        ];
    }

    /** True when this responder is told about the incident for the first time. */
    private function recordFirstAlert(SosIncident $incident, SosIncidentRecipient $recipient): bool
    {
        $attempt = SosDeliveryAttempt::query()->firstOrCreate(
            [
                'sos_incident_id' => $incident->id,
                'channel' => 'database',
                'target_type' => 'user',
                'target_id' => (string) $recipient->user_id,
            ],
            [
                'attempt_status' => SosDeliveryAttemptStatus::Delivered,
                'attempted_at' => now(),
                'delivered_at' => now(),
                'retry_count' => 0,
            ],
        );

        if ($attempt->wasRecentlyCreated) {
            $recipient->forceFill(['notified_at' => now()])->save();
        }

        return $attempt->wasRecentlyCreated;
    }

    private function push(SosIncident $incident, SosIncidentRecipient $recipient, SosNewestDetails $newest, string $body, string $deduplicationKey): void
    {
        $pushPayload = new PushPayload(
            title: 'EMERGENCY SOS ALERT',
            body: $body,
            data: [
                'event' => 'safety.sos_received',
                'incident_id' => $incident->id,
                'recipient_id' => $recipient->user_id,
                'dispatch_job_id' => $newest->job?->id,
                'status' => $incident->status->value,
            ],
            channelId: 'sos-emergency',
            priority: 'high',
            sound: 'emergency',
            ttl: 1800,
        );

        $sosQueue = trim((string) config('sos.queue', 'emergency'));

        SendPushNotificationJob::dispatch(
            recipient: $recipient->user,
            payload: $pushPayload,
            deduplicationKey: $deduplicationKey,
            relevanceType: 'sos_incident',
            relevanceId: $incident->id,
        )->onQueue($sosQueue !== '' ? $sosQueue : 'emergency');
    }

    private function refreshWorkspace(SosIncident $incident, SosIncidentRecipient $recipient): void
    {
        try {
            WorkspaceUpdated::dispatch('sos', 'received');
        } catch (Throwable $exception) {
            Log::warning('SOS workspace realtime broadcast failed after responder notification was queued.', [
                'incident_id' => $incident->id,
                'recipient_id' => $recipient->user_id,
                'exception' => $exception::class,
            ]);
        }
    }
}
