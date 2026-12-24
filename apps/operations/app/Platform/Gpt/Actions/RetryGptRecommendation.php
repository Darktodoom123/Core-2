<?php

namespace App\Platform\Gpt\Actions;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\GptRecommendationTransition;
use App\Platform\Gpt\Services\RecordGptOperationalMetric;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class RetryGptRecommendation
{
    public function __construct(
        private GenerateGptRecommendation $generate,
        private RecordAuditEvent $audit,
        private RecordGptOperationalMetric $metrics,
    ) {}

    public function handle(User $actor, GptRecommendation $recommendation): GptRecommendation
    {
        $currentActor = User::query()->findOrFail($actor->id);

        Gate::forUser($currentActor)->authorize('retry', $recommendation);

        return DB::transaction(function () use ($currentActor, $recommendation): GptRecommendation {
            // Lock order everywhere: dispatch job first, then its recommendation.
            if (in_array($recommendation->subject_type, [DispatchJob::class, (new DispatchJob)->getMorphClass()], true)) {
                DispatchJob::query()->lockForUpdate()->find($recommendation->subject_id);
            }
            $locked = GptRecommendation::query()->lockForUpdate()->findOrFail($recommendation->id);
            $existingRetry = GptRecommendation::query()->where('retry_of_id', $locked->id)->first();
            if ($existingRetry instanceof GptRecommendation) {
                return $existingRetry;
            }

            Gate::forUser($currentActor)->authorize('retry', $locked);
            $locked->loadMissing('subject');
            $subject = $locked->subject;
            if ($subject === null) {
                throw ValidationException::withMessages([
                    'gpt' => 'The recommendation subject is no longer available.',
                ]);
            }

            $isStuckPending = $locked->isStuckPending();
            $retryable = in_array($locked->status, [
                GptRecommendationStatus::Failed,
                GptRecommendationStatus::Expired,
                GptRecommendationStatus::Stale,
                GptRecommendationStatus::Rejected,
            ], true)
                || ($locked->status === GptRecommendationStatus::PendingReview && $locked->isExpired())
                || $isStuckPending;

            if (! $retryable) {
                throw ValidationException::withMessages([
                    'gpt' => "Recommendation cannot be retried in status '{$locked->status->value}'.",
                ]);
            }

            if ($isStuckPending) {
                app(GptRecommendationTransition::class)->transitionLocked(
                    $locked,
                    GptRecommendationStatus::Failed,
                    ['error_message' => 'Previous suggestion timed out before completing.'],
                );
            }

            $newRecommendation = $this->generate->handle($currentActor, $subject, $locked->purpose, $locked->id);
            if ($newRecommendation->retry_of_id !== $locked->id) {
                // Joined a request that was already under way; nothing was retried.
                return $newRecommendation;
            }

            $this->audit->handle(
                $currentActor,
                $subject,
                'gpt.recommendation_retried',
                null,
                [
                    'recommendation_id' => $locked->id,
                    'new_recommendation_id' => $newRecommendation->id,
                    'purpose' => $locked->purpose,
                    'model' => $newRecommendation->model,
                ],
            );
            $this->metrics->handle($newRecommendation, 'retried', [
                'status' => $newRecommendation->status->value,
            ]);

            return $newRecommendation;
        });
    }
}
