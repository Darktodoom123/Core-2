<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Exceptions;

use App\Platform\Integrations\Enums\IntegrationPeer;
use RuntimeException;

final class IntegrationDisabledException extends RuntimeException
{
    public function __construct(
        public readonly IntegrationPeer $peer,
        string $message = '',
    ) {
        parent::__construct($message !== '' ? $message : "Outbound integration for peer [{$peer->value}] is disabled.");
    }
}
