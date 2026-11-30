<?php

declare(strict_types=1);

use Tests\TestCase;

uses(TestCase::class);

/**
 * Temporarily set environment variables for config file evaluation and restore them afterwards.
 *
 * @param  array<string, string|null>  $overrides
 * @return array<string, mixed>
 */
function loadConfigWithEnv(string $configFile, array $overrides): array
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

test('operations cors config defaults allowed_origins to APP_URL without wildcards', function (): void {
    $cors = loadConfigWithEnv('cors.php', [
        'CORS_ALLOWED_ORIGINS' => null,
        'APP_URL' => 'https://core-2.alibaton-ph.com/',
    ]);

    expect($cors['paths'])->toBe(['api/*', 'sanctum/csrf-cookie'])
        ->and($cors['allowed_origins'])->toBe(['https://core-2.alibaton-ph.com'])
        ->and($cors['allowed_origins'])->not->toContain('*')
        ->and($cors['allowed_methods'])->not->toContain('*')
        ->and($cors['allowed_headers'])->not->toContain('*');
});

test('operations cors config parses comma-separated origins and strips wildcard entries', function (): void {
    $cors = loadConfigWithEnv('cors.php', [
        'CORS_ALLOWED_ORIGINS' => 'https://core-2.alibaton-ph.com/, *, https://staging.alibaton-ph.com ',
    ]);

    expect($cors['allowed_origins'])->toBe([
        'https://core-2.alibaton-ph.com',
        'https://staging.alibaton-ph.com',
    ])->and($cors['allowed_origins'])->not->toContain('*');
});

test('session config defaults secure and encrypt to true in production and honors env overrides', function (): void {
    $prodDefaults = loadConfigWithEnv('session.php', [
        'APP_ENV' => 'production',
        'SESSION_SECURE_COOKIE' => null,
        'SESSION_ENCRYPT' => null,
    ]);

    expect($prodDefaults['secure'])->toBeTrue()
        ->and($prodDefaults['encrypt'])->toBeTrue();

    $localDefaults = loadConfigWithEnv('session.php', [
        'APP_ENV' => 'local',
        'SESSION_SECURE_COOKIE' => null,
        'SESSION_ENCRYPT' => null,
    ]);

    expect($localDefaults['secure'])->toBeFalse()
        ->and($localDefaults['encrypt'])->toBeFalse();

    $prodOverridden = loadConfigWithEnv('session.php', [
        'APP_ENV' => 'production',
        'SESSION_SECURE_COOKIE' => 'false',
        'SESSION_ENCRYPT' => 'false',
    ]);

    expect($prodOverridden['secure'])->toBeFalse()
        ->and($prodOverridden['encrypt'])->toBeFalse();
});

test('trustedproxy config defaults to an empty proxy list and honors explicit TRUSTED_PROXIES', function (): void {
    $defaultConfig = loadConfigWithEnv('trustedproxy.php', [
        'TRUSTED_PROXIES' => null,
    ]);

    expect($defaultConfig['proxies'])->toBe([]);

    $emptyStringConfig = loadConfigWithEnv('trustedproxy.php', [
        'TRUSTED_PROXIES' => '',
    ]);

    expect($emptyStringConfig['proxies'])->toBe([]);

    $explicitConfig = loadConfigWithEnv('trustedproxy.php', [
        'TRUSTED_PROXIES' => '10.0.1.10,10.0.1.11',
    ]);

    expect($explicitConfig['proxies'])->toBe('10.0.1.10,10.0.1.11');
});

test('r2 cors specification omits wildcard AllowedHeaders and lists explicit S3 headers', function (): void {
    $content = file_get_contents(config_path('cors-r2.json'));
    expect($content)->not->toBeFalse();

    /** @var array<int, array<string, mixed>> $rules */
    $rules = json_decode((string) $content, true, 512, JSON_THROW_ON_ERROR);
    $headers = $rules[0]['AllowedHeaders'];

    expect($headers)->not->toContain('*')
        ->and($headers)->toBe([
            'Authorization',
            'Content-Type',
            'Content-MD5',
            'x-amz-content-sha256',
            'x-amz-date',
            'x-amz-user-agent',
            'Range',
        ]);
});

