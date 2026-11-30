<?php

declare(strict_types=1);

use Tests\TestCase;

uses(TestCase::class);

/**
 * Evaluate config/database.php with temporary environment variable overrides and restore state afterwards.
 *
 * @param  array<string, string|null>  $overrides
 * @return array<string, mixed>
 */
function loadDatabaseConfigWithEnv(array $overrides): array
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
        $loaded = require config_path('database.php');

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

test('pgsql connection defaults to single-host mode when DB_READ_HOST is unset', function (): void {
    $config = loadDatabaseConfigWithEnv([
        'DB_HOST' => '10.0.0.10',
        'DB_READ_HOST' => null,
    ]);

    /** @var array<string, mixed> $pgsql */
    $pgsql = $config['connections']['pgsql'];

    expect($pgsql['driver'])->toBe('pgsql')
        ->and($pgsql['host'])->toBe('10.0.0.10')
        ->and($pgsql)->not->toHaveKeys(['read', 'write', 'sticky']);
});

test('pgsql connection falls back to single-host 127.0.0.1 when DB_HOST and DB_READ_HOST are unset', function (): void {
    $config = loadDatabaseConfigWithEnv([
        'DB_HOST' => null,
        'DB_READ_HOST' => null,
    ]);

    /** @var array<string, mixed> $pgsql */
    $pgsql = $config['connections']['pgsql'];

    expect($pgsql['host'])->toBe('127.0.0.1')
        ->and($pgsql)->not->toHaveKeys(['read', 'write', 'sticky']);
});

test('pgsql connection keeps single-host mode when DB_READ_HOST is blank or only delimiters', function (string $readHostValue): void {
    $config = loadDatabaseConfigWithEnv([
        'DB_HOST' => 'primary.internal',
        'DB_READ_HOST' => $readHostValue,
    ]);

    /** @var array<string, mixed> $pgsql */
    $pgsql = $config['connections']['pgsql'];

    expect($pgsql['host'])->toBe('primary.internal')
        ->and($pgsql)->not->toHaveKeys(['read', 'write', 'sticky']);
})->with([
    'empty string' => [''],
    'whitespace only' => ['   '],
    'empty comma entries' => [' , , '],
]);

test('pgsql connection configures read and write host pools with sticky enabled for comma-separated DB_READ_HOST', function (): void {
    $config = loadDatabaseConfigWithEnv([
        'DB_HOST' => '10.0.0.10',
        'DB_READ_HOST' => ' 10.0.0.21 , , 10.0.0.22 , 10.0.0.23 ',
    ]);

    /** @var array<string, mixed> $pgsql */
    $pgsql = $config['connections']['pgsql'];

    expect($pgsql)->not->toHaveKey('host')
        ->and($pgsql['driver'])->toBe('pgsql')
        ->and($pgsql['sticky'])->toBeTrue()
        ->and($pgsql['read'])->toBe([
            'host' => ['10.0.0.21', '10.0.0.22', '10.0.0.23'],
        ])
        ->and($pgsql['write'])->toBe([
            'host' => ['10.0.0.10'],
        ])
        ->and($pgsql['search_path'])->toBe('public')
        ->and(array_key_exists('options', $pgsql))->toBeTrue();
});

test('pgsql read/write split supports a single replica host and defaults missing DB_HOST to 127.0.0.1', function (): void {
    $config = loadDatabaseConfigWithEnv([
        'DB_HOST' => null,
        'DB_READ_HOST' => 'replica-1.internal',
    ]);

    /** @var array<string, mixed> $pgsql */
    $pgsql = $config['connections']['pgsql'];

    expect($pgsql)->not->toHaveKey('host')
        ->and($pgsql['sticky'])->toBeTrue()
        ->and($pgsql['read'])->toBe([
            'host' => ['replica-1.internal'],
        ])
        ->and($pgsql['write'])->toBe([
            'host' => ['127.0.0.1'],
        ]);
});
