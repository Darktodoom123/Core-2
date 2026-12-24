<?php

namespace App\Platform\Gpt\Actions;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Jobs\GenerateGptRecommendationJob;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BlockerAdviceFormatter;
use App\Platform\Gpt\Services\BlockerResolutionContextBuilder;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Gpt\Services\GptRecommendationTransition;
use App\Platform\Gpt\Services\OpenAiClientWrapper;
use App\Platform\Gpt\Services\RecordGptOperationalMetric;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class GenerateGptRecommendation
{
    public function __construct(
        private BoundedContextBuilder $contextBuilder,
        private BlockerResolutionContextBuilder $blockerContextBuilder,
        private OpenAiClientWrapper $openAi
    ) {}

    public function handle(User $actor, Model $subject, string $purpose = 'dispatch_assignment', ?int $retryOfId = null, bool $automatic = false, bool $refresh = false): GptRecommendation
    {
        $this->authorize($actor, $subject, $purpose);

        if (! $subject instanceof DispatchJob) {
            throw ValidationException::withMessages(['gpt' => 'Unsupported subject for GPT recommendation.']);
        }

        $this->assertOpen($subject, $purpose);

        // Answer repeat requests before the costly context build, and build it
        // before the lock so other work on this dispatch is not held up.
        $existing = $this->latest($subject, $purpose);
        if ($existing !== null && $this->mustWait($existing, $automatic)) {
            return $existing;
        }
        $contextData = $this->buildContext($subject, $purpose);

        return DB::transaction(function () use ($actor, $subject, $purpose, $retryOfId, $automatic, $refresh, $contextData): GptRecommendation {
            // Lock order everywhere: dispatch job first, then its recommendation.
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($subject->id);
            $actor = User::query()->findOrFail($actor->id);
            $this->authorize($actor, $job, $purpose);
            $this->assertOpen($job, $purpose);
            $existing = $this->latest($job, $purpose);
            if ($existing !== null && $this->mustWait($existing, $automatic)) {
                return $existing;
            }
            if ($contextData['context']['job']['version'] !== $job->version || $contextData['context']['job']['status'] !== $job->status->value) {
                $contextData = $this->buildContext($job, $purpose);
            }

            if ($existing !== null && $existing->isStuckPending()) {
                app(GptRecommendationTransition::class)->compareAndSet(
                    $existing->id,
                    $existing->status,
                    GptRecommendationStatus::Failed,
                    ['error_message' => 'Previous suggestion timed out before completing.'],
                );
                $existing->refresh();
                if ($existing->status !== GptRecommendationStatus::Failed && ! $refresh && $this->shouldReuse($existing, $contextData, $automatic)) {
                    return $existing;
                }
            } elseif ($existing !== null && ! $refresh && $this->shouldReuse($existing, $contextData, $automatic)) {
                return $existing;
            }

            if ($refresh && $purpose === 'dispatch_blocker_resolution' && $existing?->status === GptRecommendationStatus::PendingReview) {
                app(GptRecommendationTransition::class)->transitionLocked($existing, GptRecommendationStatus::Stale);
            }

            return $this->create($actor, $job, $purpose, $retryOfId, $contextData, $automatic);
        });
    }

    /**
     * Whether the sweep can skip this dispatch without building its context.
     */
    public function isHeldForAutomation(DispatchJob $job, string $purpose): bool
    {
        $existing = $this->latest($job, $purpose);

        return $existing !== null && $this->mustWait($existing, automatic: true);
    }

    private function latest(DispatchJob $job, string $purpose): ?GptRecommendation
    {
        return GptRecommendation::query()
            ->where('subject_type', $job->getMorphClass())
            ->where('subject_id', $job->id)
            ->where('purpose', $purpose)
            ->latest('id')->first();
    }

    /**
     * Work already under way is always reused. Automation also waits out the
     * cooldown, and leaves a stuck request for a person to retry: replacing it
     * on every sweep would spend quota while the worker is down.
     */
    private function mustWait(GptRecommendation $existing, bool $automatic): bool
    {
        if (in_array($existing->status, [GptRecommendationStatus::Draft, GptRecommendationStatus::Processing], true)) {
            return $automatic || ! $existing->isStuckPending();
        }

        return $automatic
            && $existing->created_at?->gt(now()->subMinutes((int) config('services.openai.proactive_cooldown_minutes', 5))) === true;
    }

    /**
     * Suggestions add resources, which stops at activation. Blocker advice on a
     * live dispatch proposes a replacement, which reassignment still accepts.
     */
    private function assertOpen(DispatchJob $job, string $purpose): void
    {
        if ($job->status->isTerminal()) {
            throw ValidationException::withMessages(['gpt' => "This dispatch is {$job->status->label()}, so it no longer needs a suggestion."]);
        }
        if ($purpose !== 'dispatch_blocker_resolution' && ! $job->status->acceptsNewAssignments()) {
            throw ValidationException::withMessages(['gpt' => "This dispatch is {$job->status->label()}, so resources can no longer be suggested. Reassign its crew or equipment instead."]);
        }
    }

    /** @return array{context: array<string, mixed>, context_hash: string, automation_hash: string, input_references: array{user_ids: list<int>, asset_ids: list<int>}, prompt_summary: string} */
    private function buildContext(DispatchJob $job, string $purpose): array
    {
        return ($purpose === 'dispatch_blocker_resolution'
            ? $this->blockerContextBuilder->buildForDispatchJob($job)
            : $this->contextBuilder->buildForDispatchJob($job))
            ?? throw ValidationException::withMessages(['gpt' => 'This job has no actionable resource blocker. Review the readiness panel instead.']);
    }

    /** @param array{context: array<string, mixed>, context_hash: string, automation_hash: string} $context */
    private function shouldReuse(GptRecommendation $existing, array $context, bool $automatic): bool
    {
        if ($automatic) {
            // The cooldown has passed (see mustWait). Failed blocker advice may be tried again.
            $isRetryableBlocker = ($context['context']['purpose'] ?? null) === 'dispatch_blocker_resolution'
                && $existing->status === GptRecommendationStatus::Failed;
            if (! $isRetryableBlocker && ($existing->automation_hash === $context['automation_hash'] || $existing->context_hash === $context['context_hash'])) {
                return true;
            }
        }

        return $existing->status === GptRecommendationStatus::PendingReview
            && ! $existing->isStale($context['context_hash']);
    }

    /**
     * @param  array{context: array<string, mixed>, context_hash: string, automation_hash: string, input_references: array{user_ids: list<int>, asset_ids: list<int>}, prompt_summary: string}  $contextData
     */
    private function create(User $actor, DispatchJob $subject, string $purpose, ?int $retryOfId, array $contextData, bool $automatic): GptRecommendation
    {
        $options = $contextData['context']['options'] ?? [];
        $ruleBased = $purpose === 'dispatch_blocker_resolution' && count($options) <= 1;
        if (! $ruleBased) {
            $rateLimitCheck = $this->openAi->reserveRateLimit($actor, $automatic);
            if (! $rateLimitCheck['allowed']) {
                throw ValidationException::withMessages([
                    'gpt' => $rateLimitCheck['reason'] ?? 'Rate limit exceeded.',
                ]);
            }
            DB::afterRollBack(fn () => $this->openAi->releaseRateLimit($actor));
        }

        $ruleBasedPayload = null;
        if ($ruleBased) {
            $ranked = $options === [] ? [] : [[
                'id' => $options[0]['id'],
                'focus' => $options[0]['resource_kind'] === 'asset' ? 'readiness' : 'availability',
            ]];
            $ruleBasedPayload = app(BlockerAdviceFormatter::class)->build($contextData['context'], $ranked);
        }

        $recommendation = GptRecommendation::query()->create([
            'subject_type' => $subject->getMorphClass(),
            'subject_id' => $subject->id,
            'requested_by' => $actor->id,
            'retry_of_id' => $retryOfId,
            'purpose' => $purpose,
            'context_hash' => $contextData['context_hash'],
            'automation_hash' => $contextData['automation_hash'],
            'input_references' => $contextData['input_references'],
            'recommendation' => $ruleBasedPayload ?? [],
            'conflicts' => [],
            'model' => $ruleBased ? 'rules' : config('services.openai.model', 'gpt-6-luna'),
            'status' => $ruleBased ? GptRecommendationStatus::PendingReview : GptRecommendationStatus::Draft,
            'prompt_summary' => $automatic ? 'Automatically prepared. '.$contextData['prompt_summary'] : $contextData['prompt_summary'],
            'generated_at' => $ruleBased ? now() : null,
            'expires_at' => $ruleBased ? now()->addMinutes(15) : null,
            'purge_at' => now()->addDays(90),
        ]);

        if ($ruleBased) {
            app(RecordGptOperationalMetric::class)->handle($recommendation, $options === [] ? 'no_eligible_option' : 'single_eligible_option');

            return $recommendation;
        }

        DB::afterCommit(function () use ($recommendation, $automatic, $actor): void {
            try {
                GenerateGptRecommendationJob::dispatch($recommendation->id, $automatic)->onQueue('ai');
            } catch (\Throwable $exception) {
                // This callback runs after commit; a surrounding transaction can
                // no longer roll back the persisted draft or its quota slot.
                $failedBeforeClaim = app(GptRecommendationTransition::class)->compareAndSet(
                    $recommendation->id,
                    GptRecommendationStatus::Draft,
                    GptRecommendationStatus::Failed,
                    ['error_message' => 'Suggestion could not be queued. Please retry.'],
                );
                if ($failedBeforeClaim) {
                    $this->openAi->releaseRateLimit($actor);
                }

                throw $exception;
            }
        });

        return $recommendation->fresh() ?? $recommendation;
    }

    private function authorize(User $actor, Model $subject, string $purpose): void
    {
        if ($purpose === 'dispatch_blocker_resolution' && ! config('services.openai.blocker_resolution_enabled', false)) {
            throw ValidationException::withMessages(['gpt' => 'Blocker assistance is not enabled.']);
        }
        if ($purpose === 'dispatch_assignment' && config('services.openai.blocker_resolution_enabled', false)) {
            throw ValidationException::withMessages(['gpt' => 'Use blocker assistance for new dispatch suggestions.']);
        }
        if (! $actor->is_active || $actor->suspended_at !== null) {
            throw new AuthorizationException('AI assistance requires an active account.');
        }

        $permission = match ($purpose) {
            'dispatch_assignment', 'dispatch_blocker_resolution' => PermissionName::GptUseDispatch,
            'operations_review' => PermissionName::GptUseOperations,
            'maintenance_advice' => PermissionName::GptUseMaintenance,
            default => null,
        };

        if ($permission === null) {
            throw ValidationException::withMessages([
                'purpose' => 'Unsupported GPT recommendation purpose.',
            ]);
        }

        Gate::forUser($actor)->authorize('view', $subject);

        if (! $actor->can($permission->value)) {
            throw new AuthorizationException("You do not have permission to generate AI assistance ({$permission->value}).");
        }
    }
}
