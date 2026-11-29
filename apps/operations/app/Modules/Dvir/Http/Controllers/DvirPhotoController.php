<?php

namespace App\Modules\Dvir\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dvir\Models\DvirInspectionPhoto;
use App\Modules\Dvir\Support\DvirPhotoValidator;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DvirPhotoController extends Controller
{
    public function show(DvirInspectionPhoto $photo): StreamedResponse
    {
        Gate::authorize('viewPhoto', $photo);

        $disk = $photo->storage_disk ?: 'private';
        $filePath = $photo->file_path;

        if ($filePath === '' || str_contains($filePath, '..') || ! Storage::disk($disk)->exists($filePath)) {
            abort(404, 'DVIR photo not found.');
        }

        $isSafeImageMime = DvirPhotoValidator::isAllowedMime((string) $photo->mime_type);
        $contentType = $isSafeImageMime ? (string) $photo->mime_type : 'application/octet-stream';
        $safeName = DvirPhotoValidator::sanitizeFileName($photo->file_name, $photo->angle ?: 'photo', 'jpg');

        $headers = [
            'Content-Type' => $contentType,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, max-age=300',
        ];

        if (! $isSafeImageMime) {
            return Storage::disk($disk)->download($filePath, $safeName, $headers);
        }

        return Storage::disk($disk)->response($filePath, $safeName, $headers);
    }
}
