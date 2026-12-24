<?php

namespace App\Platform\Attachments\Actions;

use App\Platform\Attachments\Data\StagedAttachment;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Attachments\Services\AttachmentFilePolicy;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Storage\Contracts\StorageFallbackServiceInterface;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use InvalidArgumentException;

final class UploadAttachmentAction
{
    public function __construct(private readonly StorageFallbackServiceInterface $storageFallback) {}

    public function execute(
        User $uploader,
        Model $owner,
        UploadedFile $file,
        string $kind = 'document',
        ?CarbonInterface $retentionUntil = null
    ): Attachment {
        $retentionUntil ??= now()->addDays((int) config('attachments.retention_days'));

        [$mimeType, $extension] = $this->validateFile($file);

        Gate::forUser($uploader)->authorize('uploadTo', [Attachment::class, $owner]);

        $staged = $this->stageValidatedFile($file, $mimeType, $extension);

        try {
            return DB::transaction(fn (): Attachment => $this->persistStaged(
                $uploader,
                $owner,
                $staged,
                $kind,
                $retentionUntil,
            ));
        } catch (\Throwable $exception) {
            // Failure compensation: remove uploaded file from external storage if database persistence fails.
            $this->cleanupStaged($staged);

            throw $exception;
        }
    }

    /**
     * Validate and store an uploaded file in private storage strictly outside any
     * database transaction. Callers MUST either persist it via `persistStaged()`
     * inside a transaction or remove it via `cleanupStaged()` on failure.
     */
    public function stageFile(UploadedFile $file): StagedAttachment
    {
        [$mimeType, $extension] = $this->validateFile($file);

        return $this->stageValidatedFile($file, $mimeType, $extension);
    }

    /**
     * Authorize, lock the owner row, enforce attachment limits, and insert the
     * Attachment and upload AuditEvent for a previously staged file.
     *
     * Designed to run inside the caller's database transaction.
     */
    public function persistStaged(
        User $uploader,
        Model $owner,
        StagedAttachment $staged,
        string $kind = 'document',
        ?CarbonInterface $retentionUntil = null,
    ): Attachment {
        $retentionUntil ??= now()->addDays((int) config('attachments.retention_days'));

        Gate::forUser($uploader)->authorize('uploadTo', [Attachment::class, $owner]);

        $requestId = request()->header('X-Request-ID');
        if (! is_string($requestId) || ! Str::isUuid($requestId)) {
            $requestId = (string) Str::uuid();
        }

        // Serialize uploads per owner by locking its concrete row. PostgreSQL
        // does not permit FOR UPDATE on an aggregate COUNT query, and locking
        // only existing attachments would leave the zero-attachment case open.
        $owner->newQuery()->whereKey($owner->getKey())->lockForUpdate()->firstOrFail();

        $existingCount = Attachment::query()
            ->where('owner_type', $owner->getMorphClass())
            ->where('owner_id', $owner->getKey())
            ->count();

        if ($existingCount >= (int) config('attachments.max_count_per_owner')) {
            throw new InvalidArgumentException('Maximum attachment limit reached for this item.');
        }

        $attachment = Attachment::query()->create([
            'owner_type' => $owner->getMorphClass(),
            'owner_id' => $owner->getKey(),
            'uploaded_by' => $uploader->id,
            'kind' => $kind,
            'disk' => $staged->disk,
            'path' => $staged->path,
            'original_filename' => $staged->originalFilename,
            'mime_type' => $staged->mimeType,
            'size_bytes' => $staged->sizeBytes,
            'checksum_sha256' => $staged->checksumSha256,
            'retention_until' => $retentionUntil,
        ]);

        AuditEvent::query()->create([
            'actor_id' => $uploader->id,
            'subject_type' => $attachment->getMorphClass(),
            'subject_id' => $attachment->id,
            'action' => 'attachment.uploaded',
            'after' => [
                'owner_type' => $owner->getMorphClass(),
                'owner_id' => $owner->getKey(),
                'original_filename' => $attachment->original_filename,
                'mime_type' => $staged->mimeType,
                'size_bytes' => $attachment->size_bytes,
                'checksum_sha256' => $staged->checksumSha256,
            ],
            'request_id' => $requestId,
            'ip_address' => request()->ip(),
            'occurred_at' => now(),
        ]);

        return $attachment;
    }

    /**
     * Compensating cleanup for a staged file whose database transaction failed.
     */
    public function cleanupStaged(StagedAttachment $staged): void
    {
        try {
            if (Storage::disk($staged->disk)->exists($staged->path)) {
                Storage::disk($staged->disk)->delete($staged->path);
            }
        } catch (\Throwable $exception) {
            report($exception);
        }
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function validateFile(UploadedFile $file): array
    {
        $mimeType = AttachmentFilePolicy::validate($file);
        $extension = config("attachments.mime_extensions.{$mimeType}");
        if (! is_string($extension)) {
            throw new InvalidArgumentException('Unsupported file MIME type. Only JPEG, PNG, WebP, HEIC/HEIF, and PDF are allowed.');
        }

        return [$mimeType, $extension];
    }

    private function stageValidatedFile(UploadedFile $file, string $mimeType, string $extension): StagedAttachment
    {
        $sizeBytes = (int) $file->getSize();
        $disk = $this->storageFallback->resolveProtectedDisk((string) config('attachments.disk'));

        $realPath = $file->getRealPath();
        $checksum = is_string($realPath) && $realPath !== '' ? hash_file('sha256', $realPath) : false;
        if (! is_string($checksum)) {
            throw new \RuntimeException('Unable to compute attachment checksum.');
        }

        $relativeDir = sprintf('attachments/%s/%s', date('Y'), date('m'));
        $filename = sprintf('%s.%s', (string) Str::uuid(), $extension);
        $path = sprintf('%s/%s', $relativeDir, $filename);
        $originalFilename = str_replace(["\0", '/', '\\'], '_', $file->getClientOriginalName());

        // Perform external storage I/O outside database transaction to prevent long-lived row locks on network I/O.
        $storedPath = Storage::disk($disk)->putFileAs($relativeDir, $file, $filename);
        if ($storedPath !== $path) {
            if (is_string($storedPath) && Storage::disk($disk)->exists($storedPath)) {
                Storage::disk($disk)->delete($storedPath);
            }
            throw new \RuntimeException('Unable to store attachment in private storage.');
        }

        return new StagedAttachment(
            disk: $disk,
            path: $path,
            originalFilename: $originalFilename,
            mimeType: $mimeType,
            sizeBytes: $sizeBytes,
            checksumSha256: $checksum,
        );
    }
}
