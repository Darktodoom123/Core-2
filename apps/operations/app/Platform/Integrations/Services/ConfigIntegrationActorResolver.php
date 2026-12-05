<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Services;

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Integrations\Contracts\IntegrationActorResolverInterface;
use App\Platform\Integrations\Data\IntegrationCallerContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

final class ConfigIntegrationActorResolver implements IntegrationActorResolverInterface
{
    /**
     * @param  array<string, mixed>|null  $before
     * @param  array<string, mixed>|null  $after
     */
    public function recordAudit(
        IntegrationCallerContext $caller,
        Model $subject,
        string $action,
        ?array $before = null,
        ?array $after = null,
        ?string $reason = null,
    ): AuditEvent {
        $request = app()->bound('request') ? request() : null;
        $requestId = Str::isUuid($caller->requestId)
            ? $caller->requestId
            : (string) Str::uuid();

        $afterWithProvenance = $after ?? [];
        $afterWithProvenance['_integration'] = array_filter([
            'peer' => $caller->peer->value,
            'scope' => $caller->scope,
            'key_slot' => $caller->keySlot,
            'request_id' => $caller->requestId,
            'idempotency_key' => $caller->idempotencyKey,
        ], static fn (mixed $value): bool => $value !== null && $value !== '');

        return AuditEvent::query()->create([
            'actor_id' => null,
            'subject_type' => $subject->getMorphClass(),
            'subject_id' => (string) $subject->getKey(),
            'action' => $action,
            'before' => $before,
            'after' => $afterWithProvenance,
            'reason' => $reason,
            'request_id' => $requestId,
            'ip_address' => $request?->ip(),
            'occurred_at' => now(),
        ]);
    }
}
