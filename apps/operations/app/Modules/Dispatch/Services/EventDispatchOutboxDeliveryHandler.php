<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Contracts\DispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Events\DispatchOutboxEventPublished;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use Illuminate\Support\Facades\Log;

final class EventDispatchOutboxDeliveryHandler implements DispatchOutboxDeliveryHandler
{
    public function handle(DispatchOutboxMessage $message): void
    {
        $event = new DispatchOutboxEventPublished($message);
        $envelope = $event->toEnvelope();

        event($event);

        Log::info('dispatch.outbox.published', [
            'driver' => 'event',
            'schema_version' => $envelope['schema_version'],
            'message_id' => $envelope['message_id'],
            'dedupe_key' => $envelope['dedupe_key'],
            'workspace_key' => $envelope['workspace_key'],
            'topic' => $envelope['topic'],
            'aggregate_type' => $envelope['aggregate_type'],
            'aggregate_id' => $envelope['aggregate_id'],
            'attempt_id' => $envelope['attempt_id'],
            'audit_event_id' => $envelope['audit_event_id'],
            'attempts' => (int) $message->attempts,
        ]);
    }
}
