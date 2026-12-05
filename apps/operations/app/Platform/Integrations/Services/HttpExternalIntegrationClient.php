<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Services;

use App\Platform\Integrations\Contracts\ExternalIntegrationClientInterface;
use App\Platform\Integrations\Data\IntegrationOutboundRequest;
use App\Platform\Integrations\Data\IntegrationOutboundResponse;
use App\Platform\Integrations\Exceptions\IntegrationDisabledException;
use App\Platform\Integrations\Exceptions\IntegrationTransportException;
use App\Platform\Integrations\Support\HmacRequestSigner;
use App\Platform\Integrations\Support\IntegrationPeerRegistry;
use App\Platform\Integrations\Support\IntegrationUrlGuard;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use LogicException;
use Throwable;

final class HttpExternalIntegrationClient implements ExternalIntegrationClientInterface
{
    private const int MAX_RETRY_ATTEMPTS = 3;

    private const int RETRY_BASE_DELAY_MS = 100;

    /** @var list<int> */
    private const RETRYABLE_STATUS_CODES = [408, 429, 502, 503, 504];

    public function __construct(
        private readonly IntegrationPeerRegistry $registry,
        private readonly HmacRequestSigner $signer,
        private readonly IntegrationUrlGuard $urlGuard,
    ) {}

    public function send(IntegrationOutboundRequest $request): IntegrationOutboundResponse
    {
        if (DB::transactionLevel() > $this->maxAllowedTransactionLevel()) {
            throw new LogicException('External integration HTTP requests must occur outside database transactions.');
        }

        $peerConfig = $this->registry->get($request->peer);
        if (! $peerConfig->isOutboundActive()) {
            throw new IntegrationDisabledException($request->peer);
        }

        $this->registry->assertEnabledPeersConfigurationValid();

        $method = $request->normalizedMethod();
        $resolvedTarget = $this->urlGuard->validatePeerTarget($peerConfig, $request->path);

        $rawBody = '';
        if ($request->payload !== null) {
            $rawBody = json_encode($request->payload, JSON_THROW_ON_ERROR);
        }

        $correlationId = $this->resolveSafeCorrelationId($request->correlationId);
        $callerServiceName = strtolower(trim((string) config('integrations.caller_service_name', 'core2')));
        $canRetry = in_array($method, ['GET', 'HEAD'], true)
            || ($request->idempotencyKey !== null && Str::isUuid($request->idempotencyKey));
        $maxAttempts = $canRetry ? self::MAX_RETRY_ATTEMPTS : 1;

        $pathForLog = explode('?', $request->path, 2)[0];
        $startedAt = microtime(true);
        $attempt = 0;

        while ($attempt < $maxAttempts) {
            $attempt++;

            $signed = $this->signer->sign(
                serviceName: $callerServiceName,
                method: $method,
                path: $request->path,
                secret: $peerConfig->signingSecret,
                rawBody: $rawBody,
                query: $request->query,
                idempotencyKey: $request->idempotencyKey,
            );

            $url = $resolvedTarget['base_url'].$signed->canonicalTarget;

            $headers = [
                ...$request->headers,
                ...$signed->headers,
                'X-Request-Id' => $correlationId,
                'X-Correlation-Id' => $correlationId,
            ];

            if ($rawBody !== '') {
                $headers['Content-Type'] = 'application/json';
            }

            $curlOptions = $this->buildCurlOptions($resolvedTarget);

            try {
                $pending = Http::timeout($peerConfig->timeout)
                    ->connectTimeout($peerConfig->connectTimeout)
                    ->withoutRedirecting()
                    ->withHeaders($headers);

                if ($curlOptions !== []) {
                    $pending = $pending->withOptions(['curl' => $curlOptions]);
                }

                $sendOptions = $rawBody !== '' ? ['body' => $rawBody] : [];

                /** @var Response $response */
                $response = $pending->send($method, $url, $sendOptions);
            } catch (ConnectionException $exception) {
                $durationMs = (int) round((microtime(true) - $startedAt) * 1000);

                Log::warning('integration.outbound.transport_failed', [
                    'peer' => $request->peer->value,
                    'method' => $method,
                    'path' => $pathForLog,
                    'duration_ms' => $durationMs,
                    'correlation_id' => $correlationId,
                    'idempotency_key' => $request->idempotencyKey,
                    'attempt' => $attempt,
                    'failure_code' => 'connection_error',
                    'exception_class' => $exception::class,
                ]);

                if ($attempt < $maxAttempts) {
                    usleep(self::RETRY_BASE_DELAY_MS * $attempt * 1000);

                    continue;
                }

                throw new IntegrationTransportException(
                    peer: $request->peer,
                    failureCode: 'connection_error',
                    correlationId: $correlationId,
                    message: "Connection to integration peer [{$request->peer->value}] failed.",
                    previous: $exception,
                );
            } catch (Throwable $exception) {
                $durationMs = (int) round((microtime(true) - $startedAt) * 1000);

                Log::warning('integration.outbound.transport_failed', [
                    'peer' => $request->peer->value,
                    'method' => $method,
                    'path' => $pathForLog,
                    'duration_ms' => $durationMs,
                    'correlation_id' => $correlationId,
                    'idempotency_key' => $request->idempotencyKey,
                    'attempt' => $attempt,
                    'failure_code' => 'unexpected_transport_error',
                    'exception_class' => $exception::class,
                ]);

                throw new IntegrationTransportException(
                    peer: $request->peer,
                    failureCode: 'unexpected_transport_error',
                    correlationId: $correlationId,
                    message: "Unexpected transport failure calling integration peer [{$request->peer->value}].",
                    previous: $exception,
                );
            }

            $statusCode = $response->status();
            $durationMs = (int) round((microtime(true) - $startedAt) * 1000);

            if ($statusCode >= 300 && $statusCode < 400) {
                Log::warning('integration.outbound.redirect_blocked', [
                    'peer' => $request->peer->value,
                    'method' => $method,
                    'path' => $pathForLog,
                    'status_code' => $statusCode,
                    'duration_ms' => $durationMs,
                    'correlation_id' => $correlationId,
                    'idempotency_key' => $request->idempotencyKey,
                    'attempt' => $attempt,
                    'failure_code' => 'redirect_blocked',
                ]);

                throw new IntegrationTransportException(
                    peer: $request->peer,
                    failureCode: 'redirect_blocked',
                    correlationId: $correlationId,
                    message: "Integration peer [{$request->peer->value}] returned a redirect (HTTP {$statusCode}), which is blocked.",
                );
            }

            if ($attempt < $maxAttempts && in_array($statusCode, self::RETRYABLE_STATUS_CODES, true)) {
                Log::warning('integration.outbound.retrying', [
                    'peer' => $request->peer->value,
                    'method' => $method,
                    'path' => $pathForLog,
                    'status_code' => $statusCode,
                    'duration_ms' => $durationMs,
                    'correlation_id' => $correlationId,
                    'idempotency_key' => $request->idempotencyKey,
                    'attempt' => $attempt,
                    'failure_code' => 'http_'.$statusCode,
                ]);

                usleep(self::RETRY_BASE_DELAY_MS * $attempt * 1000);

                continue;
            }

            Log::info('integration.outbound.completed', [
                'peer' => $request->peer->value,
                'method' => $method,
                'path' => $pathForLog,
                'status_code' => $statusCode,
                'duration_ms' => $durationMs,
                'correlation_id' => $correlationId,
                'idempotency_key' => $request->idempotencyKey,
                'attempt' => $attempt,
            ]);

            $decodedJson = $response->json();

            /** @var array<string, list<string>> $responseHeaders */
            $responseHeaders = $response->headers();

            return new IntegrationOutboundResponse(
                status: $statusCode,
                body: $response->body(),
                json: is_array($decodedJson) ? $decodedJson : null,
                headers: $responseHeaders,
                correlationId: $correlationId,
                durationMs: $durationMs,
                attempts: $attempt,
            );
        }

        throw new IntegrationTransportException(
            peer: $request->peer,
            failureCode: 'retries_exhausted',
            correlationId: $correlationId,
            message: "Integration peer [{$request->peer->value}] exhausted retry attempts.",
        );
    }

