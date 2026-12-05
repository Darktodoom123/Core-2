<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Exceptions;

use App\Platform\Integrations\Enums\IntegrationPeer;
use RuntimeException;
use Throwable;

final class IntegrationTransportException extends RuntimeException
{
    public function __construct(
        public readonly IntegrationPeer $peer,
        public readonly string $failureCode,
        public readonly string $correlationId,
        string $message,
        ?Throwable $previous = null,
    ) {
        parent::__construct($message, 0, $previous);
    }
}