test('docker compose, nginx, and supervisord harden reverb, nginx headers, sslmode, and redis auth', function (): void {
    $repoRoot = dirname(base_path(), 2);

    $nginx = file_get_contents($repoRoot.'/infra/docker/nginx.conf');
    expect($nginx)->not->toBeFalse()
        ->and($nginx)->toContain('server_tokens off;')
        ->and($nginx)->toContain('add_header X-Frame-Options "SAMEORIGIN" always;')
        ->and($nginx)->toContain('add_header X-Content-Type-Options "nosniff" always;')
        ->and($nginx)->toContain('fastcgi_buffer_size 16k;')
        ->and($nginx)->toContain('fastcgi_hide_header X-Frame-Options;')
        ->and($nginx)->toContain('fastcgi_hide_header X-Content-Type-Options;')
        ->and($nginx)->toContain('proxy_pass http://127.0.0.1:8080;');

    $supervisord = file_get_contents($repoRoot.'/infra/docker/supervisord.conf');
    expect($supervisord)->not->toBeFalse()
        ->and($supervisord)->toContain('reverb:start --host=127.0.0.1 --port=8080')
        ->and($supervisord)->not->toContain('--host=0.0.0.0');

    $compose = file_get_contents($repoRoot.'/docker-compose.yml');
    expect($compose)->not->toBeFalse()
        ->and($compose)->not->toContain(':8080"')
        ->and($compose)->toContain('SESSION_SECURE_COOKIE: "${SESSION_SECURE_COOKIE:-true}"')
        ->and($compose)->toContain('SESSION_ENCRYPT: "${SESSION_ENCRYPT:-true}"')
        ->and($compose)->toContain('DB_SSLMODE: "${DB_SSLMODE:-require}"')
        ->and($compose)->toContain('DB_SSLMODE: "${TRACKING_DB_SSLMODE:-require}"')
        ->and($compose)->toContain('REDIS_PASSWORD: "${REDIS_PASSWORD:?Set REDIS_PASSWORD in .env}"')
        ->and($compose)->toContain('"--requirepass", "${REDIS_PASSWORD:?Set REDIS_PASSWORD in .env}"')
        ->and($compose)->toContain('APP_NAME: "${APP_NAME:-Core-2}"')
        ->and($compose)->toContain('REVERB_CLIENT_PORT: "${REVERB_CLIENT_PORT:-${VITE_REVERB_PORT:-${PORT:-8000}}}"')
        ->and($compose)->toContain('MAP_STADIA_API_KEY: "${MAP_STADIA_API_KEY:-${VITE_STADIA_MAPS_API_KEY:-}}"');

    $splitCompose = file_get_contents($repoRoot.'/docker-compose.split.yml');
    expect($splitCompose)->not->toBeFalse()
        ->and($splitCompose)->toContain('APP_NAME: "${APP_NAME:-Core-2}"');

    $dockerfile = file_get_contents($repoRoot.'/Dockerfile');
    expect($dockerfile)->not->toBeFalse()
        ->and($dockerfile)->toContain('ENV CORE2_SERVICE_NAME=tracking')
        ->and($dockerfile)->toContain('ENV CORE2_SERVICE_NAME=operations')
        ->and($dockerfile)->not->toContain('ARG VITE_STADIA_MAPS_API_KEY');

    $trackingDockerfile = file_get_contents($repoRoot.'/apps/tracking/Dockerfile');
    expect($trackingDockerfile)->not->toBeFalse()
        ->and($trackingDockerfile)->toContain('ENV CORE2_SERVICE_NAME=tracking')
        ->and($trackingDockerfile)->toContain('RUN apk upgrade --no-cache')
        ->and($trackingDockerfile)->toContain('pecl install redis-6.2.0')
        ->and($trackingDockerfile)->toContain('COPY docker/supervisord.conf /etc/supervisor/conf.d/supervisord.conf')
        ->and($trackingDockerfile)->not->toContain('CORE2_SERVICE_NAME=operations')
        ->and($trackingDockerfile)->not->toContain('ARG VITE_STADIA_MAPS_API_KEY')
        ->and(file_get_contents($repoRoot.'/apps/tracking/docker/nginx.conf'))->toBe($nginx)
        ->and(file_get_contents($repoRoot.'/apps/tracking/docker/supervisord.conf'))->toBe(file_get_contents($repoRoot.'/infra/docker/tracking-supervisord.conf'))
        ->and(file_get_contents($repoRoot.'/apps/tracking/docker/entrypoint.sh'))->toBe(file_get_contents($repoRoot.'/infra/docker/entrypoint.sh'));
});

test('map config prefers MAP_* over VITE_MAP_* and never leaks server STADIA_MAPS_API_KEY', function (): void {
    $onlyServerKeyServices = loadConfigWithEnv('services.php', [
        'STADIA_MAPS_API_KEY' => 'server-only-stadia-secret',
    ]);
    $onlyServerKeyMap = loadConfigWithEnv('map.php', [
        'MAP_PROVIDER' => '',
        'VITE_MAP_PROVIDER' => '',
        'MAP_PLAN' => null,
        'VITE_MAP_PLAN' => 'starter',
        'MAP_USE_CASE' => '',
        'VITE_MAP_USE_CASE' => 'Academic',
        'MAP_STYLE_URL' => '',
        'VITE_MAP_STYLE_URL' => '',
        'MAP_ATTRIBUTION' => null,
        'VITE_MAP_ATTRIBUTION' => null,
        'MAP_STADIA_API_KEY' => '',
        'VITE_STADIA_MAPS_API_KEY' => '',
        'STADIA_MAPS_API_KEY' => 'server-only-stadia-secret',
    ]);

    expect($onlyServerKeyServices['geocoding']['stadia_key'])->toBe('server-only-stadia-secret')
        ->and($onlyServerKeyMap)->toBe([
            'provider' => null,
            'plan' => 'starter',
            'use_case' => 'academic',
            'style_url' => null,
            'attribution' => null,
            'stadia_api_key' => null,
        ]);

    $precedence = loadConfigWithEnv('map.php', [
        'MAP_PROVIDER' => 'custom',
        'VITE_MAP_PROVIDER' => 'stadia',
        'MAP_PLAN' => 'enterprise',
        'VITE_MAP_PLAN' => 'free',
        'MAP_USE_CASE' => 'Commercial',
        'VITE_MAP_USE_CASE' => 'academic',
        'MAP_STYLE_URL' => 'https://maps.example.test/style.json',
        'VITE_MAP_STYLE_URL' => 'https://old.example.test/style.json',
        'MAP_ATTRIBUTION' => 'Custom Map Corp',
        'VITE_MAP_ATTRIBUTION' => 'Legacy Corp',
        'MAP_STADIA_API_KEY' => 'browser-runtime-key',
        'VITE_STADIA_MAPS_API_KEY' => 'browser-vite-key',
    ]);

    expect($precedence)->toBe([
        'provider' => 'custom',
        'plan' => 'enterprise',
        'use_case' => 'commercial',
        'style_url' => 'https://maps.example.test/style.json',
        'attribution' => 'Custom Map Corp',
        'stadia_api_key' => 'browser-runtime-key',
    ]);
});
