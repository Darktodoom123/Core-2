<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Data;

use App\Platform\Integrations\Enums\IntegrationPeer;
use Carbon\CarbonImmutable;
use SensitiveParameter;

final readonly class IntegrationPeerConfig
{
    /**
     * @param  list<string>  $allowedScopes
     */
    public function __construct(
        public IntegrationPeer $peer,
        public string $label,
        public bool $enabled,
        public bool $inboundEnabled,
        public bool $outboundEnabled,
        public string $baseUrl,
        public bool $allowPrivateNetwork,
        #[SensitiveParameter] public string $signingSecret,
        #[SensitiveParameter] public string $previousSigningSecret,
        public ?CarbonImmutable $previousSigningSecretExpiresAt,
        public bool $hasInvalidPreviousSecretExpiry,
        public float $timeout,
        public float $connectTimeout,
        public int $rateLimitPerMinute,
        public array $allowedScopes,
    ) {}

    public function isInboundActive(): bool
    {
        return $this->enabled && $this->inboundEnabled;
    }

    public function isOutboundActive(): bool
    {
        return $this->enabled && $this->outboundEnabled;
    }

    public function hasScope(string $scope): bool
    {
        return in_array($scope, $this->allowedScopes, true);
    }

    public function hasUsablePreviousSecret(?CarbonImmutable $now = null): bool
    {
        if ($this->previousSigningSecret === '' || $this->hasInvalidPreviousSecretExpiry) {
            return false;
        }

        if ($this->previousSigningSecretExpiresAt === null) {
            return true;
        }

        $reference = $now ?? CarbonImmutable::now('UTC');

        return $reference->lessThanOrEqualTo($this->previousSigningSecretExpiresAt);
    }
}
