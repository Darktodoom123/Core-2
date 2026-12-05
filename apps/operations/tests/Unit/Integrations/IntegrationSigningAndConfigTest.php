<?php

declare(strict_types=1);

use App\Platform\Integrations\Enums\IntegrationPeer;
use App\Platform\Integrations\Exceptions\IntegrationMisconfiguredException;
use App\Platform\Integrations\Support\HmacRequestSigner;
use App\Platform\Integrations\Support\IntegrationIdempotencyKey;
use App\Platform\Integrations\Support\IntegrationPeerRegistry;
use App\Platform\Security\Support\SigningSecretValidator;
use Illuminate\Support\Str;
use Tests\TestCase;

uses(TestCase::class);

/**
 * Evaluate a config file with temporary environment overrides and restore originals afterwards.
 *
 * @param  array<string, string|null>  $overrides
 * @return array<string, mixed>
 */
function loadIntegrationConfigWithEnv(string $configFile, array $overrides): array
{
    $originals = [];

    foreach ($overrides as $key => $value) {
        $getenvValue = getenv($key);
        $originals[$key] = [
            'env_exists' => array_key_exists($key, $_ENV),
            'env' => $_ENV[$key] ?? null,
            'server_exists' => array_key_exists($key, $_SERVER),
            'server' => $_SERVER[$key] ?? null,
            'getenv' => $getenvValue === false ? null : $getenvValue,
        ];

        if ($value === null) {
            unset($_ENV[$key], $_SERVER[$key]);
            putenv($key);
        } else {
            $_ENV[$key] = $value;
            $_SERVER[$key] = $value;
            putenv("{$key}={$value}");
        }
    }

    try {
        /** @var array<string, mixed> $loaded */
        $loaded = require config_path($configFile);

        return $loaded;
    } finally {
        foreach ($originals as $key => $original) {
            if ($original['env_exists']) {
                $_ENV[$key] = $original['env'];
            } else {
                unset($_ENV[$key]);
            }

            if ($original['server_exists']) {
                $_SERVER[$key] = $original['server'];
            } else {
                unset($_SERVER[$key]);
            }

            if ($original['getenv'] === null) {
                putenv($key);
            } else {
                putenv("{$key}={$original['getenv']}");
            }
        }
    }
}

test('integrations config defaults all five sibling peers to disabled and strips wildcard scopes', function (): void {
    $config = loadIntegrationConfigWithEnv('integrations.php', [
        'INTEGRATION_CORE1_ENABLED' => null,
        'INTEGRATION_CORE3_ENABLED' => null,
        'INTEGRATION_CORE4_ENABLED' => null,
        'INTEGRATION_CORE_HR_ENABLED' => null,
        'INTEGRATION_WFM_ENABLED' => null,
        'INTEGRATION_CORE1_ALLOWED_SCOPES' => 'ping, *, handoffs.write, ',
    ]);

    expect($config['caller_service_name'])->toBe('core2')
        ->and($config['tolerance_seconds'])->toBe(300)
        ->and($config['max_payload_bytes'])->toBe(262144);

    foreach (IntegrationPeer::values() as $peer) {
        expect($config['peers'])->toHaveKey($peer)
            ->and($config['peers'][$peer]['enabled'])->toBeFalse()
            ->and($config['peers'][$peer]['signing_secret'])->toBe('')
            ->and($config['peers'][$peer]['allow_private_network'])->toBeFalse();
    }

    expect($config['peers']['core1']['allowed_scopes'])->toBe(['ping', 'handoffs.write'])
        ->and($config['peers']['core1']['allowed_scopes'])->not->toContain('*');
});

test('dispatch outbox signing secret does not fall back to TRACKING_SERVICE_SECRET when unset', function (): void {
    $dispatch = loadIntegrationConfigWithEnv('dispatch.php', [
        'DISPATCH_OUTBOX_SIGNING_SECRET' => null,
        'TRACKING_SERVICE_SECRET' => 'tracking-only-secret-value-1234567890',
    ]);

    expect($dispatch['outbox']['signing_secret'])->toBe('');
});

test('SigningSecretValidator rejects weak, padded, low-entropy, placeholder, and reused APP_KEY secrets', function (): void {
    $validHexSecret = bin2hex(random_bytes(32)); // 64 hex chars
    expect(SigningSecretValidator::isWeakOrPlaceholder($validHexSecret))->toBeFalse();

    $weakCandidates = [
        '',
        '   ',
        'short-secret-under-32-chars',
        ' '.$validHexSecret,
        $validHexSecret.' ',
        $validHexSecret."\n",
        str_repeat('a', 40),
        str_repeat('01234', 8), // only 5 distinct chars
        'changeme-123456789012345678901234567890',
        'placeholder-secret-value-12345678901234',
        'replace-with-a-real-random-secret-value',
        '<local-only-shared-secret-value-123456>',
        'TEST-TRACKING-SERVICE-SECRET-1234567890',
    ];

    foreach ($weakCandidates as $candidate) {
        expect(SigningSecretValidator::isWeakOrPlaceholder($candidate))
            ->toBeTrue("Expected [{$candidate}] to be flagged as weak/placeholder.");
    }

    $rawKeyBytes = random_bytes(32);
    $encodedAppKey = 'base64:'.base64_encode($rawKeyBytes);

    expect(SigningSecretValidator::matchesAnySecret($encodedAppKey, [$encodedAppKey]))->toBeTrue()
        ->and(SigningSecretValidator::matchesAnySecret(base64_encode($rawKeyBytes), [$encodedAppKey]))->toBeTrue()
        ->and(SigningSecretValidator::matchesAnySecret($rawKeyBytes, [$encodedAppKey]))->toBeTrue()
        ->and(SigningSecretValidator::matchesAnySecret($validHexSecret, [$encodedAppKey]))->toBeFalse();
});

