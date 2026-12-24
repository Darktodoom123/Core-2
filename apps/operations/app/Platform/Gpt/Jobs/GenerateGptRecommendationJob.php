<?php

namespace App\Platform\Gpt\Jobs;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Actions\SetGptCircuitBreaker;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BlockerAdviceFormatter;
use App\Platform\Gpt\Services\BlockerResolutionContextBuilder;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Gpt\Services\DispatchAdviceQualityGate;
use App\Platform\Gpt\Services\DispatchAdvisoryNeed;
use App\Platform\Gpt\Services\GptRecommendationTransition;
use App\Platform\Gpt\Services\OpenAiClientWrapper;
use App\Platform\Gpt\Services\ProposedResourceResolver;
use App\Platform\Gpt\Services\RecordGptOperationalMetric;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Throwable;

final class GenerateGptRecommendationJob implements ShouldQueue
{
    use InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 2;

    /** @var list<int> */
    public array $backoff = [10, 30];

    public int $timeout = 120;

    /** Carries only the id: the worker rebuilds the context from current records. */
    public function __construct(
        public int $recommendationId,
        public bool $automatic = false,
    ) {
        $this->queue = 'ai';
        $this->onQueue('ai');
    }

    public function handle(
        OpenAiClientWrapper $openAi,
        RecordAuditEvent $audit,
        ?GptRecommendationTransition $transitions = null,
        ?RecordGptOperationalMetric $metrics = null,
    ): void {
        $transitions ??= app(GptRecommendationTransition::class);
        $metrics ??= app(RecordGptOperationalMetric::class);

        $claimed = $transitions->compareAndSet(
            $this->recommendationId,
            GptRecommendationStatus::Draft,
            GptRecommendationStatus::Processing,
        );

        if (! $claimed && $this->job !== null && $this->attempts() > 1) {
            $claimed = DB::transaction(function (): bool {
                $locked = GptRecommendation::query()->lockForUpdate()->find($this->recommendationId);
                if (! $locked instanceof GptRecommendation || $locked->status !== GptRecommendationStatus::Processing) {
                    return false;
                }

                return GptRecommendation::query()
                    ->whereKey($locked->id)
                    ->where('status', GptRecommendationStatus::Processing->value)
                    ->update(['updated_at' => now()]) === 1;
            });
        }

        if (! $claimed) {
            return;
        }

        try {
            $recommendation = GptRecommendation::query()->find($this->recommendationId);
            if (! $recommendation instanceof GptRecommendation) {
                return;
            }

            $isBlockerAdvice = $recommendation->purpose === 'dispatch_blocker_resolution';
            if (SetGptCircuitBreaker::isPaused()) {
                $this->markFailed($transitions, $recommendation, 'AI advice is paused by a System Administrator. Request a fresh suggestion after it resumes.');

                return;
            }
            $contextData = $this->currentContext($recommendation);
            if ($contextData === null) {
                $this->markFailed($transitions, $recommendation, 'Suggestion was not prepared because dispatch context or access changed. Request a fresh suggestion when ready.');

                return;
            }
            $context = $contextData['context'];

            $startedAt = microtime(true);
            $result = $openAi->withModel($recommendation->model)->generateRecommendation($context);
            $latencyMs = (int) round((microtime(true) - $startedAt) * 1000);

            if (! $this->dispatchIsUnchanged($recommendation, $contextData)) {
                $this->recordFailure($transitions, $metrics, $recommendation, $result, $latencyMs, 'Dispatch resources changed while advice was generated. Request a fresh suggestion.');

                return;
            }

            if ($result['success'] && ! $isBlockerAdvice) {
                $result['recommendation'] = $this->verifiedSuggestion($recommendation, $result['recommendation'] ?? [], $context);
                $result['success'] = $result['recommendation'] !== null;
            }

            if ($result['success']) {
                $recPayload = $result['recommendation'] ?? [];
                if ($isBlockerAdvice) {
                    $recPayload = app(BlockerAdviceFormatter::class)->build($context, $recPayload['options'] ?? []);
                }
                $recPayload['job_version'] = $context['job']['version'];
                $updated = $transitions->compareAndSet(
                    $recommendation->id,
                    GptRecommendationStatus::Processing,
                    GptRecommendationStatus::PendingReview,
                    [
                        'context_hash' => $contextData['context_hash'],
                        'automation_hash' => $contextData['automation_hash'],
                        'input_references' => $contextData['input_references'],
                        'recommendation' => $recPayload,
                        'conflicts' => $recPayload['conflicts'] ?? [],
                        'response_summary' => $result['response_summary'],
                        'usage' => $result['usage'],
                        'cost_usd' => $result['cost_usd'],
                        'expires_at' => now()->addMinutes(15),
                        'generated_at' => now(),
                        'latency_ms' => $latencyMs,
                        'error_message' => null,
                    ],
                );

                if (! $updated) {
                    return;
                }

                $this->recordMetric($metrics, $recommendation, 'generated', [
                    'status' => GptRecommendationStatus::PendingReview->value,
                    'usage' => $result['usage'],
                    'cost_usd' => $result['cost_usd'],
                    'latency_ms' => $latencyMs,
                ]);

                $recommendation->refresh();

                $requestedBy = $recommendation->requestedBy;
                if ($requestedBy !== null && $recommendation->subject !== null) {
                    $audit->handle(
                        $requestedBy,
                        $recommendation->subject,
                        'gpt.recommendation_generated',
                        null,
                        [
                            'recommendation_id' => $recommendation->id,
                            'purpose' => $recommendation->purpose,
                            'model' => $recommendation->model,
                            'cost_usd' => $result['cost_usd'],
                            'expires_at' => $recommendation->expires_at instanceof CarbonInterface ? $recommendation->expires_at->toIso8601String() : null,
                        ]
                    );
                }
            } else {
                $this->recordFailure($transitions, $metrics, $recommendation, $result, $latencyMs, $result['is_timeout'] ? 'GPT generation timed out. Please retry.' : 'GPT generation failed. Please retry.');
            }
        } catch (Throwable $e) {
            if ($this->job === null || $this->attempts() >= $this->tries) {
                $transitions->compareAndSet(
                    $this->recommendationId,
                    GptRecommendationStatus::Processing,
                    GptRecommendationStatus::Failed,
                    ['error_message' => 'GPT generation failed. Retry to create a fresh recommendation.'],
                );
            }

            throw $e;
        }
    }

