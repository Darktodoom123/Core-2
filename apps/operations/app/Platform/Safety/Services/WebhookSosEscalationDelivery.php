<?php

namespace App\Platform\Safety\Services;

use App\Platform\Safety\Contracts\SosEscalationDelivery;
use App\Platform\Safety\Enums\SosDeliveryAttemptStatus;
use App\Platform\Safety\Models\SosDeliveryAttempt;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\Models\SosIncident;
use Carbon\CarbonInterface;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use LogicException;
use RuntimeException;
use Throwable;

final class WebhookSosEscalationDelivery implements SosEscalationDelivery
{
    private const CHANNEL = 'webhook';

    private const TARGET_TYPE = 'company_contact';

    private const MAX_CONNECT_TIMEOUT_SECONDS = 3.0;

    private const MIN_PRODUCTION_SECRET_LENGTH = 16;

    /** @var (callable(string): list<string>)|null */
    private readonly mixed $dnsResolver;

    /** @param (callable(string): list<string>)|null $dnsResolver */
    public function __construct(?callable $dnsResolver = null)
    {
        $this->dnsResolver = $dnsResolver;
    }

    public function deliver(SosIncident $incident): void
    {
        if (DB::transactionLevel() > $this->maxAllowedTransactionLevel()) {
            throw new LogicException('SOS escalation webhook delivery must occur outside database transactions.');
        }

        $contacts = SosEmergencyContact::query()
            ->active()
            ->reorder()
            ->orderBy('escalation_order')
            ->orderBy('id')
            ->get();

        if ($contacts->isEmpty()) {
            return;
        }

        $config = $this->resolveValidatedConfiguration($incident);
        if ($config === null) {
            $this->recordSkippedAttempts($incident, $contacts);

            return;
        }

        $incident->loadMissing('dispatchJob');
        $hasCoordinates = $incident->latitude !== null
            && $incident->longitude !== null
            && $incident->location_pruned_at === null;

        $retryableFailures = 0;

        foreach ($contacts as $contact) {
            $targetId = (string) $contact->id;
            $existing = SosDeliveryAttempt::query()
                ->where('sos_incident_id', $incident->id)
                ->where('channel', self::CHANNEL)
                ->where('target_type', self::TARGET_TYPE)
                ->where('target_id', $targetId)
                ->first();

            if ($existing !== null && $this->isDelivered($existing)) {
                continue;
            }

            $payload = [
                'incident_id' => $incident->id,
                'contact_id' => $contact->id,
                'contact_name' => $contact->name,
                'role_label' => $contact->role_label,
                'phone_e164' => $contact->phone_e164,
                'category' => $incident->category->value,
                'status' => $incident->status->value,
                'received_at' => $incident->received_at->toIso8601String(),
                'escalated_at' => $incident->escalated_at?->toIso8601String(),
                'dispatch_reference' => $incident->dispatchJob?->reference,
                'has_coordinates' => $hasCoordinates,
            ];

            $rawBody = json_encode($payload, JSON_THROW_ON_ERROR);
            $attemptedAt = now();
            $timestamp = (string) $attemptedAt->getTimestamp();
            $payloadDigest = hash('sha256', $rawBody);
            $signature = hash_hmac('sha256', $timestamp."\n".$payloadDigest, $config['secret']);
            $idempotencyKey = sprintf('sos-escalation:%s:%d', $incident->id, $contact->id);

            try {
                /** @var Response $response */
                $response = Http::timeout($config['timeout'])
                    ->connectTimeout($config['connect_timeout'])
                    ->withoutRedirecting()
                    ->withHeaders([
                        'Accept' => 'application/json',
                        'Content-Type' => 'application/json',
                        'X-Sos-Timestamp' => $timestamp,
                        'X-Sos-Payload-Digest' => $payloadDigest,
                        'X-Sos-Signature' => $signature,
                        'X-Idempotency-Key' => $idempotencyKey,
                    ])
                    ->withBody($rawBody, 'application/json')
                    ->post($config['url']);
            } catch (Throwable $e) {
                $retryableFailures++;
                $this->recordFailure($incident, $contact, $existing, 'transport_error', $attemptedAt);

                Log::warning('SOS escalation webhook delivery failed due to transport error.', [
                    'incident_id' => $incident->id,
                    'contact_id' => $contact->id,
                    'exception' => $e::class,
                    'failure_code' => 'transport_error',
                ]);

                continue;
            }

            if ($response->successful()) {
                SosDeliveryAttempt::query()->updateOrCreate(
                    [
                        'sos_incident_id' => $incident->id,
                        'channel' => self::CHANNEL,
                        'target_type' => self::TARGET_TYPE,
                        'target_id' => $targetId,
                    ],
                    [
                        'attempt_status' => SosDeliveryAttemptStatus::Delivered,
                        'provider_reference' => $this->extractProviderReference($response),
                        'failure_code' => null,
                        'attempted_at' => $attemptedAt,
                        'delivered_at' => $attemptedAt,
                        'retry_count' => $existing !== null ? $existing->retry_count : 0,
                    ],
                );

                continue;
            }

            $statusCode = $response->status();
            $failureCode = 'http_'.$statusCode;
            $this->recordFailure($incident, $contact, $existing, $failureCode, $attemptedAt);

            if ($this->isRetryableStatus($statusCode)) {
                $retryableFailures++;
            }

            Log::warning('SOS escalation webhook delivery failed with HTTP error.', [
                'incident_id' => $incident->id,
                'contact_id' => $contact->id,
                'status_code' => $statusCode,
                'failure_code' => $failureCode,
            ]);
        }

        if ($retryableFailures > 0) {
            throw new RuntimeException(sprintf(
                'SOS escalation webhook delivery encountered %d retryable failure(s) for incident %s.',
                $retryableFailures,
                $incident->id,
            ));
        }
    }

