<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Data;

final readonly class SignatureVerificationResult
{
    public function __construct(
        public bool $valid,
        public ?string $keySlot = null,
        public ?string $reason = null,
    ) {}

    public static function matched(string $keySlot): self
    {
        return new self(valid: true, keySlot: $keySlot, reason: null);
    }

    public static function rejected(string $reason): self
    {
        return new self(valid: false, keySlot: null, reason: $reason);
    }
}
