<?php

namespace App\Platform\Attachments\Data;

final readonly class StagedAttachment
{
    public function __construct(
        public string $disk,
        public string $path,
        public string $originalFilename,
        public string $mimeType,
        public int $sizeBytes,
        public string $checksumSha256,
    ) {}
}
