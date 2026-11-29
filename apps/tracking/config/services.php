<?php

return [
    'tracking' => [
        'secret' => env('TRACKING_SERVICE_SECRET', ''),
        'allowed_services' => array_values(array_filter(explode(',', (string) env('TRACKING_ALLOWED_SERVICES', 'operations')))),
        'stream_key' => env('TRACKING_STREAM_KEY', 'telemetry.gps.v1'),
        'stream_group' => env('TRACKING_STREAM_GROUP', 'tracking-ingest-workers'),
        'dlq_stream_key' => env('TRACKING_DLQ_STREAM_KEY', 'telemetry.gps.dlq'),
        'stream_maxlen' => (int) env('TRACKING_STREAM_MAXLEN', 100000),
        'internal_rate_limit' => (int) env('TRACKING_INTERNAL_RATE_LIMIT', 1500),
        'readiness_rate_limit' => (int) env('TRACKING_READINESS_RATE_LIMIT', 60),
    ],
];
