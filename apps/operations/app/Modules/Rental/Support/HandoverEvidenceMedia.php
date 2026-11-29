<?php

namespace App\Modules\Rental\Support;

use finfo;
use Illuminate\Validation\ValidationException;

final class HandoverEvidenceMedia
{
    public const int DEFAULT_MAX_BYTES = 15 * 1024 * 1024;

    /** @var array<string, string> */
    public const array ALLOWED_MIME_TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    /** @var list<string> */
    public const array SAFE_INLINE_IMAGE_MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/heic',
        'image/heif',
    ];

    public static function maxBytes(): int
    {
        return max(1, (int) config('attachments.max_bytes', self::DEFAULT_MAX_BYTES));
    }

    /**
     * @return array{binary: string, mime_type: string, extension: string, size_bytes: int}
     */
    public static function validateAndDecode(string $base64Data, int $maxBytes, string $field): array
    {
        $trimmed = trim($base64Data);
        if ($trimmed === '') {
            throw ValidationException::withMessages([
                $field => 'The image payload cannot be empty.',
            ]);
        }

        $payload = $trimmed;
        if (str_starts_with(strtolower($trimmed), 'data:') || str_contains($trimmed, ';base64,')) {
            if (preg_match('/^data:([a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+);base64,(.+)$/is', $trimmed, $matches) !== 1) {
                throw ValidationException::withMessages([
                    $field => 'The image payload must be a valid base64 data URI.',
                ]);
            }

            $declaredMime = strtolower($matches[1]);
            if (! array_key_exists($declaredMime, self::ALLOWED_MIME_TYPES)) {
                throw ValidationException::withMessages([
                    $field => 'Unsupported image format. Only JPEG, PNG, and WebP images are allowed.',
                ]);
            }

            $payload = $matches[2];
        }

        $cleanPayload = preg_replace('/\s+/', '', $payload) ?? '';
        if ($cleanPayload === '') {
            throw ValidationException::withMessages([
                $field => 'The image payload cannot be empty.',
            ]);
        }

        $maxEncodedLength = (int) (ceil($maxBytes / 3) * 4) + 16;
        if (strlen($cleanPayload) > $maxEncodedLength) {
            throw ValidationException::withMessages([
                $field => sprintf('The image exceeds the maximum allowed size of %d MiB.', (int) ceil($maxBytes / (1024 * 1024))),
            ]);
        }

        $binary = base64_decode($cleanPayload, true);
        if ($binary === false || $binary === '') {
            throw ValidationException::withMessages([
                $field => 'The image payload is not valid base64 data.',
            ]);
        }

        $sizeBytes = strlen($binary);
        if ($sizeBytes > $maxBytes) {
            throw ValidationException::withMessages([
                $field => sprintf('The image exceeds the maximum allowed size of %d MiB.', (int) ceil($maxBytes / (1024 * 1024))),
            ]);
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $detectedMime = strtolower((string) $finfo->buffer($binary));

        if (! array_key_exists($detectedMime, self::ALLOWED_MIME_TYPES)) {
            throw ValidationException::withMessages([
                $field => 'Unsupported image MIME type. Only JPEG, PNG, and WebP images are allowed.',
            ]);
        }

        return [
            'binary' => $binary,
            'mime_type' => $detectedMime,
            'extension' => self::ALLOWED_MIME_TYPES[$detectedMime],
            'size_bytes' => $sizeBytes,
        ];
    }
}
