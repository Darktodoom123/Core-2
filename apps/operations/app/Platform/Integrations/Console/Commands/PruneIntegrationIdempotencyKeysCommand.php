<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Console\Commands;

use App\Platform\Integrations\Models\IntegrationIdempotencyKeyRecord;
use Illuminate\Console\Command;

final class PruneIntegrationIdempotencyKeysCommand extends Command
{
    protected $signature = 'integrations:prune-idempotency-keys';

    protected $description = 'Prune expired external integration idempotency key receipts.';

    public function handle(): int
    {
        $deleted = IntegrationIdempotencyKeyRecord::query()
            ->where('expires_at', '<', now())
            ->delete();

        $this->info("Pruned {$deleted} expired integration idempotency key record(s).");

        return self::SUCCESS;
    }
}
