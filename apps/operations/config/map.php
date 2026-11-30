<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Public Browser Map Configuration
    |--------------------------------------------------------------------------
    |
    | Rendered into <meta name="map-*"> tags at runtime so a single prebuilt
    | Operations OCI image works across local Compose, staging, and HostForge.
    | MAP_* variables take precedence over legacy VITE_MAP_* fallbacks.
    |
    | Security boundary: stadia_api_key must NEVER fall back to server-side
    | STADIA_MAPS_API_KEY (used by config/services.php for geocoding).
    |
    */

    'provider' => trim((string) env('MAP_PROVIDER', '')) ?: (trim((string) env('VITE_MAP_PROVIDER', '')) ?: null),
    'plan' => trim((string) env('MAP_PLAN', '')) ?: (trim((string) env('VITE_MAP_PLAN', '')) ?: null),
    'use_case' => ($mapUseCase = trim((string) env('MAP_USE_CASE', '')) ?: trim((string) env('VITE_MAP_USE_CASE', ''))) !== ''
        ? strtolower($mapUseCase)
        : null,
    'style_url' => trim((string) env('MAP_STYLE_URL', '')) ?: (trim((string) env('VITE_MAP_STYLE_URL', '')) ?: null),
    'attribution' => trim((string) env('MAP_ATTRIBUTION', '')) ?: (trim((string) env('VITE_MAP_ATTRIBUTION', '')) ?: null),
    'stadia_api_key' => trim((string) env('MAP_STADIA_API_KEY', '')) ?: (trim((string) env('VITE_STADIA_MAPS_API_KEY', '')) ?: null),
];
