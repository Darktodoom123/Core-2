<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Testing;

use App\Platform\Integrations\Contracts\ExternalIntegrationClientInterface;
use App\Platform\Integrations\Data\IntegrationOutboundRequest;
use App\Platform\Integrations\Data\IntegrationOutboundResponse;
use Closure;
use Illuminate\Support\Str;

final class FakeExternalIntegrationClient implements ExternalIntegrationClientInterface
{
    /** @var list<IntegrationOutboundRequest> */
    private array $recorded = [];

    /** @var list<IntegrationOutboundResponse|Closure(IntegrationOutboundRequest): IntegrationOutboundResponse> */
    private array $queue = [];

    /** @var (Closure(IntegrationOutboundRequest): IntegrationOutboundResponse)|null */
    private ?Closure $handler = null;

    public function queueResponse(IntegrationOutboundResponse $response): self
    {
        $this->queue[] = $response;

        return $this;
    }

    /**
     * @param  Closure(IntegrationOutboundRequest): IntegrationOutboundResponse  $handler
     */
    public function respondUsing(Closure $handler): self
    {
        $this->handler = $handler;

        return $this;
    }

    public function send(IntegrationOutboundRequest $request): IntegrationOutboundResponse
    {
        $this->recorded[] = $request;

        if ($this->queue !== []) {
            $next = array_shift($this->queue);

            return $next instanceof Closure ? $next($request) : $next;
        }

        if ($this->handler !== null) {
            return ($this->handler)($request);
        }

        return new IntegrationOutboundResponse(
            status: 200,
            body: '{"status":"ok"}',
            json: ['status' => 'ok'],
            headers: ['Content-Type' => ['application/json']],
            correlationId: $request->correlationId ?? (string) Str::uuid(),
            durationMs: 1,
            attempts: 1,
        );
    }

    /**
     * @return list<IntegrationOutboundRequest>
     */
    public function recorded(): array
    {
        return $this->recorded;
    }

    public function reset(): void
    {
        $this->recorded = [];
        $this->queue = [];
        $this->handler = null;
    }
}
