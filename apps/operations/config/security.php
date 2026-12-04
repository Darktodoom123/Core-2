<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Security HTTP Response Headers
    |--------------------------------------------------------------------------
    |
    | These HTTP headers are enforced on application responses to mitigate
    | cross-site scripting (XSS), clickjacking, MIME-type sniffing, and
    | unauthorized cross-origin information leakage.
    |
    */

    'headers' => [
        'x_frame_options' => env('SECURITY_HEADER_X_FRAME_OPTIONS', 'SAMEORIGIN'),
        'x_content_type_options' => env('SECURITY_HEADER_X_CONTENT_TYPE_OPTIONS', 'nosniff'),
        'referrer_policy' => env('SECURITY_HEADER_REFERRER_POLICY', 'strict-origin-when-cross-origin'),
        'permissions_policy' => env(
            'SECURITY_HEADER_PERMISSIONS_POLICY',
            'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=(), fullscreen=()',
        ),
        'cross_origin_opener_policy' => env('SECURITY_HEADER_COOP', 'same-origin'),
        'cross_origin_resource_policy' => env('SECURITY_HEADER_CORP', 'same-origin'),
        'content_security_policy' => env('SECURITY_HEADER_CSP', null),
    ],

    /*
    |--------------------------------------------------------------------------
    | Content-Security-Policy Directives
    |--------------------------------------------------------------------------
    |
    | Structured CSP directives. When 'enabled' is null, EnforceSecurityHeaders
    | enables CSP automatically outside local and testing environments (i.e.
    | enabled by default in production and staging). Localhost origins are
    | appended only in the local environment.
    |
    | style-src retains 'unsafe-inline' because Inertia progress styling,
    | MapLibre GL inline marker/control positioning, and Motion animations
    | apply inline style attributes and dynamically injected stylesheets.
    |
    */

    'csp' => [
        'enabled' => env('SECURITY_HEADER_CSP_ENABLED', null),
        'default-src' => ["'self'"],
        'script-src' => [
            "'self'",
        ],
        'style-src' => [
            "'self'",
            "'unsafe-inline'",
            'https://fonts.bunny.net',
            'https://fonts.googleapis.com',
        ],
        'font-src' => [
            "'self'",
            'data:',
            'https://fonts.bunny.net',
            'https://fonts.gstatic.com',
        ],
        'img-src' => [
            "'self'",
            'data:',
            'blob:',
            'https://*.stadiamaps.com',
            'https://tiles.stadiamaps.com',
            'https://*.tile.openstreetmap.org',
            'https://openmaptiles.org',
        ],
        'connect-src' => [
            "'self'",
            'data:',
            'blob:',
            'https://*.stadiamaps.com',
            'https://tiles.stadiamaps.com',
            'https://openmaptiles.org',
            'https://api.open-meteo.com',
        ],
        'worker-src' => ["'self'", 'blob:'],
        'media-src' => ["'self'", 'data:', 'blob:'],
        'object-src' => ["'none'"],
        'frame-src' => ["'self'"],
        'frame-ancestors' => ["'self'"],
        'base-uri' => ["'self'"],
        'form-action' => ["'self'"],
    ],

    /*
    |--------------------------------------------------------------------------
    | Dynamic CSP Origin Options
    |--------------------------------------------------------------------------
    |
    | Runtime configuration used by EnforceSecurityHeaders to add explicit
    | configured origins (APP_URL, Reverb client, R2/S3, custom map styles)
    | and local-only Vite/dev origins without wildcard schemes.
    |
    */

    'csp_options' => [
        'use_nonce' => env('SECURITY_HEADER_CSP_USE_NONCE', true),
        'report_only' => (bool) env('SECURITY_HEADER_CSP_REPORT_ONLY', false),
        'reporting_enabled' => env('SECURITY_HEADER_CSP_REPORTING_ENABLED', true),
        'report_endpoint' => env('SECURITY_HEADER_CSP_REPORT_ENDPOINT', '/security/csp-report'),
        'trusted_types_enabled' => (bool) env('SECURITY_HEADER_CSP_TRUSTED_TYPES', false),
        'local_origins' => [
            'http://localhost:*',
            'http://127.0.0.1:*',
            'http://[::1]:*',
        ],
        'local_ws_origins' => [
            'ws://localhost:*',
            'ws://127.0.0.1:*',
            'ws://[::1]:*',
        ],
        'map_style_url' => env('MAP_STYLE_URL') ?: env('VITE_MAP_STYLE_URL'),
        'reverb_host' => env('VITE_REVERB_HOST'),
        'reverb_port' => env('VITE_REVERB_PORT'),
        'reverb_scheme' => env('VITE_REVERB_SCHEME'),
        'extra_connect_src' => array_values(array_filter(array_map('trim', explode(',', (string) env('SECURITY_CSP_CONNECT_SRC', ''))))),
        'extra_img_src' => array_values(array_filter(array_map('trim', explode(',', (string) env('SECURITY_CSP_IMG_SRC', ''))))),
    ],

    /*
    |--------------------------------------------------------------------------
    | Headers to Strip / Remove
    |--------------------------------------------------------------------------
    |
    | Headers that leak server technologies, frameworks, or versions.
    |
    */

    'strip_headers' => [
        'X-Powered-By',
        'Server',
    ],

    /*
    |--------------------------------------------------------------------------
    | Strict Transport Security (HSTS)
    |--------------------------------------------------------------------------
    |
    | When enabled and request is served over HTTPS, this header instructs
    | browsers to only communicate over HTTPS.
    |
    */

    'hsts' => [
        'enabled' => env('SECURITY_HEADER_HSTS_ENABLED', true),
        'max_age' => (int) env('SECURITY_HEADER_HSTS_MAX_AGE', 31536000),
        'include_subdomains' => env('SECURITY_HEADER_HSTS_SUBDOMAINS', true),
        'preload' => env('SECURITY_HEADER_HSTS_PRELOAD', false),
    ],

];