test('HmacRequestSigner builds 7-line CORE2-INT-V1 canonical strings with manual RFC-3986 query sorting', function (): void {
    $signer = new HmacRequestSigner;
    $secret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4';
    $idempotencyKey = (string) Str::uuid();
    $timestamp = 1796452500;
    $rawBody = '{"probe":"ok"}';

    $signed = $signer->sign(
        serviceName: 'core1',
        method: 'post',
        path: '/api/integrations/v1/ping?z=hello%20world&filter.status=active&a=2&a=1&bare',
        secret: $secret,
        rawBody: $rawBody,
        idempotencyKey: $idempotencyKey,
        timestamp: $timestamp,
    );

    expect($signed->canonicalTarget)->toBe('/api/integrations/v1/ping?a=1&a=2&bare=&filter.status=active&z=hello%20world');

    $expectedCanonical = implode("\n", [
        'CORE2-INT-V1',
        'core1',
        'POST',
        '/api/integrations/v1/ping?a=1&a=2&bare=&filter.status=active&z=hello%20world',
        (string) $timestamp,
        hash('sha256', $rawBody),
        $idempotencyKey,
    ]);

    expect($signed->signature)->toBe(hash_hmac('sha256', $expectedCanonical, $secret))
        ->and($signed->headers['X-Service-Name'])->toBe('core1')
        ->and($signed->headers['Idempotency-Key'])->toBe($idempotencyKey);

    expect($signer->validateAndCanonicalizePath('//api/integrations/v1/ping'))->toBeNull()
        ->and($signer->validateAndCanonicalizePath('/api/integrations/v1/ping/'))->toBeNull()
        ->and($signer->validateAndCanonicalizePath('/api/integrations/../v1/ping'))->toBeNull()
        ->and($signer->validateAndCanonicalizePath('/api/integrations/%2f/ping'))->toBeNull()
        ->and($signer->validateAndCanonicalizePath('/api/integrations/v1/ping'))->toBe('/api/integrations/v1/ping');
});

test('IntegrationIdempotencyKey produces deterministic RFC 4122 UUID v5 values isolated per peer', function (): void {
    $core1KeyA = IntegrationIdempotencyKey::fromDedupeKey(IntegrationPeer::Core1, 'outbox-event-42');
    $core1KeyB = IntegrationIdempotencyKey::fromDedupeKey(IntegrationPeer::Core1, 'outbox-event-42');
    $wfmKey = IntegrationIdempotencyKey::fromDedupeKey(IntegrationPeer::Wfm, 'outbox-event-42');

    expect($core1KeyA)->toBe($core1KeyB)
        ->and(Str::isUuid($core1KeyA))->toBeTrue()
        ->and($core1KeyA[14])->toBe('5')
        ->and($core1KeyA)->not->toBe($wfmKey);
});

test('IntegrationPeerRegistry enforces secret strength, uniqueness across peers, and internal secret isolation in production and staging', function (string $environment): void {
    $originalEnv = app()->environment();
    $registry = app(IntegrationPeerRegistry::class);

    $strongA = '9f8e7d6c5b4a392817263544536271809f8e7d6c';
    $strongB = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';
    $strongC = 'abcdef0123456789fedcba9876543210abcdef01';

    try {
        app()->detectEnvironment(static fn (): string => $environment);

        // 1. Weak secret fails
        config([
            'integrations.peers.core1.enabled' => true,
            'integrations.peers.core1.signing_secret' => 'too-short-secret',
            'integrations.peers.core3.enabled' => false,
        ]);

        expect(fn () => $registry->assertEnabledPeersConfigurationValid())
            ->toThrow(IntegrationMisconfiguredException::class);

        // 2. Duplicate secret across two enabled peers fails (primary vs previous)
        config([
            'integrations.peers.core1.enabled' => true,
            'integrations.peers.core1.signing_secret' => $strongA,
            'integrations.peers.core1.previous_signing_secret' => '',
            'integrations.peers.core3.enabled' => true,
            'integrations.peers.core3.signing_secret' => $strongB,
            'integrations.peers.core3.previous_signing_secret' => $strongA,
            'integrations.peers.core3.previous_signing_secret_expires_at' => now()->addHour()->toIso8601String(),
        ]);

        expect(fn () => $registry->assertEnabledPeersConfigurationValid())
            ->toThrow(IntegrationMisconfiguredException::class);

        // 3. Reusing TRACKING_SERVICE_SECRET or DISPATCH_OUTBOX_SIGNING_SECRET fails
        config([
            'services.tracking.secret' => $strongC,
            'integrations.peers.core1.enabled' => true,
            'integrations.peers.core1.signing_secret' => $strongC,
            'integrations.peers.core3.enabled' => false,
        ]);

        expect(fn () => $registry->assertEnabledPeersConfigurationValid())
            ->toThrow(IntegrationMisconfiguredException::class);

        // 4. Distinct strong secrets pass
        config([
            'services.tracking.secret' => $strongC,
            'dispatch.outbox.signing_secret' => '5566778899aabbccddeeff001122334455667788',
            'integrations.peers.core1.enabled' => true,
            'integrations.peers.core1.signing_secret' => $strongA,
            'integrations.peers.core1.previous_signing_secret' => '',
            'integrations.peers.core3.enabled' => true,
            'integrations.peers.core3.signing_secret' => $strongB,
            'integrations.peers.core3.previous_signing_secret' => '',
        ]);

        expect(fn () => $registry->assertEnabledPeersConfigurationValid())->not->toThrow(Throwable::class);
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }
})->with(['production', 'staging']);
