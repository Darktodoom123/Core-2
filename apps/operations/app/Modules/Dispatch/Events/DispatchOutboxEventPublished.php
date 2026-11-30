<?php

namespace App\Modules\Dispatch\Events;

use App\Modules\Dispatch\Models\DispatchOutboxMessage;

final class DispatchOutboxEventPublished
{
    public const SCHEMA_VERSION = '1.0';

    public function __construct(public readonly DispatchOutboxMessage $message) {}

    /**
     * Build the canonical versioned envelope for downstream outbox consumers.
     *
     * @return array{
     *     schema_version: string,
     *     message_id: int,
     *     dedupe_key: string,
     *     workspace_key: string,
     *     topic: string,
     *     aggregate_type: string,
     *     aggregate_id: int,
     *     attempt_id: int|null,
     *     audit_event_id: int|null,
     *     payload: array<string, mixed>,
     *     occurred_at: string
     * }
     */
    public function toEnvelope(): array
    {
        $attemptId = $this->message->getAttribute('attempt_id');
        $auditEventId = $this->message->getAttribute('audit_event_id');

        return [
            'schema_version' => self::SCHEMA_VERSION,
            'message_id' => (int) $this->message->id,
            'dedupe_key' => (string) $this->message->dedupe_key,
            'workspace_key' => (string) ($this->message->getAttribute('workspace_key') ?? 'operations'),
            'topic' => (string) $this->message->getAttribute('topic'),
            'aggregate_type' => (string) $this->message->getAttribute('aggregate_type'),
            'aggregate_id' => (int) $this->message->getAttribute('aggregate_id'),
            'attempt_id' => $attemptId !== null ? (int) $attemptId : null,
            'audit_event_id' => $auditEventId !== null ? (int) $auditEventId : null,
            'payload' => $this->message->payload,
            'occurred_at' => ($this->message->created_at ?? now())->toIso8601String(),
        ];
    }
}
