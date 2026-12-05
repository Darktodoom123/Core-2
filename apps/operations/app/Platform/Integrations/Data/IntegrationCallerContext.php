<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Data;

use App\Platform\Integrations\Enums\IntegrationPeer;

final readonly class IntegrationCallerContext
{
    public const string REQUEST_ATTRIBUTE = 'integration.caller';

    public const string KEY_SLOT_PRIMARY = 'primary';

    public const string KEY_SLOT_PREVIOUS = 'previous';

    public function __construct(
        public IntegrationPeer $peer,
        public string $scope,
        public string $keySlot,
        public string $requestId,
        public ?string $idempotencyKey = null,
    ) {}

    public function usedPreviousSecret(): bool
    {
        return $this->keySlot === self::KEY_SLOT_PREVIOUS;
    }
}
