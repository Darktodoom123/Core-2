<?php

namespace App\Platform\Security\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Vite;
use Symfony\Component\HttpFoundation\Response;

final class EnforceSecurityHeaders
{
    private const string DEFAULT_PERMISSIONS_POLICY = 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=(), fullscreen=()';

    private const string DEFAULT_COOP = 'same-origin';

    private const string DEFAULT_CORP = 'same-origin';

    private const string CSP_REPORT_ENDPOINT_NAME = 'csp-endpoint';

    /**
     * Handle an incoming request and enforce robust security headers on the response.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $nonce = null;

        if ($this->isCspEnabled() && $this->shouldUseNonce()) {
            $nonce = Vite::useCspNonce();
        }

        /** @var Response $response */
        $response = $next($request);

        $this->stripInformationDisclosureHeaders($response);
        $this->applySecurityHeaders($request, $response, $nonce);

        return $response;
    }

    /**
     * Strip headers that leak server or framework information.
     */
    private function stripInformationDisclosureHeaders(Response $response): void
    {
        /** @var array<int, string> $stripHeaders */
        $stripHeaders = (array) config('security.strip_headers', ['X-Powered-By', 'Server']);

        foreach ($stripHeaders as $header) {
            $response->headers->remove($header);
            if (function_exists('header_remove')) {
                @header_remove($header);
            }
        }
    }

    /**
     * Apply hardened security headers to the response.
     */
    private function applySecurityHeaders(Request $request, Response $response, ?string $nonce): void
    {
        $xFrameOptions = (string) config('security.headers.x_frame_options', 'SAMEORIGIN');
        if ($xFrameOptions !== '') {
            $response->headers->set('X-Frame-Options', $xFrameOptions);
        }

        $xContentTypeOptions = (string) config('security.headers.x_content_type_options', 'nosniff');
        if ($xContentTypeOptions !== '') {
            $response->headers->set('X-Content-Type-Options', $xContentTypeOptions);
        }

        $referrerPolicy = (string) config('security.headers.referrer_policy', 'strict-origin-when-cross-origin');
        if ($referrerPolicy !== '') {
            $response->headers->set('Referrer-Policy', $referrerPolicy);
        }

        $permissionsPolicy = config('security.headers.permissions_policy', self::DEFAULT_PERMISSIONS_POLICY);
        if ($permissionsPolicy === null) {
            $permissionsPolicy = self::DEFAULT_PERMISSIONS_POLICY;
        }
        if (is_string($permissionsPolicy) && trim($permissionsPolicy) !== '') {
            $response->headers->set('Permissions-Policy', trim($permissionsPolicy));
        }

        $coop = config('security.headers.cross_origin_opener_policy', self::DEFAULT_COOP);
        if ($coop === null) {
            $coop = self::DEFAULT_COOP;
        }
        if (is_string($coop) && trim($coop) !== '') {
            $response->headers->set('Cross-Origin-Opener-Policy', trim($coop));
        }

        $corp = config('security.headers.cross_origin_resource_policy', self::DEFAULT_CORP);
        if ($corp === null) {
            $corp = self::DEFAULT_CORP;
        }
        if (is_string($corp) && trim($corp) !== '') {
            $response->headers->set('Cross-Origin-Resource-Policy', trim($corp));
        }

        if ($this->isCspEnabled()) {
            $customCsp = $this->customContentSecurityPolicy();
            $reportUrl = $customCsp === null ? $this->resolveCspReportEndpoint($request) : null;
            $csp = $customCsp ?? $this->buildContentSecurityPolicy($nonce, $reportUrl !== null);

            if ($csp !== '') {
                if ($reportUrl !== null) {
                    $this->appendReportingEndpoint($response, self::CSP_REPORT_ENDPOINT_NAME, $reportUrl);
                }

                $headerName = $this->isCspReportOnly()
                    ? 'Content-Security-Policy-Report-Only'
                    : 'Content-Security-Policy';
                $response->headers->set($headerName, $csp);
            }
        }

        if ($request->isSecure() && (bool) config('security.hsts.enabled', true)) {
            $maxAge = (int) config('security.hsts.max_age', 31536000);
            $hstsValue = "max-age={$maxAge}";

            if ((bool) config('security.hsts.include_subdomains', true)) {
                $hstsValue .= '; includeSubDomains';
            }

            if ((bool) config('security.hsts.preload', false)) {
                $hstsValue .= '; preload';
            }

            $response->headers->set('Strict-Transport-Security', $hstsValue);
        }

        if (
            ! $request->is('api/*')
            && $request->hasSession()
            && $request->user('web') !== null
            && ! $response->headers->hasCacheControlDirective('max-age')
            && ! $response->headers->hasCacheControlDirective('s-maxage')
            && ! $response->headers->hasCacheControlDirective('public')
            && ! $response->headers->hasCacheControlDirective('immutable')
        ) {
            $response->headers->set('Cache-Control', 'no-store, private');
        }
    }

    private function customContentSecurityPolicy(): ?string
    {
        $custom = config('security.headers.content_security_policy');

        return is_string($custom) && trim($custom) !== '' ? trim($custom) : null;
    }

    private function isCspEnabled(): bool
    {
        if ($this->customContentSecurityPolicy() !== null) {
            return true;
        }

        $configured = config('security.csp.enabled');
        if ($configured !== null) {
            return filter_var($configured, FILTER_VALIDATE_BOOLEAN);
        }

        return ! app()->environment(['local', 'testing']);
    }

    private function isCspReportOnly(): bool
    {
        return filter_var(config('security.csp_options.report_only', false), FILTER_VALIDATE_BOOLEAN);
    }

    private function isCspReportingEnabled(): bool
    {
        return filter_var(config('security.csp_options.reporting_enabled', true), FILTER_VALIDATE_BOOLEAN);
    }

    private function isTrustedTypesEnabled(): bool
    {
        return filter_var(config('security.csp_options.trusted_types_enabled', false), FILTER_VALIDATE_BOOLEAN);
    }

    private function shouldUseNonce(): bool
    {
        if ($this->customContentSecurityPolicy() !== null) {
            return false;
        }

        return (bool) config('security.csp_options.use_nonce', true);
    }

    /**
     * Build the Content-Security-Policy string.
     */
    private function buildContentSecurityPolicy(?string $nonce, bool $includeReportTo = false): string
    {
        $custom = $this->customContentSecurityPolicy();
        if ($custom !== null) {
            return $custom;
        }

        /** @var array<string, mixed> $rawDirectives */
        $rawDirectives = (array) config('security.csp', []);
        unset($rawDirectives['enabled']);

        if ($rawDirectives === []) {
            return '';
        }

        /** @var array<string, array<int, string>> $cspDirectives */
        $cspDirectives = [];
        foreach ($rawDirectives as $directive => $sources) {
            if (! is_array($sources)) {
                continue;
            }
            $cspDirectives[(string) $directive] = array_values(array_map('strval', $sources));
        }

        $isLocal = app()->environment('local');

        if (isset($cspDirectives['script-src'])) {
            if ($nonce !== null && $nonce !== '') {
                $cspDirectives['script-src'][] = "'nonce-{$nonce}'";
            }
            $cspDirectives['script-src'][] = "'report-sample'";
        }

        if ($this->isTrustedTypesEnabled()) {
            $cspDirectives['require-trusted-types-for'] = ["'script'"];
        }

        if ($includeReportTo) {
            $cspDirectives['report-to'] = [self::CSP_REPORT_ENDPOINT_NAME];
        }

        $this->appendConfiguredOrigins($cspDirectives, $isLocal);

        if ($isLocal) {
            $this->appendLocalDevelopmentOrigins($cspDirectives);
        } else {
            $this->hardenNonLocalDirectives($cspDirectives);
        }

        $directives = [];
        foreach ($cspDirectives as $directive => $sources) {
            $uniqueSources = array_values(array_unique(array_filter(
                $sources,
                static fn (string $source): bool => trim($source) !== '',
            )));

            if ($uniqueSources === []) {
                continue;
            }

            $directives[] = $directive.' '.implode(' ', $uniqueSources);
        }

        return implode('; ', $directives);
    }

    /**
     * Append explicit configured origins (APP_URL, Reverb, R2/S3, and map tile hosts).
     *
     * @param  array<string, array<int, string>>  $cspDirectives
     */
    private function appendConfiguredOrigins(array &$cspDirectives, bool $isLocal): void
    {
        $appUrl = config('app.url');
        $appOrigin = is_string($appUrl) ? $this->extractOrigin($appUrl, $isLocal) : null;
        if ($appOrigin !== null) {
            $this->addSource($cspDirectives, 'img-src', $appOrigin);
            $this->addSource($cspDirectives, 'connect-src', $appOrigin);
        }

        foreach ($this->resolveReverbOrigins($isLocal) as $reverbOrigin) {
            $this->addSource($cspDirectives, 'connect-src', $reverbOrigin);
        }

        foreach ($this->resolveStorageOrigins($isLocal) as $storageOrigin) {
            $this->addSource($cspDirectives, 'img-src', $storageOrigin);
            $this->addSource($cspDirectives, 'connect-src', $storageOrigin);
        }

        $mapStyleUrl = config('map.style_url') ?: config('security.csp_options.map_style_url');
        if (is_string($mapStyleUrl)) {
            $mapOrigin = $this->extractOrigin($mapStyleUrl, $isLocal);
            if ($mapOrigin !== null) {
                $this->addSource($cspDirectives, 'img-src', $mapOrigin);
                $this->addSource($cspDirectives, 'connect-src', $mapOrigin);
            }
        }

        foreach ((array) config('security.csp_options.extra_img_src', []) as $extraImg) {
            if (is_string($extraImg) && ($isLocal || ! $this->containsLocalHost($extraImg))) {
                $this->addSource($cspDirectives, 'img-src', trim($extraImg));
            }
        }

        foreach ((array) config('security.csp_options.extra_connect_src', []) as $extraConnect) {
            if (is_string($extraConnect) && ($isLocal || ! $this->containsLocalHost($extraConnect))) {
                $this->addSource($cspDirectives, 'connect-src', trim($extraConnect));
            }
        }
    }

    /**
     * Append local development and Vite HMR origins strictly when running locally.
     *
     * @param  array<string, array<int, string>>  $cspDirectives
     */
    private function appendLocalDevelopmentOrigins(array &$cspDirectives): void
    {
        foreach ((array) config('security.csp_options.local_origins', []) as $origin) {
            if (! is_string($origin) || trim($origin) === '') {
                continue;
            }
            foreach (['script-src', 'style-src', 'font-src', 'img-src', 'connect-src'] as $dir) {
                $this->addSource($cspDirectives, $dir, $origin);
            }
        }

        foreach ((array) config('security.csp_options.local_ws_origins', []) as $wsOrigin) {
            if (is_string($wsOrigin) && trim($wsOrigin) !== '') {
                $this->addSource($cspDirectives, 'connect-src', $wsOrigin);
            }
        }

        if (file_exists(public_path('hot'))) {
            $hotUrl = trim((string) @file_get_contents(public_path('hot')));
            if ($hotUrl !== '') {
                $wsHotUrl = preg_replace('/^http/', 'ws', $hotUrl);
                foreach (['script-src', 'style-src', 'font-src', 'connect-src'] as $dir) {
                    $this->addSource($cspDirectives, $dir, $hotUrl);
                }
                if (is_string($wsHotUrl)) {
                    $this->addSource($cspDirectives, 'connect-src', $wsHotUrl);
                }
            }
        }
    }

    /**
     * Strip unsafe script tokens and localhost origins outside the local environment.
     *
     * @param  array<string, array<int, string>>  $cspDirectives
     */
    private function hardenNonLocalDirectives(array &$cspDirectives): void
    {
        if (isset($cspDirectives['script-src'])) {
            $cspDirectives['script-src'] = array_values(array_filter(
                $cspDirectives['script-src'],
                static fn (string $source): bool => ! in_array($source, ["'unsafe-inline'", "'unsafe-eval'", 'https:', 'http:'], true),
            ));
        }

        foreach ($cspDirectives as $directive => $sources) {
            $cspDirectives[$directive] = array_values(array_filter(
                $sources,
                fn (string $source): bool => ! $this->containsLocalHost($source)
                    && ! in_array($source, ['http:', 'https:', 'ws:', 'wss:'], true),
            ));
        }
    }

    /**
     * Resolve explicit WebSocket/HTTP origins for Reverb browser connections.
     *
     * @return list<string>
     */
    private function resolveReverbOrigins(bool $isLocal): array
    {
        $origins = [];
        $appUrl = config('app.url');
        $appParsed = is_string($appUrl) ? parse_url($appUrl) : false;
        $appScheme = is_array($appParsed) && isset($appParsed['scheme']) ? strtolower((string) $appParsed['scheme']) : 'https';
        $appHost = is_array($appParsed) && isset($appParsed['host']) ? (string) $appParsed['host'] : null;
        $appPort = is_array($appParsed) && isset($appParsed['port']) ? (int) $appParsed['port'] : null;

        if ($appHost !== null && $appHost !== '' && ($isLocal || ! $this->isLocalHost($appHost))) {
            $appWsScheme = $appScheme === 'https' ? 'wss' : 'ws';
            $isDefaultAppPort = ($appWsScheme === 'wss' && $appPort === 443) || ($appWsScheme === 'ws' && $appPort === 80);
            $appPortSuffix = ($appPort !== null && $appPort > 0 && ! $isDefaultAppPort) ? ":{$appPort}" : '';
            $origins[] = "{$appWsScheme}://{$appHost}{$appPortSuffix}";
        }

        $configuredHost = config('services.reverb_client.host') ?: config('security.csp_options.reverb_host');
        if (is_string($configuredHost) && trim($configuredHost) !== '') {
            $host = trim($configuredHost);
            if ($isLocal || ! $this->isLocalHost($host)) {
                $configuredPort = config('services.reverb_client.port') ?: config('security.csp_options.reverb_port');
                $configuredScheme = config('services.reverb_client.scheme') ?: config('security.csp_options.reverb_scheme');

                $effectiveScheme = is_string($configuredScheme) && trim($configuredScheme) !== ''
                    ? strtolower(trim($configuredScheme))
                    : $appScheme;
                $wsScheme = $effectiveScheme === 'https' ? 'wss' : 'ws';
                $httpScheme = $effectiveScheme === 'https' ? 'https' : 'http';

                $portSuffix = '';
                if ((is_int($configuredPort) || is_string($configuredPort)) && (string) $configuredPort !== '') {
                    $portNum = (int) $configuredPort;
                    $isDefaultPort = ($wsScheme === 'wss' && $portNum === 443) || ($wsScheme === 'ws' && $portNum === 80);
                    if ($portNum > 0 && ! $isDefaultPort) {
                        $portSuffix = ":{$portNum}";
                    }
                }

                $origins[] = "{$wsScheme}://{$host}{$portSuffix}";
                $origins[] = "{$httpScheme}://{$host}{$portSuffix}";
            }
        }

        return array_values(array_unique($origins));
    }

    /**
     * Resolve explicit origins for configured object storage (R2 / S3) buckets and endpoints.
     *
     * @return list<string>
     */
    private function resolveStorageOrigins(bool $isLocal): array
    {
        $origins = [];
        $diskNames = ['r2', 'r2-public', 'r2-private', 's3'];

        foreach ($diskNames as $disk) {
            foreach (['url', 'endpoint'] as $key) {
                $value = config("filesystems.disks.{$disk}.{$key}");
                if (! is_string($value) || trim($value) === '') {
                    continue;
                }

                $origin = $this->extractOrigin($value, $isLocal);
                if ($origin !== null) {
                    $origins[] = $origin;
                }
            }
        }

        return array_values(array_unique($origins));
    }

    private function extractOrigin(string $url, bool $isLocal): ?string
    {
        $trimmed = trim($url);
        if ($trimmed === '') {
            return null;
        }

        $parsed = parse_url($trimmed);
        if (! is_array($parsed) || empty($parsed['scheme']) || empty($parsed['host'])) {
            return null;
        }

        $scheme = strtolower((string) $parsed['scheme']);
        if (! in_array($scheme, ['http', 'https', 'ws', 'wss'], true)) {
            return null;
        }

        $host = (string) $parsed['host'];
        if (! $isLocal && $this->isLocalHost($host)) {
            return null;
        }

        $origin = "{$scheme}://{$host}";
        if (isset($parsed['port'])) {
            $port = (int) $parsed['port'];
            $isDefault = (in_array($scheme, ['https', 'wss'], true) && $port === 443)
                || (in_array($scheme, ['http', 'ws'], true) && $port === 80);
            if (! $isDefault) {
                $origin .= ":{$port}";
            }
        }

        return $origin;
    }

    private function isLocalHost(string $host): bool
    {
        $normalized = strtolower(trim($host, "[] \t\n\r\0\x0B"));

        return in_array($normalized, ['localhost', '127.0.0.1', '::1'], true);
    }

    private function containsLocalHost(string $source): bool
    {
        $lower = strtolower($source);

        return str_contains($lower, 'localhost')
            || str_contains($lower, '127.0.0.1')
            || str_contains($lower, '[::1]');
    }

    /**
     * @param  array<string, array<int, string>>  $cspDirectives
     */
    private function addSource(array &$cspDirectives, string $directive, string $source): void
    {
        if (! isset($cspDirectives[$directive])) {
            return;
        }

        if (! in_array($source, $cspDirectives[$directive], true)) {
            $cspDirectives[$directive][] = $source;
        }
    }

    private function resolveCspReportEndpoint(Request $request): ?string
    {
        if (! $this->isCspReportingEnabled()) {
            return null;
        }

        $configured = config('security.csp_options.report_endpoint', '/security/csp-report');
        if (! is_string($configured)) {
            return null;
        }

        $endpoint = trim($configured);
        if ($endpoint === '' || preg_match('/[\r\n"\s\x00-\x1F\x7F]/', $endpoint) === 1) {
            return null;
        }

        if (str_starts_with($endpoint, '/')) {
            if (str_starts_with($endpoint, '//')) {
                return null;
            }

            $appUrl = config('app.url');
            $base = is_string($appUrl) ? rtrim(trim($appUrl), '/') : '';
            $parsedBase = $base !== '' ? parse_url($base) : false;

            if (
                ! is_array($parsedBase)
                || empty($parsedBase['scheme'])
                || empty($parsedBase['host'])
                || ! in_array(strtolower((string) $parsedBase['scheme']), ['http', 'https'], true)
                || preg_match('/[\r\n"\s\x00-\x1F\x7F]/', $base) === 1
            ) {
                $base = rtrim($request->getSchemeAndHttpHost(), '/');
            }

            return $base !== '' ? $base.$endpoint : null;
        }

        if (filter_var($endpoint, FILTER_VALIDATE_URL) === false) {
            return null;
        }

        $parsed = parse_url($endpoint);
        if (
            ! is_array($parsed)
            || empty($parsed['scheme'])
            || empty($parsed['host'])
            || strtolower((string) $parsed['scheme']) !== 'https'
        ) {
            return null;
        }

        return $endpoint;
    }

    private function appendReportingEndpoint(Response $response, string $name, string $url): void
    {
        $entry = sprintf('%s="%s"', $name, $url);
        $existing = $response->headers->get('Reporting-Endpoints');

        if (is_string($existing) && trim($existing) !== '') {
            $response->headers->set('Reporting-Endpoints', trim($existing).', '.$entry);

            return;
        }

        $response->headers->set('Reporting-Endpoints', $entry);
    }
}
