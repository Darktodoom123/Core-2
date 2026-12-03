<?php

return [
    'disk' => env('ATTACHMENTS_DISK', 'private'),
    'max_bytes' => 15 * 1024 * 1024,
    'max_count_per_owner' => 10,
    // Attachment retention follows the owning operational record (seven years).
    'retention_days' => 2555,
    'mime_extensions' => [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/heic' => 'heic',
        'image/heif' => 'heif',
        'image/heic-sequence' => 'heic',
        'image/heif-sequence' => 'heif',
        'application/pdf' => 'pdf',
    ],
];