    /**
     * @return array{url: string, secret: string, timeout: float, connect_timeout: float}|null
     */
    private function resolveValidatedConfiguration(SosIncident $incident): ?array
    {
        $url = trim((string) config('sos.webhook_url', ''));
        $secret = trim((string) config('sos.webhook_secret', ''));
        $timeout = max(1.0, (float) config('sos.webhook_timeout_seconds', 5.0));
        $connectTimeout = max(1.0, min($timeout, self::MAX_CONNECT_TIMEOUT_SECONDS));

        if (! $this->isValidWebhookUrl($url)) {
            Log::warning('SOS escalation webhook URL is missing or invalid; skipping webhook delivery.', [
                'incident_id' => $incident->id,
                'reason' => 'invalid_webhook_url',
            ]);

            return null;
        }

        if ($secret === '') {
            Log::warning('SOS escalation webhook secret is missing; skipping webhook delivery.', [
                'incident_id' => $incident->id,
                'reason' => 'missing_webhook_secret',
            ]);

            return null;
        }

        if (app()->environment('production') && strlen($secret) < self::MIN_PRODUCTION_SECRET_LENGTH) {
            Log::warning('SOS escalation webhook secret does not meet production length requirements; skipping webhook delivery.', [
                'incident_id' => $incident->id,
                'reason' => 'insecure_webhook_secret',
            ]);

            return null;
        }

        return [
            'url' => $url,
            'secret' => $secret,
            'timeout' => $timeout,
            'connect_timeout' => $connectTimeout,
        ];
    }

