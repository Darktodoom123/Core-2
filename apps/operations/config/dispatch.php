<?php

return [
    // V2 commands are available to explicit adapters while legacy adapters remain unchanged.
    'v2_commands_enabled' => (bool) env('DISPATCH_V2_COMMANDS_ENABLED', true),
    'phase3_commands_enabled' => (bool) env('DISPATCH_V2_PHASE3_COMMANDS_ENABLED', true),
    'legacy_path_enabled' => (bool) env('DISPATCH_V2_LEGACY_PATH_ENABLED', true),

    // Phase 6 Rollout & Telemetry Configuration
    'telemetry_enabled' => (bool) env('DISPATCH_V2_TELEMETRY_ENABLED', true),
    'rollout_cohorts' => array_filter(explode(',', (string) env('DISPATCH_V2_ROLLOUT_COHORTS', 'operations'))),
    'sunset_date' => env('DISPATCH_V1_SUNSET_DATE', '2027-02-14'),
    'sunset_timestamp' => (int) env('DISPATCH_V1_SUNSET_TIMESTAMP', 1755129600),
    'legacy_grace_period_days' => (int) env('DISPATCH_V1_GRACE_PERIOD_DAYS', 90),

    // Transactional Outbox Delivery Pipeline
    'outbox' => [
        'driver' => env('DISPATCH_OUTBOX_DRIVER', 'event'),
        'stream_key' => env('DISPATCH_OUTBOX_STREAM_KEY', 'dispatch.events.v1'),
        'stream_maxlen' => max(1000, (int) env('DISPATCH_OUTBOX_STREAM_MAXLEN', 100000)),
        'signing_secret' => env('DISPATCH_OUTBOX_SIGNING_SECRET', env('TRACKING_SERVICE_SECRET', '')),
        'max_attempts' => max(1, (int) env('DISPATCH_OUTBOX_MAX_ATTEMPTS', 5)),
        'batch_size' => max(1, (int) env('DISPATCH_OUTBOX_BATCH_SIZE', 100)),
        'processing_lease_seconds' => max(30, (int) env('DISPATCH_OUTBOX_PROCESSING_LEASE_SECONDS', 300)),
    ],
];
