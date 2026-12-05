<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Support;

use App\Platform\Integrations\Data\IntegrationPeerConfig;
use App\Platform\Integrations\Enums\IntegrationPeer;
use App\Platform\Integrations\Exceptions\IntegrationMisconfiguredException;
use App\Platform\Security\Support\SigningSecretValidator;
use Carbon\CarbonImmutable;
use Throwable;

final class IntegrationPeerRegistry
{
    public function find(string $rawServiceName): ?IntegrationPeerConfig
    {
        $peer = IntegrationPeer::tryFrom($rawServiceName);
        if ($peer === null) {
            return null;
        }

        return $this->get($peer);
    }

    public function get(IntegrationPeer $peer): IntegrationPeerConfig
    {
        /** @var array<string, mixed> $raw */
        $raw = (array) config("integrations.peers.{$peer->value}", []);

        $defaultTimeout = max(1.0, min(30.0, (float) config('integrations.default_timeout', 5.0)));
        $defaultConnectTimeout = max(1.0, min(10.0, (float) config('integrations.default_connect_timeout', 3.0)));
        $defaultRateLimit = max(1, (int) config('integrations.default_rate_limit_per_minute', 120));

        $rawExpiresAt = trim((string) ($raw['previous_signing_secret_expires_at'] ?? ''));
        $expiresAt = null;
        $hasInvalidExpiry = false;

        if ($rawExpiresAt !== '') {
            try {
                $expiresAt = CarbonImmutable::parse($rawExpiresAt)->utc();
            } catch (Throwable) {
                $hasInvalidExpiry = true;
            }
        }

        $rawScopes = $raw['allowed_scopes'] ?? ['ping'];
        $scopes = [];
        if (is_array($rawScopes)) {
            foreach ($rawScopes as $scope) {
                if (! is_string($scope)) {
                    continue;
                }
                $trimmedScope = trim($scope);
                if ($trimmedScope !== '' && $trimmedScope !== '*') {
                    $scopes[] = $trimmedScope;
                }
            }
        }

        return new IntegrationPeerConfig(
            peer: $peer,
            label: is_string($raw['label'] ?? null) && trim($raw['label']) !== '' ? trim($raw['label']) : $peer->label(),
            enabled: (bool) ($raw['enabled'] ?? false),
            inboundEnabled: (bool) ($raw['inbound_enabled'] ?? true),
            outboundEnabled: (bool) ($raw['outbound_enabled'] ?? true),
            baseUrl: rtrim(trim((string) ($raw['base_url'] ?? '')), '/'),
            allowPrivateNetwork: (bool) ($raw['allow_private_network'] ?? false),
            signingSecret: (string) ($raw['signing_secret'] ?? ''),
            previousSigningSecret: (string) ($raw['previous_signing_secret'] ?? ''),
            previousSigningSecretExpiresAt: $expiresAt,
            hasInvalidPreviousSecretExpiry: $hasInvalidExpiry,
            timeout: max(1.0, min(30.0, (float) ($raw['timeout'] ?? $defaultTimeout))),
            connectTimeout: max(1.0, min(10.0, (float) ($raw['connect_timeout'] ?? $defaultConnectTimeout))),
            rateLimitPerMinute: max(1, (int) ($raw['rate_limit_per_minute'] ?? $defaultRateLimit)),
            allowedScopes: array_values(array_unique($scopes)),
        );
    }

    /**
     * @return list<IntegrationPeerConfig>
     */
    public function all(): array
    {
        return array_map(
            fn (IntegrationPeer $peer): IntegrationPeerConfig => $this->get($peer),
            IntegrationPeer::cases(),
        );
    }

