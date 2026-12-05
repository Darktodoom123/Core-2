<?php

declare(strict_types=1);

namespace App\Platform\Security\Support;

use RuntimeException;
use SensitiveParameter;

final class SigningSecretValidator
{
    public const int DEFAULT_MIN_LENGTH = 32;

    public const int LEGACY_TRACKING_MIN_LENGTH = 16;

    public const int MIN_DISTINCT_CHARACTERS = 10;

    /** @var list<string> */
    private const EXACT_PLACEHOLDERS = [
        'secret',
        'changeme',
        'password',
        'placeholder',
        'default',
        'example',
        'dummy',
        'sample',
        'todo',
        'test-tracking-service-secret',
        'default-tracking-secret',
        'test-outbox-signing-secret',
        'test-integration-signing-secret',
        '<local-only-shared-secret>',
    ];

    /** @var list<string> */
    private const FORBIDDEN_SUBSTRINGS = [
        'replace-with',
        '<local-only',
        'your-',
        'changeme',
        'placeholder',
        'test-tracking-service-secret',
        'default-tracking-secret',
        'test-outbox-signing-secret',
        'test-integration-signing-secret',
        'example-secret',
        'dummy-secret',
        'sample-secret',
    ];

    /**
     * Evaluate whether a secret is empty, padded with surrounding whitespace, contains control characters,
     * falls below the required length or character diversity floor, or matches a known placeholder.
     */
    public static function isWeakOrPlaceholder(
        #[SensitiveParameter] string $secret,
        int $minLength = self::DEFAULT_MIN_LENGTH,
        bool $rejectSurroundingWhitespace = true,
    ): bool {
        if ($secret === '') {
            return true;
        }

        if (preg_match('/[\x00-\x1F\x7F]/', $secret) === 1) {
            return true;
        }

        $trimmed = trim($secret);
        if ($trimmed === '') {
            return true;
        }

        if ($rejectSurroundingWhitespace && $secret !== $trimmed) {
            return true;
        }

        if (strlen($trimmed) < $minLength) {
            return true;
        }

        $lower = strtolower($trimmed);

        if (str_starts_with($lower, '<') && str_ends_with($lower, '>')) {
            return true;
        }

        if (in_array($lower, self::EXACT_PLACEHOLDERS, true)) {
            return true;
        }

        foreach (self::FORBIDDEN_SUBSTRINGS as $marker) {
            if (str_contains($lower, $marker)) {
                return true;
            }
        }

        if (count(array_unique(str_split($trimmed))) < self::MIN_DISTINCT_CHARACTERS) {
            return true;
        }

        return false;
    }

    /**
     * Return true when the given secret matches any non-empty forbidden secret (including decoded base64 APP_KEY).
     *
     * @param  list<string>  $forbiddenSecrets
     */
    public static function matchesAnySecret(
        #[SensitiveParameter] string $secret,
        #[SensitiveParameter] array $forbiddenSecrets,
    ): bool {
        if ($secret === '') {
            return false;
        }

        foreach ($forbiddenSecrets as $candidate) {
            if ($candidate === '') {
                continue;
            }

            if (hash_equals($candidate, $secret)) {
                return true;
            }

            if (str_starts_with($candidate, 'base64:')) {
                $rawB64 = substr($candidate, 7);
                if ($rawB64 !== '' && hash_equals($rawB64, $secret)) {
                    return true;
                }

                $decoded = base64_decode($rawB64, true);
                if (is_string($decoded) && $decoded !== '' && hash_equals($decoded, $secret)) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Assert that a signing secret is production-safe (or non-local-safe when configured) and isolated from forbidden secrets.
     *
     * @param  list<string>  $forbiddenSecrets
     */
    public static function assertValidForEnvironment(
        #[SensitiveParameter] string $secret,
        string $exceptionMessage,
        int $minLength = self::DEFAULT_MIN_LENGTH,
        bool $enforceOutsideLocalAndTesting = false,
        #[SensitiveParameter] array $forbiddenSecrets = [],
    ): void {
        $shouldEnforce = $enforceOutsideLocalAndTesting
            ? ! app()->environment(['local', 'testing'])
            : app()->environment('production');

        if (! $shouldEnforce) {
            return;
        }

        if (self::isWeakOrPlaceholder($secret, $minLength) || self::matchesAnySecret($secret, $forbiddenSecrets)) {
            throw new RuntimeException($exceptionMessage);
        }
    }
}