    private function isValidWebhookUrl(string $url): bool
    {
        if ($url === '' || filter_var($url, FILTER_VALIDATE_URL) === false) {
            return false;
        }

        $parsed = parse_url($url);
        if (! is_array($parsed)) {
            return false;
        }

        if (isset($parsed['user']) || isset($parsed['pass'])) {
            return false;
        }

        $scheme = isset($parsed['scheme']) ? strtolower((string) $parsed['scheme']) : '';
        $rawHost = isset($parsed['host']) ? trim((string) $parsed['host']) : '';

        if ($rawHost === '') {
            return false;
        }

        $schemeAllowed = $scheme === 'https'
            || ($scheme === 'http' && app()->environment(['local', 'testing']));
        if (! $schemeAllowed) {
            return false;
        }

        $host = strtolower(rtrim(trim($rawHost, '[]'), '.'));
        if (! $this->isAllowedPublicHost($host)) {
            return false;
        }

        return true;
    }

    private function isAllowedPublicHost(string $host): bool
    {
        if (
            $host === ''
            || $host === 'localhost'
            || str_ends_with($host, '.localhost')
            || str_ends_with($host, '.local')
            || str_ends_with($host, '.internal')
        ) {
            return false;
        }

        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            return filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
        }

        if (! str_contains($host, '.')) {
            return false;
        }

        if ($this->dnsResolver === null && (app()->environment(['local', 'testing']) || app()->runningUnitTests())) {
            return true;
        }

        $resolvedIps = $this->resolveHostIps($host);
        if ($resolvedIps === []) {
            return false;
        }

        foreach ($resolvedIps as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                return false;
            }
        }

        return true;
    }

    /** @return list<string> */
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

    private function isRetryableStatus(int $statusCode): bool
    {
        return $statusCode === 408 || $statusCode === 429 || $statusCode >= 500;
    }

    /**
     * @param  Collection<int, SosEmergencyContact>  $contacts
     */
    private function recordSkippedAttempts(SosIncident $incident, Collection $contacts): void
    {
        foreach ($contacts as $contact) {
            SosDeliveryAttempt::query()->firstOrCreate(
                [
                    'sos_incident_id' => $incident->id,
                    'channel' => self::CHANNEL,
                    'target_type' => self::TARGET_TYPE,
                    'target_id' => (string) $contact->id,
                ],
                [
                    'attempt_status' => SosDeliveryAttemptStatus::Skipped,
                    'failure_code' => 'provider_not_configured',
                    'attempted_at' => now(),
                    'retry_count' => 0,
                ],
            );
        }
    }

    private function recordFailure(
        SosIncident $incident,
        SosEmergencyContact $contact,
        ?SosDeliveryAttempt $existing,
        string $failureCode,
        CarbonInterface $attemptedAt,
    ): void {
        $nextRetryCount = min(65535, ($existing !== null ? $existing->retry_count : 0) + 1);

        SosDeliveryAttempt::query()->updateOrCreate(
            [
                'sos_incident_id' => $incident->id,
                'channel' => self::CHANNEL,
                'target_type' => self::TARGET_TYPE,
                'target_id' => (string) $contact->id,
            ],
            [
                'attempt_status' => SosDeliveryAttemptStatus::Failed,
                'provider_reference' => null,
                'failure_code' => $failureCode,
                'attempted_at' => $attemptedAt,
                'delivered_at' => null,
                'retry_count' => $nextRetryCount,
            ],
        );
    }

    private function maxAllowedTransactionLevel(): int
    {
        if (app()->runningUnitTests() || class_exists('PHPUnit\\Framework\\TestCase', false)) {
            return 1;
        }

        return 0;
    }

    private function isDelivered(SosDeliveryAttempt $attempt): bool
    {
        $status = $attempt->getAttribute('attempt_status');

        return $status === SosDeliveryAttemptStatus::Delivered
            || $status === SosDeliveryAttemptStatus::Delivered->value;
    }

    private function extractProviderReference(Response $response): ?string
    {
        $candidates = [
            $response->json('reference'),
            $response->json('id'),
            $response->header('X-Request-Id'),
        ];

        foreach ($candidates as $candidate) {
            if (is_string($candidate) && preg_match('/^[A-Za-z0-9._:-]{1,160}$/', $candidate) === 1) {
                return $candidate;
            }
        }

        return null;
    }
}
