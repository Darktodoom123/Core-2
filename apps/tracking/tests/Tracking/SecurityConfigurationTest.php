<?php

declare(strict_types=1);

use Tracking\Tests\TestCase;

/**
 * @param  array<string, string|null>  $overrides
 * @return array<string, mixed>
 */
function loadTrackingConfigWithEnv(string $configFile, array $overrides): array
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

it('disables CORS on the internal-only tracking service', function (): void {
    /** @var TestCase $this */
    $cors = require config_path('cors.php');

    expect($cors['paths'])->toBe([])
        ->and($cors['allowed_methods'])->toBe([])
        ->and($cors['allowed_origins'])->toBe([])
        ->and($cors['allowed_headers'])->toBe([])
        ->and($cors['supports_credentials'])->toBeFalse();

    $response = $this->withHeaders([
        'Origin' => 'https://core-2.alibaton-ph.com',
        'Access-Control-Request-Method' => 'GET',
    ])->options('/up');

    $response->assertHeaderMissing('Access-Control-Allow-Origin');
});

it('defaults tracking pgsql sslmode to require in production and prefer locally while honoring DB_SSLMODE', function (): void {
    $prod = loadTrackingConfigWithEnv('database.php', [
        'APP_ENV' => 'production',
        'DB_SSLMODE' => null,
    ]);

    expect($prod['connections']['pgsql']['sslmode'])->toBe('require');

    $local = loadTrackingConfigWithEnv('database.php', [
        'APP_ENV' => 'local',
        'DB_SSLMODE' => null,
    ]);

    expect($local['connections']['pgsql']['sslmode'])->toBe('prefer');

    $explicit = loadTrackingConfigWithEnv('database.php', [
        'APP_ENV' => 'production',
        'DB_SSLMODE' => 'disable',
    ]);

    expect($explicit['connections']['pgsql']['sslmode'])->toBe('disable');
});