    private function markFailed(GptRecommendationTransition $transitions, GptRecommendation $recommendation, string $message): void
    {
        $transitions->compareAndSet($recommendation->id, GptRecommendationStatus::Processing, GptRecommendationStatus::Failed, ['error_message' => $message]);
    }

    /** @param array<string, mixed> $result */
    private function recordFailure(GptRecommendationTransition $transitions, RecordGptOperationalMetric $metrics, GptRecommendation $recommendation, array $result, int $latencyMs, string $message): void
    {
        $updated = $transitions->compareAndSet($recommendation->id, GptRecommendationStatus::Processing, GptRecommendationStatus::Failed, [
            'error_message' => $message,
            'response_summary' => null,
            'usage' => $result['usage'],
            'cost_usd' => $result['cost_usd'],
            'latency_ms' => $latencyMs,
        ]);
        if (! $updated) {
            return;
        }

        $this->recordMetric($metrics, $recommendation, 'failed', [
            'status' => GptRecommendationStatus::Failed->value,
            'usage' => $result['usage'],
            'cost_usd' => $result['cost_usd'],
            'latency_ms' => $latencyMs,
        ]);
        Log::warning('GPT recommendation generation failed.', [
            'recommendation_id' => $recommendation->id,
            'reason' => $result['is_timeout'] ? 'timeout' : 'provider_schema_or_context_failure',
        ]);
    }

