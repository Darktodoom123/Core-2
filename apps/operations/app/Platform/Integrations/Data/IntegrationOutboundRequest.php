<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Data;

use App\Platform\Integrations\Enums\IntegrationPeer;

final readonly class IntegrationOutboundRequest
{
    /**
     * @param  array<array-key, mixed>  $query
     * @param  array<string, mixed>|null  $payload
     * @param  array<string, string>  $headers
     */
    public function __construct(
        public IntegrationPeer $peer,
        public string $method,
        public string $path,
        public array $query = [],
        public ?array $payload = null,
        public ?string $idempotencyKey = null,
        public ?string $correlationId = null,
        public array $headers = [],
    ) {}

    public function normalizedMethod(): string
    {
        return strtoupper(trim($this->method));
    }
}
