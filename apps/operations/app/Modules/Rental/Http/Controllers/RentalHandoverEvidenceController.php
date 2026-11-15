<?php

namespace App\Modules\Rental\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Rental\Models\RentalHandoverEvidence;
use App\Modules\Rental\Support\HandoverEvidenceMedia;
use App\Platform\Storage\Contracts\StorageFallbackServiceInterface;
use finfo;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class RentalHandoverEvidenceController extends Controller
{
    public function __construct(
        private readonly StorageFallbackServiceInterface $storageFallback,
    ) {}

    public function signature(RentalHandoverEvidence $rentalHandoverEvidence): StreamedResponse
    {
        Gate::authorize('view', $rentalHandoverEvidence);

        $path = $rentalHandoverEvidence->signature_path;
        if (! is_string($path) || $path === '') {
            abort(404, 'Signature evidence not found.');
        }

        return $this->servePrivateFile($path, null, 'signature');
    }

    public function photo(RentalHandoverEvidence $rentalHandoverEvidence, int $photoIndex): StreamedResponse
    {
        Gate::authorize('view', $rentalHandoverEvidence);

        $photos = is_array($rentalHandoverEvidence->photos) ? array_values($rentalHandoverEvidence->photos) : [];
        if (! array_key_exists($photoIndex, $photos)) {
            abort(404, 'Handover photo not found.');
        }

        $photo = $photos[$photoIndex];
        $path = is_array($photo) ? ($photo['file_path'] ?? $photo['path'] ?? null) : $photo;
        $preferredDisk = is_array($photo) ? ($photo['storage_disk'] ?? $photo['disk'] ?? null) : null;

        if (! is_string($path) || $path === '') {
            abort(404, 'Handover photo not found.');
        }

        return $this->servePrivateFile($path, is_string($preferredDisk) ? $preferredDisk : null, "photo_{$photoIndex}");
    }

    private function servePrivateFile(string $path, ?string $preferredDisk, string $fallbackBasename): StreamedResponse
    {
        $disk = $this->resolveStoredPrivateDisk($path, $preferredDisk);
        if ($disk === null) {
            abort(404, 'Handover evidence file not found on storage.');
        }

        $contents = Storage::disk($disk)->get($path);
        if (! is_string($contents)) {
            abort(404, 'Handover evidence file could not be read.');
        }

        $detectedMime = strtolower((string) (new finfo(FILEINFO_MIME_TYPE))->buffer($contents));
        if ($detectedMime === '') {
            $detectedMime = 'application/octet-stream';
        }

        $isSafeImage = in_array($detectedMime, HandoverEvidenceMedia::SAFE_INLINE_IMAGE_MIME_TYPES, true);
        $disposition = $isSafeImage ? 'inline' : 'attachment';
        $filename = basename($path) ?: $fallbackBasename;

        return Storage::disk($disk)->response(
            $path,
            $filename,
            [
                'Content-Type' => $detectedMime,
                'X-Content-Type-Options' => 'nosniff',
            ],
            $disposition,
        );
    }

    private function resolveStoredPrivateDisk(string $path, ?string $preferredDisk): ?string
    {
        $protectedDisk = $this->storageFallback->resolveProtectedDisk((string) config('attachments.disk', 'private'));
        $candidates = array_values(array_unique(array_filter([
            $preferredDisk,
            $protectedDisk,
            'private',
            'local',
        ])));

        foreach ($candidates as $disk) {
            if ($this->isPublicDisk($disk)) {
                continue;
            }

            if (! $this->storageFallback->isConfigured($disk)) {
                continue;
            }

            if (Storage::disk($disk)->exists($path)) {
                return $disk;
            }
        }

        return null;
    }

    private function isPublicDisk(string $disk): bool
    {
        if (in_array($disk, ['public', 'r2', 'r2-public'], true)) {
            return true;
        }

        return config("filesystems.disks.{$disk}.visibility") === 'public';
    }
}
