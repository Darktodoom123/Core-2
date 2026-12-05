<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Support;

use App\Platform\Integrations\Data\IntegrationPeerConfig;
use App\Platform\Integrations\Exceptions\IntegrationMisconfiguredException;

final class IntegrationUrlGuard
{
    /** @var list<string> */
    private const BLOCKED_METADATA_HOSTS = [
        'metadata.google.internal',
        'metadata.goog',
        'instance-data',
        'metadata',
    ];

    /** @var (callable(string): list<string>)|null */
    private readonly mixed $dnsResolver;

    /**
     * @param  (callable(string): list<string>)|null  $dnsResolver
     */
    public function __construct(?callable $dnsResolver = null)
    {
        $this->dnsResolver = $dnsResolver;
    }

    /**
     * Validate a peer base URL + relative path against SSRF hazards and resolve a pinned IP when DNS runs.
     *
     * @return array{base_url: string, scheme: string, host: string, port: int, pinned_ip: ?string}
     */
    public function validatePeerTarget(IntegrationPeerConfig $peerConfig, string $relativePath): array
    {
        $this->assertSafeRelativePath($peerConfig, $relativePath);

        $baseUrl = rtrim(trim($peerConfig->baseUrl), '/');
        if ($baseUrl === '' || filter_var($baseUrl, FILTER_VALIDATE_URL) === false) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'invalid_base_url',
                message: "Integration peer [{$peerConfig->peer->value}] base URL is missing or invalid.",
            );
        }

        $parsed = parse_url($baseUrl);
        if (! is_array($parsed)) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'invalid_base_url',
                message: "Integration peer [{$peerConfig->peer->value}] base URL could not be parsed.",
            );
        }

        if (
            isset($parsed['user'])
            || isset($parsed['pass'])
            || (isset($parsed['path']) && $parsed['path'] !== '')
            || isset($parsed['query'])
            || isset($parsed['fragment'])
        ) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'unsafe_base_url',
                message: "Integration peer [{$peerConfig->peer->value}] base URL must be a bare origin without credentials, paths, query strings, or fragments.",
            );
        }

        $scheme = strtolower((string) ($parsed['scheme'] ?? ''));
        $allowHttp = app()->environment(['local', 'testing']);
        if ($scheme !== 'https' && ! ($allowHttp && $scheme === 'http')) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'insecure_scheme',
                message: "Integration peer [{$peerConfig->peer->value}] base URL must use HTTPS.",
            );
        }

        $rawHost = trim((string) ($parsed['host'] ?? ''));
        if ($rawHost === '') {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'invalid_base_url',
                message: "Integration peer [{$peerConfig->peer->value}] base URL has no host.",
            );
        }

        $host = strtolower(rtrim(trim($rawHost, '[]'), '.'));
        $port = isset($parsed['port']) ? (int) $parsed['port'] : ($scheme === 'https' ? 443 : 80);
        if ($port < 1) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'invalid_port',
                message: "Integration peer [{$peerConfig->peer->value}] base URL port is invalid.",
            );
        }

        if (in_array($host, self::BLOCKED_METADATA_HOSTS, true)) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'blocked_metadata_host',
                message: "Integration peer [{$peerConfig->peer->value}] targets a blocked metadata host.",
            );
        }

        // Literal IP address
        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            $this->assertAllowedIp($peerConfig, $host);

            return [
                'base_url' => $baseUrl,
                'scheme' => $scheme,
                'host' => $host,
                'port' => $port,
                'pinned_ip' => null,
            ];
        }

        // Reject numeric/octal/hex shorthand IPv4 hostnames (e.g. 0177.0.0.1, 127.1, 0x7f000001)
        // which filter_var(..., FILTER_VALIDATE_IP) does not classify as standard IP literals.
        $hostLabels = explode('.', $host);
        $lastLabel = $hostLabels[count($hostLabels) - 1];
        if (preg_match('/^(?:[0-9]+|0x[0-9a-f]+)$/i', $lastLabel) === 1) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'invalid_base_url',
                message: "Integration peer [{$peerConfig->peer->value}] base URL uses a non-standard numeric host representation.",
            );
        }

        if (! $peerConfig->allowPrivateNetwork) {
            if (
                $host === 'localhost'
                || str_ends_with($host, '.localhost')
                || str_ends_with($host, '.local')
                || str_ends_with($host, '.internal')
                || ! str_contains($host, '.')
            ) {
                throw new IntegrationMisconfiguredException(
                    peer: $peerConfig->peer,
                    reasonCode: 'blocked_private_host',
                    message: "Integration peer [{$peerConfig->peer->value}] host is not allowed without allow_private_network.",
                );
            }
        }

        $shouldResolveDns = $this->dnsResolver !== null || ! app()->environment(['local', 'testing']);
        if (! $shouldResolveDns) {
            return [
                'base_url' => $baseUrl,
                'scheme' => $scheme,
                'host' => $host,
                'port' => $port,
                'pinned_ip' => null,
            ];
        }

        $resolvedIps = $this->resolveHostIps($host);
        if ($resolvedIps === []) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'dns_resolution_failed',
                message: "Integration peer [{$peerConfig->peer->value}] host failed DNS resolution.",
            );
        }

        foreach ($resolvedIps as $ip) {
            $this->assertAllowedIp($peerConfig, $ip);
        }

        return [
            'base_url' => $baseUrl,
            'scheme' => $scheme,
            'host' => $host,
            'port' => $port,
            'pinned_ip' => $resolvedIps[0],
        ];
    }

    private function assertSafeRelativePath(IntegrationPeerConfig $peerConfig, string $relativePath): void
    {
        if (
            $relativePath === ''
            || ! str_starts_with($relativePath, '/')
            || str_contains($relativePath, '://')
            || str_contains($relativePath, '//')
            || str_contains($relativePath, '\\')
            || str_contains($relativePath, '@')
            || str_contains($relativePath, '#')
            || preg_match('/[\x00-\x20\x7F]/', $relativePath) === 1
            || preg_match('/%2f|%5c|%00/i', $relativePath) === 1
        ) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'unsafe_request_path',
                message: "Integration peer [{$peerConfig->peer->value}] relative request path is invalid.",
            );
        }

        $pathOnly = explode('?', $relativePath, 2)[0];
        foreach (explode('/', ltrim($pathOnly, '/')) as $segment) {
            $decoded = rawurldecode($segment);
            if ($decoded === '.' || $decoded === '..' || str_contains($decoded, '/') || str_contains($decoded, '\\')) {
                throw new IntegrationMisconfiguredException(
                    peer: $peerConfig->peer,
                    reasonCode: 'unsafe_request_path',
                    message: "Integration peer [{$peerConfig->peer->value}] relative request path contains traversal segments.",
                );
            }
        }
    }

    private function assertAllowedIp(IntegrationPeerConfig $peerConfig, string $ip): void
    {
        $unwrappedIpv4 = $this->unwrapIpv6MappedIpv4($ip);
        $effectiveIp = $unwrappedIpv4 ?? $ip;

        // Cloud metadata & link-local ranges are ALWAYS blocked, even with allow_private_network = true.
        if ($this->isCloudMetadataOrLinkLocal($effectiveIp)) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'blocked_metadata_ip',
                message: "Integration peer [{$peerConfig->peer->value}] resolves to a blocked metadata or link-local IP address.",
            );
        }

        if ($peerConfig->allowPrivateNetwork) {
            return;
        }

        if ($this->isCgnatIpv4($effectiveIp)) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'blocked_private_ip',
                message: "Integration peer [{$peerConfig->peer->value}] resolves to a blocked CGNAT IP address.",
            );
        }

        $isPublic = filter_var(
            $effectiveIp,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE,
        ) !== false;

        if (! $isPublic) {
            throw new IntegrationMisconfiguredException(
                peer: $peerConfig->peer,
                reasonCode: 'blocked_private_ip',
                message: "Integration peer [{$peerConfig->peer->value}] resolves to a private or reserved IP address.",
            );
        }
    }

    private function unwrapIpv6MappedIpv4(string $ip): ?string
    {
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) === false) {
            return null;
        }

        $packed = @inet_pton($ip);
        if (! is_string($packed) || strlen($packed) !== 16) {
            return null;
        }

        // ::ffff:0:0/96 has 10 zero bytes followed by 0xff 0xff
        if (substr($packed, 0, 12) !== "\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\xff\xff") {
            return null;
        }

        $ipv4 = @inet_ntop(substr($packed, 12, 4));

        return is_string($ipv4) ? $ipv4 : null;
    }

    private function isCloudMetadataOrLinkLocal(string $ip): bool
    {
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false) {
            $long = ip2long($ip);
            if ($long === false) {
                return true;
            }

            // 169.254.0.0/16 (link-local & cloud IMDS 169.254.169.254)
            return ($long & 0xFFFF0000) === 0xA9FE0000;
        }

        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false) {
            $packed = @inet_pton($ip);
            if (! is_string($packed) || strlen($packed) !== 16) {
                return true;
            }

            // fe80::/10 link-local
            $firstByte = ord($packed[0]);
            $secondByte = ord($packed[1]);
            if ($firstByte === 0xFE && ($secondByte & 0xC0) === 0x80) {
                return true;
            }

            // AWS IPv6 IMDS fd00:ec2::254
            $awsImds = @inet_pton('fd00:ec2::254');
            if (is_string($awsImds) && hash_equals($awsImds, $packed)) {
                return true;
            }
        }

        return false;
    }

    private function isCgnatIpv4(string $ip): bool
    {
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) === false) {
            return false;
        }

        $long = ip2long($ip);
        if ($long === false) {
            return true;
        }

        // RFC 6598 Shared Address Space: 100.64.0.0/10
        return ($long & 0xFFC00000) === 0x64400000;
    }

    /**
     * @return list<string>
     */
    private function resolveHostIps(string $host): array
    {
        if ($this->dnsResolver !== null) {
            return ($this->dnsResolver)($host);
        }

        $ips = [];
        $records = @dns_get_record($host, DNS_A | DNS_AAAA);
        if (is_array($records)) {
            foreach ($records as $record) {
                if (isset($record['ip']) && is_string($record['ip'])) {
                    $ips[] = $record['ip'];
                }
                if (isset($record['ipv6']) && is_string($record['ipv6'])) {
                    $ips[] = $record['ipv6'];
                }
            }
        }

        if ($ips === []) {
            $ipv4 = @gethostbynamel($host);
            if (is_array($ipv4)) {
                foreach ($ipv4 as $ip) {
                    $ips[] = $ip;
                }
            }
        }

        return array_values(array_unique($ips));
    }
}
