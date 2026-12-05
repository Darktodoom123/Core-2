<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Exceptions;

use App\Platform\Integrations\Enums\IntegrationPeer;
use RuntimeException;

final class IntegrationMisconfiguredException extends RuntimeException
{
    public function __construct(
        public readonly ?IntegrationPeer $peer,
        public readonly string $reasonCode,
        string $message,
    ) {
        parent::__construct($message);
    }
}