    /**
     * Context rebuilt under the requester's current access, or null when the
     * request should no longer be sent to the provider.
     *
     * @return array{context: array<string, mixed>, context_hash: string, automation_hash: string, input_references: array{user_ids: list<int>, asset_ids: list<int>}, prompt_summary: string}|null
     */
    private function currentContext(GptRecommendation $recommendation): ?array
    {
        $actor = $recommendation->requestedBy;
        $subject = $recommendation->subject;
        $isBlockerAdvice = $recommendation->purpose === 'dispatch_blocker_resolution';
        if (($this->automatic && ! config('services.openai.proactive_enabled', true))
            || ($isBlockerAdvice && ! config('services.openai.blocker_resolution_enabled', false))
            || ! $actor instanceof User || ! $actor->is_active || $actor->suspended_at !== null
            || ! $actor->can(PermissionName::GptUseDispatch->value)
            || ! $subject instanceof DispatchJob || $subject->status->isTerminal()
            || (! $isBlockerAdvice && ! $subject->status->acceptsNewAssignments())
            || Gate::forUser($actor)->denies('view', $subject)
            || ($this->automatic && ! $isBlockerAdvice && ! app(DispatchAdvisoryNeed::class)->exists($subject))) {
            return null;
        }

        $contextData = $isBlockerAdvice
            ? app(BlockerResolutionContextBuilder::class)->buildForDispatchJob($subject)
            : app(BoundedContextBuilder::class)->buildForDispatchJob($subject);

        // A person asked about the dispatch as it is now. Automatic and blocker
        // requests answer one recorded problem, so they stop when it changed.
        return $contextData !== null && ($this->automatic || $isBlockerAdvice) && $contextData['context_hash'] !== $recommendation->context_hash
            ? null
            : $contextData;
    }

    /** @param array{context: array<string, mixed>, context_hash: string} $contextData */
    private function dispatchIsUnchanged(GptRecommendation $recommendation, array $contextData): bool
    {
        if ($recommendation->purpose === 'dispatch_blocker_resolution') {
            $recommendation->unsetRelation('subject')->unsetRelation('requestedBy');

            return $this->currentContext($recommendation) !== null;
        }

        return DispatchJob::query()
            ->whereKey($recommendation->subject_id)
            ->where('version', $contextData['context']['job']['version'])
            ->where('status', $contextData['context']['job']['status'])
            ->exists();
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>|null
     */
    private function verifiedSuggestion(GptRecommendation $recommendation, array $payload, array $context): ?array
    {
        $subject = $recommendation->subject;
        if (! $subject instanceof DispatchJob || ! app(DispatchAdviceQualityGate::class)->hasSupportedClockTimes($payload, $context)) {
            return null;
        }

        return app(ProposedResourceResolver::class)->resolve($subject, $payload, $context);
    }

    /** @param array<string, mixed> $values */
    private function recordMetric(RecordGptOperationalMetric $metrics, GptRecommendation $recommendation, string $event, array $values): void
    {
        try {
            $metrics->handle($recommendation, $event, $values);
        } catch (Throwable $exception) {
            Log::warning('GPT operational metric could not be recorded.', [
                'recommendation_id' => $recommendation->id,
                'event' => $event,
                'error' => $exception::class,
            ]);
        }
    }

    public function failed(Throwable $exception): void
    {
        $recommendation = GptRecommendation::query()->find($this->recommendationId);
        if ($recommendation instanceof GptRecommendation) {
            $transitions = app(GptRecommendationTransition::class);
            $attributes = ['error_message' => 'GPT generation failed. Retry to create a fresh recommendation.'];

            if ($recommendation->status === GptRecommendationStatus::Draft) {
                $transitions->compareAndSet($recommendation->id, GptRecommendationStatus::Draft, GptRecommendationStatus::Failed, $attributes);
            } elseif ($recommendation->status === GptRecommendationStatus::Processing) {
                $transitions->compareAndSet($recommendation->id, GptRecommendationStatus::Processing, GptRecommendationStatus::Failed, $attributes);
            }
        }
    }
}