    /**
     * Eagerly validate every enabled peer's secret hygiene and cross-peer / internal secret isolation.
     *
     * Throws IntegrationMisconfiguredException so callers can fail closed with generic 503 without
     * leaking which specific peer has a broken secret.
     */
    public function assertEnabledPeersConfigurationValid(?CarbonImmutable $now = null): void
    {
        $enforceStrictSecrets = ! app()->environment(['local', 'testing']);
        $internalSecrets = $this->collectInternalSecrets();

        /** @var list<array{peer: IntegrationPeer, secret: string}> $seenPeerSecrets */
        $seenPeerSecrets = [];

        foreach ($this->all() as $peerConfig) {
            if (! $peerConfig->enabled) {
                continue;
            }

            if ($peerConfig->signingSecret === '') {
                throw new IntegrationMisconfiguredException(
                    peer: $peerConfig->peer,
                    reasonCode: 'missing_signing_secret',
                    message: "Enabled integration peer [{$peerConfig->peer->value}] has no signing secret configured.",
                );
            }

            if ($peerConfig->hasInvalidPreviousSecretExpiry) {
                throw new IntegrationMisconfiguredException(
                    peer: $peerConfig->peer,
                    reasonCode: 'invalid_previous_secret_expiry',
                    message: "Enabled integration peer [{$peerConfig->peer->value}] has an invalid previous_signing_secret_expires_at timestamp.",
                );
            }

            if (
                $peerConfig->previousSigningSecret !== ''
                && hash_equals($peerConfig->signingSecret, $peerConfig->previousSigningSecret)
            ) {
                throw new IntegrationMisconfiguredException(
                    peer: $peerConfig->peer,
                    reasonCode: 'duplicate_primary_and_previous_secret',
                    message: "Enabled integration peer [{$peerConfig->peer->value}] cannot reuse its primary signing secret as previous_signing_secret.",
                );
            }

            if ($enforceStrictSecrets) {
                if (SigningSecretValidator::isWeakOrPlaceholder($peerConfig->signingSecret, SigningSecretValidator::DEFAULT_MIN_LENGTH)) {
                    throw new IntegrationMisconfiguredException(
                        peer: $peerConfig->peer,
                        reasonCode: 'weak_signing_secret',
                        message: "Enabled integration peer [{$peerConfig->peer->value}] signing secret fails production/staging strength policy.",
                    );
                }

                if (SigningSecretValidator::matchesAnySecret($peerConfig->signingSecret, $internalSecrets)) {
                    throw new IntegrationMisconfiguredException(
                        peer: $peerConfig->peer,
                        reasonCode: 'reused_internal_secret',
                        message: "Enabled integration peer [{$peerConfig->peer->value}] signing secret duplicates an internal Core-2 secret.",
                    );
                }

                if ($peerConfig->hasUsablePreviousSecret($now)) {
                    if (SigningSecretValidator::isWeakOrPlaceholder($peerConfig->previousSigningSecret, SigningSecretValidator::DEFAULT_MIN_LENGTH)) {
                        throw new IntegrationMisconfiguredException(
                            peer: $peerConfig->peer,
                            reasonCode: 'weak_previous_signing_secret',
                            message: "Enabled integration peer [{$peerConfig->peer->value}] previous signing secret fails production/staging strength policy.",
                        );
                    }

                    if (SigningSecretValidator::matchesAnySecret($peerConfig->previousSigningSecret, $internalSecrets)) {
                        throw new IntegrationMisconfiguredException(
                            peer: $peerConfig->peer,
                            reasonCode: 'reused_internal_secret',
                            message: "Enabled integration peer [{$peerConfig->peer->value}] previous signing secret duplicates an internal Core-2 secret.",
                        );
                    }
                }

                $peerSecrets = [$peerConfig->signingSecret];
                if ($peerConfig->hasUsablePreviousSecret($now)) {
                    $peerSecrets[] = $peerConfig->previousSigningSecret;
                }

                foreach ($peerSecrets as $peerSecret) {
                    foreach ($seenPeerSecrets as $other) {
                        if ($other['peer'] !== $peerConfig->peer && hash_equals($other['secret'], $peerSecret)) {
                            throw new IntegrationMisconfiguredException(
                                peer: $peerConfig->peer,
                                reasonCode: 'shared_peer_secret',
                                message: "Enabled integration peer [{$peerConfig->peer->value}] shares a signing secret with peer [{$other['peer']->value}].",
                            );
                        }
                    }

                    $seenPeerSecrets[] = [
                        'peer' => $peerConfig->peer,
                        'secret' => $peerSecret,
                    ];
                }
            }
        }
    }

    /**
     * Collect non-empty internal Core-2 secrets that external integration peers must never reuse.
     *
     * @return list<string>
     */
    private function collectInternalSecrets(): array
    {
        $candidates = [
            config('services.tracking.secret'),
            config('dispatch.outbox.signing_secret'),
            config('sos.webhook_secret'),
            config('reverb.apps.apps.0.secret'),
            config('app.key'),
        ];

        $secrets = [];
        foreach ($candidates as $candidate) {
            if (is_string($candidate) && $candidate !== '') {
                $secrets[] = $candidate;
            }
        }

        return $secrets;
    }
}
