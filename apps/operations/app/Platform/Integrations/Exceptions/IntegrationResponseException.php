<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Exceptions;

use App\Platform\Integrations\Enums\IntegrationPeer;
use RuntimeException;

final class IntegrationResponseException extends RuntimeException
{
    public function __construct(
        public readonly IntegrationPeer $peer,
        public readonly int $statusCode,
        public readonly string $correlationId,
        string $message,
    ) {
        parent::__construct($message, $statusCode);
    }
}
