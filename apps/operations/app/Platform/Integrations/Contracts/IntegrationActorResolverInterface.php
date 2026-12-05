<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Contracts;

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Integrations\Data\IntegrationCallerContext;
use Illuminate\Database\Eloquent\Model;

interface IntegrationActorResolverInterface
{
    /**
     * Record an immutable audit event attributed to an authenticated external peer
     * without creating or impersonating a human User account.
     *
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
    ): AuditEvent;
}