    /**
     * @param  array{base_url: string, scheme: string, host: string, port: int, pinned_ip: ?string}  $resolvedTarget
     * @return array<int, mixed>
     */
    private function buildCurlOptions(array $resolvedTarget): array
    {
        $options = [];

        if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTPS')) {
            $protocols = CURLPROTO_HTTPS;
            if (app()->environment(['local', 'testing']) && defined('CURLPROTO_HTTP')) {
                $protocols |= CURLPROTO_HTTP;
            }
            $options[CURLOPT_PROTOCOLS] = $protocols;
        }

        if ($resolvedTarget['pinned_ip'] !== null && defined('CURLOPT_RESOLVE')) {
            $pinnedIp = $resolvedTarget['pinned_ip'];
            $formattedIp = str_contains($pinnedIp, ':') ? "[{$pinnedIp}]" : $pinnedIp;
            $options[CURLOPT_RESOLVE] = [
                sprintf('%s:%d:%s', $resolvedTarget['host'], $resolvedTarget['port'], $formattedIp),
            ];
        }

        return $options;
    }

    private function resolveSafeCorrelationId(?string $explicitCorrelationId): string
    {
        $candidates = [$explicitCorrelationId];

        if (app()->bound('request')) {
            $req = request();
            $candidates[] = $req->attributes->get('request_id');
            $candidates[] = $req->header('X-Correlation-Id');
            $candidates[] = $req->header('X-Request-Id');
        }

        foreach ($candidates as $candidate) {
            if (is_string($candidate) && preg_match('/^[A-Za-z0-9._:-]{1,64}$/', $candidate) === 1) {
                return $candidate;
            }
        }

        return (string) Str::uuid();
    }

    private function maxAllowedTransactionLevel(): int
    {
        if (app()->runningUnitTests() || class_exists('PHPUnit\\Framework\\TestCase', false)) {
            return 1;
        }

        return 0;
    }
}
