<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Support;

use App\Platform\Integrations\Enums\IntegrationPeer;
use InvalidArgumentException;

final class IntegrationIdempotencyKey
{
    /**
     * Fixed RFC 4122 namespace UUID for deterministic Core-2 outbound integration idempotency keys.
     */
    private const string NAMESPACE_UUID = '7c3e9a54-8b2f-4d6e-a9c1-3f5e8d1a2b4c';

    /**
     * Derive a deterministic RFC 4122 UUID v5 from a peer identifier and an outbox dedupe key.
     */
    public static function fromDedupeKey(IntegrationPeer $peer, string $dedupeKey): string
    {
        $normalizedDedupeKey = trim($dedupeKey);
        if ($normalizedDedupeKey === '') {
            throw new InvalidArgumentException('Dedupe key cannot be empty when deriving an integration idempotency key.');
        }

        $namespaceHex = str_replace('-', '', self::NAMESPACE_UUID);
        $namespaceBinary = hex2bin($namespaceHex);
        if ($namespaceBinary === false) {
            throw new InvalidArgumentException('Invalid UUID v5 namespace.');
        }

        $hash = sha1($namespaceBinary.$peer->value.':'.$normalizedDedupeKey, true);
        $bytes = substr($hash, 0, 16);

        // Set version to 0101 (UUID v5)
        $bytes[6] = chr((ord($bytes[6]) & 0x0F) | 0x50);
        // Set variant to 10xx (RFC 4122)
        $bytes[8] = chr((ord($bytes[8]) & 0x3F) | 0x80);

        $hex = bin2hex($bytes);

        return sprintf(
            '%s-%s-%s-%s-%s',
            substr($hex, 0, 8),
            substr($hex, 8, 4),
            substr($hex, 12, 4),
            substr($hex, 16, 4),
            substr($hex, 20, 12),
        );
    }
}
