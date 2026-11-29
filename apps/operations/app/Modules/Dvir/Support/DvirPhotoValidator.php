<?php

namespace App\Modules\Dvir\Support;

use finfo;
use Illuminate\Validation\ValidationException;

final class DvirPhotoValidator
{
    /**
     * Allowed image MIME types and canonical storage extensions for DVIR walkaround photos.
     *
     * @var array<string, string>
     */
    private const array ALLOWED_MIME_EXTENSIONS = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/heic' => 'heic',
        'image/heif' => 'heif',
        'image/heic-sequence' => 'heic',
        'image/heif-sequence' => 'heif',
    ];

    public static function maxBytes(): int
    {
        return (int) config('attachments.max_bytes', 15 * 1024 * 1024);
    }

    /**
     * Validate, decode, and inspect binary image data from a DVIR photo item.
     *
     * @param  array<string, mixed>  $photoItem
     * @return array{binary: string, mime_type: string, extension: string, file_size_bytes: int, file_name: string}
     *
     * @throws ValidationException
     */
    public static function decodeAndValidate(array $photoItem, int $index = 0): array
    {
        $rawBase64 = $photoItem['base64'] ?? null;
        if (! is_string($rawBase64) || trim($rawBase64) === '') {
            throw ValidationException::withMessages([
                "photos.{$index}.base64" => 'Each DVIR photo must include valid base64-encoded image data.',
            ]);
        }

        $payload = trim($rawBase64);
        if (preg_match('/^data:[^;]+;base64,(.+)$/s', $payload, $matches) === 1) {
            $payload = $matches[1];
        }

        // Quick upper-bound check before allocating decoded bytes (~4/3 base64 expansion).
        $maxBytes = self::maxBytes();
        $compactPayload = preg_replace('/\s+/', '', $payload);
        if (! is_string($compactPayload) || $compactPayload === '') {
            throw ValidationException::withMessages([
                "photos.{$index}.base64" => 'DVIR photo base64 payload is empty.',
            ]);
        }

        $estimatedDecodedBytes = (int) floor((strlen($compactPayload) * 3) / 4);
        if ($estimatedDecodedBytes > $maxBytes + 4) {
            throw ValidationException::withMessages([
                "photos.{$index}.base64" => sprintf('DVIR photo exceeds the %d MiB maximum size.', (int) floor($maxBytes / (1024 * 1024))),
            ]);
        }

        $binary = base64_decode($compactPayload, true);
        if ($binary === false || $binary === '') {
            throw ValidationException::withMessages([
                "photos.{$index}.base64" => 'DVIR photo must be valid base64-encoded binary data.',
            ]);
        }

        $decodedSize = strlen($binary);
        if ($decodedSize > $maxBytes) {
            throw ValidationException::withMessages([
                "photos.{$index}.base64" => sprintf('DVIR photo exceeds the %d MiB maximum size.', (int) floor($maxBytes / (1024 * 1024))),
            ]);
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $detectedMime = strtolower((string) $finfo->buffer($binary));
        $extension = self::ALLOWED_MIME_EXTENSIONS[$detectedMime] ?? null;

        if ($extension === null) {
            throw ValidationException::withMessages([
                "photos.{$index}.base64" => 'Unsupported DVIR photo file type. Allowed image types: JPEG, PNG, WEBP, HEIC, HEIF.',
            ]);
        }

        $angle = is_string($photoItem['angle'] ?? null) ? $photoItem['angle'] : 'photo';
        $sanitizedFileName = self::sanitizeFileName(
            is_string($photoItem['file_name'] ?? null) ? $photoItem['file_name'] : null,
            $angle,
            $extension,
        );

        return [
            'binary' => $binary,
            'mime_type' => $detectedMime,
            'extension' => $extension,
            'file_size_bytes' => $decodedSize,
            'file_name' => $sanitizedFileName,
        ];
    }

    public static function sanitizeFileName(?string $rawName, string $angle, string $extension): string
    {
        $fallback = "{$angle}_".bin2hex(random_bytes(4)).".{$extension}";
        if ($rawName === null || trim($rawName) === '') {
            return $fallback;
        }

        $normalized = str_replace(["\0", '\\'], ['', '/'], trim($rawName));
        $base = basename($normalized);
        $cleaned = preg_replace('/[^A-Za-z0-9._-]+/', '_', $base);
        $cleaned = is_string($cleaned) ? ltrim($cleaned, '._-') : '';

        if ($cleaned === '' || $cleaned === '.' || $cleaned === '..') {
            return $fallback;
        }

        if (strlen($cleaned) > 120) {
            $cleaned = substr($cleaned, 0, 120);
        }

        return $cleaned;
    }

    public static function isAllowedMime(string $mimeType): bool
    {
        return array_key_exists(strtolower($mimeType), self::ALLOWED_MIME_EXTENSIONS);
    }
}
