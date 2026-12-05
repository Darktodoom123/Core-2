<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Data;

final readonly class SignedRequestHeaders
{
    /**
     * @param  array<string, string>  $headers
     */
    public function __construct(
        public array $headers,
        public string $canonicalTarget,
        public string $timestamp,
        public string $payloadDigest,
        public string $signature,
    ) {}
}
