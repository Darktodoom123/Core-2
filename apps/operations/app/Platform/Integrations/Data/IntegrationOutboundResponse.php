<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Data;

final readonly class IntegrationOutboundResponse
{
    /**
     * @param  array<string, mixed>|null  $json
     * @param  array<string, list<string>>  $headers
     */
    public function __construct(
        public int $status,
        public string $body,
        public ?array $json,
        public array $headers,
        public string $correlationId,
        public int $durationMs,
        public int $attempts = 1,
    ) {}

    public function successful(): bool
    {
        return $this->status >= 200 && $this->status < 300;
    }

    public function header(string $name): ?string
    {
        $needle = strtolower($name);

        foreach ($this->headers as $key => $values) {
            if (strtolower($key) === $needle) {
                return $values[0] ?? null;
            }
        }

        return null;
    }
}
