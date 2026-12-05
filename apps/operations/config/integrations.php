<?php

return [
    /*
    |--------------------------------------------------------------------------
    | External Sibling System Integration Registry
    |--------------------------------------------------------------------------
    |
    | Provider-agnostic transport, HMAC-SHA256 signing, rate limiting, and peer
    | enablement defaults for connecting Alibaton sibling systems (Core 1,
    | Core 3, Core 4, Core HR, and Workforce Management). All peers default to
    | disabled until cross-team contracts (Docs/srs/open-issues.md C2) are
    | finalized and staging handshakes pass.
    |
    */

    'caller_service_name' => strtolower(trim((string) env('INTEGRATIONS_CALLER_SERVICE_NAME', 'core2'))),
    'fake' => (bool) env('INTEGRATIONS_FAKE', false),
    'tolerance_seconds' => max(30, min(900, (int) env('INTEGRATIONS_SIGNATURE_TOLERANCE_SECONDS', 300))),
    'max_payload_bytes' => max(4096, min(1048576, (int) env('INTEGRATIONS_MAX_PAYLOAD_BYTES', 262144))),
    'default_rate_limit_per_minute' => max(1, (int) env('INTEGRATIONS_RATE_LIMIT_PER_MINUTE', 120)),
    'ingress_ip_rate_limit_per_minute' => max(10, (int) env('INTEGRATIONS_INGRESS_IP_RATE_LIMIT_PER_MINUTE', 300)),
    'failed_auth_rate_limit_per_minute' => max(1, (int) env('INTEGRATIONS_FAILED_AUTH_RATE_LIMIT_PER_MINUTE', 30)),
    'unauthenticated_rate_limit_per_minute' => max(1, (int) env('INTEGRATIONS_UNAUTHENTICATED_RATE_LIMIT_PER_MINUTE', 30)),
    'default_timeout' => max(1.0, min(30.0, (float) env('INTEGRATIONS_DEFAULT_TIMEOUT', 5.0))),
    'default_connect_timeout' => max(1.0, min(10.0, (float) env('INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT', 3.0))),
    'idempotency_ttl_days' => max(1, min(90, (int) env('INTEGRATIONS_IDEMPOTENCY_TTL_DAYS', 14))),

    'peers' => [
        'core1' => [
            'label' => 'Core 1',
            'enabled' => (bool) env('INTEGRATION_CORE1_ENABLED', false),
            'inbound_enabled' => (bool) env('INTEGRATION_CORE1_INBOUND_ENABLED', true),
            'outbound_enabled' => (bool) env('INTEGRATION_CORE1_OUTBOUND_ENABLED', true),
            'base_url' => rtrim(trim((string) env('INTEGRATION_CORE1_BASE_URL', '')), '/'),
            'allow_private_network' => (bool) env('INTEGRATION_CORE1_ALLOW_PRIVATE_NETWORK', false),
            'signing_secret' => (string) env('INTEGRATION_CORE1_SIGNING_SECRET', ''),
            'previous_signing_secret' => (string) env('INTEGRATION_CORE1_PREVIOUS_SIGNING_SECRET', ''),
            'previous_signing_secret_expires_at' => trim((string) env('INTEGRATION_CORE1_PREVIOUS_SIGNING_SECRET_EXPIRES_AT', '')),
            'timeout' => max(1.0, min(30.0, (float) env('INTEGRATION_CORE1_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_TIMEOUT', 5.0)))),
            'connect_timeout' => max(1.0, min(10.0, (float) env('INTEGRATION_CORE1_CONNECT_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT', 3.0)))),
            'rate_limit_per_minute' => max(1, (int) env('INTEGRATION_CORE1_RATE_LIMIT', (int) env('INTEGRATIONS_RATE_LIMIT_PER_MINUTE', 120))),
            'allowed_scopes' => array_values(array_filter(
                array_map('trim', explode(',', (string) env('INTEGRATION_CORE1_ALLOWED_SCOPES', 'ping'))),
                static fn (string $scope): bool => $scope !== '' && $scope !== '*',
            )),
        ],

        'core3' => [
            'label' => 'Core 3',
            'enabled' => (bool) env('INTEGRATION_CORE3_ENABLED', false),
            'inbound_enabled' => (bool) env('INTEGRATION_CORE3_INBOUND_ENABLED', true),
            'outbound_enabled' => (bool) env('INTEGRATION_CORE3_OUTBOUND_ENABLED', true),
            'base_url' => rtrim(trim((string) env('INTEGRATION_CORE3_BASE_URL', '')), '/'),
            'allow_private_network' => (bool) env('INTEGRATION_CORE3_ALLOW_PRIVATE_NETWORK', false),
            'signing_secret' => (string) env('INTEGRATION_CORE3_SIGNING_SECRET', ''),
            'previous_signing_secret' => (string) env('INTEGRATION_CORE3_PREVIOUS_SIGNING_SECRET', ''),
            'previous_signing_secret_expires_at' => trim((string) env('INTEGRATION_CORE3_PREVIOUS_SIGNING_SECRET_EXPIRES_AT', '')),
            'timeout' => max(1.0, min(30.0, (float) env('INTEGRATION_CORE3_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_TIMEOUT', 5.0)))),
            'connect_timeout' => max(1.0, min(10.0, (float) env('INTEGRATION_CORE3_CONNECT_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT', 3.0)))),
            'rate_limit_per_minute' => max(1, (int) env('INTEGRATION_CORE3_RATE_LIMIT', (int) env('INTEGRATIONS_RATE_LIMIT_PER_MINUTE', 120))),
            'allowed_scopes' => array_values(array_filter(
                array_map('trim', explode(',', (string) env('INTEGRATION_CORE3_ALLOWED_SCOPES', 'ping'))),
                static fn (string $scope): bool => $scope !== '' && $scope !== '*',
            )),
        ],

        'core4' => [
            'label' => 'Core 4',
            'enabled' => (bool) env('INTEGRATION_CORE4_ENABLED', false),
            'inbound_enabled' => (bool) env('INTEGRATION_CORE4_INBOUND_ENABLED', true),
            'outbound_enabled' => (bool) env('INTEGRATION_CORE4_OUTBOUND_ENABLED', true),
            'base_url' => rtrim(trim((string) env('INTEGRATION_CORE4_BASE_URL', '')), '/'),
            'allow_private_network' => (bool) env('INTEGRATION_CORE4_ALLOW_PRIVATE_NETWORK', false),
            'signing_secret' => (string) env('INTEGRATION_CORE4_SIGNING_SECRET', ''),
            'previous_signing_secret' => (string) env('INTEGRATION_CORE4_PREVIOUS_SIGNING_SECRET', ''),
            'previous_signing_secret_expires_at' => trim((string) env('INTEGRATION_CORE4_PREVIOUS_SIGNING_SECRET_EXPIRES_AT', '')),
            'timeout' => max(1.0, min(30.0, (float) env('INTEGRATION_CORE4_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_TIMEOUT', 5.0)))),
            'connect_timeout' => max(1.0, min(10.0, (float) env('INTEGRATION_CORE4_CONNECT_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT', 3.0)))),
            'rate_limit_per_minute' => max(1, (int) env('INTEGRATION_CORE4_RATE_LIMIT', (int) env('INTEGRATIONS_RATE_LIMIT_PER_MINUTE', 120))),
            'allowed_scopes' => array_values(array_filter(
                array_map('trim', explode(',', (string) env('INTEGRATION_CORE4_ALLOWED_SCOPES', 'ping'))),
                static fn (string $scope): bool => $scope !== '' && $scope !== '*',
            )),
        ],

        'core_hr' => [
            'label' => 'Core HR',
            'enabled' => (bool) env('INTEGRATION_CORE_HR_ENABLED', false),
            'inbound_enabled' => (bool) env('INTEGRATION_CORE_HR_INBOUND_ENABLED', true),
            'outbound_enabled' => (bool) env('INTEGRATION_CORE_HR_OUTBOUND_ENABLED', true),
            'base_url' => rtrim(trim((string) env('INTEGRATION_CORE_HR_BASE_URL', '')), '/'),
            'allow_private_network' => (bool) env('INTEGRATION_CORE_HR_ALLOW_PRIVATE_NETWORK', false),
            'signing_secret' => (string) env('INTEGRATION_CORE_HR_SIGNING_SECRET', ''),
            'previous_signing_secret' => (string) env('INTEGRATION_CORE_HR_PREVIOUS_SIGNING_SECRET', ''),
            'previous_signing_secret_expires_at' => trim((string) env('INTEGRATION_CORE_HR_PREVIOUS_SIGNING_SECRET_EXPIRES_AT', '')),
            'timeout' => max(1.0, min(30.0, (float) env('INTEGRATION_CORE_HR_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_TIMEOUT', 5.0)))),
            'connect_timeout' => max(1.0, min(10.0, (float) env('INTEGRATION_CORE_HR_CONNECT_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT', 3.0)))),
            'rate_limit_per_minute' => max(1, (int) env('INTEGRATION_CORE_HR_RATE_LIMIT', (int) env('INTEGRATIONS_RATE_LIMIT_PER_MINUTE', 120))),
            'allowed_scopes' => array_values(array_filter(
                array_map('trim', explode(',', (string) env('INTEGRATION_CORE_HR_ALLOWED_SCOPES', 'ping'))),
                static fn (string $scope): bool => $scope !== '' && $scope !== '*',
            )),
        ],

        'wfm' => [
            'label' => 'Workforce Management',
            'enabled' => (bool) env('INTEGRATION_WFM_ENABLED', false),
            'inbound_enabled' => (bool) env('INTEGRATION_WFM_INBOUND_ENABLED', true),
            'outbound_enabled' => (bool) env('INTEGRATION_WFM_OUTBOUND_ENABLED', true),
            'base_url' => rtrim(trim((string) env('INTEGRATION_WFM_BASE_URL', '')), '/'),
            'allow_private_network' => (bool) env('INTEGRATION_WFM_ALLOW_PRIVATE_NETWORK', false),
            'signing_secret' => (string) env('INTEGRATION_WFM_SIGNING_SECRET', ''),
            'previous_signing_secret' => (string) env('INTEGRATION_WFM_PREVIOUS_SIGNING_SECRET', ''),
            'previous_signing_secret_expires_at' => trim((string) env('INTEGRATION_WFM_PREVIOUS_SIGNING_SECRET_EXPIRES_AT', '')),
            'timeout' => max(1.0, min(30.0, (float) env('INTEGRATION_WFM_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_TIMEOUT', 5.0)))),
            'connect_timeout' => max(1.0, min(10.0, (float) env('INTEGRATION_WFM_CONNECT_TIMEOUT', (float) env('INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT', 3.0)))),
            'rate_limit_per_minute' => max(1, (int) env('INTEGRATION_WFM_RATE_LIMIT', (int) env('INTEGRATIONS_RATE_LIMIT_PER_MINUTE', 120))),
            'allowed_scopes' => array_values(array_filter(
                array_map('trim', explode(',', (string) env('INTEGRATION_WFM_ALLOWED_SCOPES', 'ping'))),
                static fn (string $scope): bool => $scope !== '' && $scope !== '*',
            )),
        ],
    ],
];
