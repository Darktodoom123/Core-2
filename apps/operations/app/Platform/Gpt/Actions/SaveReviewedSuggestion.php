<?php

namespace App\Platform\Gpt\Actions;

use App\Modules\Assignment\Actions\AssignDispatchResources;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Gpt\Services\GptRecommendationTransition;
use App\Platform\Gpt\Services\RecordGptOperationalMetric;
use App\Platform\Gpt\Support\ProposedResources;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Saves the resources a manager chose in the assignment picker and records what
 * that means for the suggestion they came from. The ordinary assignment action
 * makes every check and the only write; the suggestion never supplies input.
 */
final class SaveReviewedSuggestion
{
    public function __construct(
        private readonly AssignDispatchResources $assign,
        private readonly BoundedContextBuilder $contexts,
        private readonly GptRecommendationTransition $transitions,
        private readonly RecordAuditEvent $audit,
        private readonly RecordGptOperationalMetric $metrics,
    ) {}

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     * @param  list<array{user_id: int, crane_type: string}>  $craneTypeConfirmations
     */
    public function handle(User $actor, DispatchJob $job, array $personnel, array $assets, int $version, int $adviceId, array $craneTypeConfirmations = []): DispatchJob
    {
        return DB::transaction(function () use ($actor, $job, $personnel, $assets, $version, $adviceId, $craneTypeConfirmations): DispatchJob {
            // Lock order everywhere: dispatch job first, then its recommendation.
            $lockedJob = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);
            $recommendation = GptRecommendation::query()->lockForUpdate()->find($adviceId);

            // Settled before the save, while the dispatch still matches what was
            // reviewed. A refused save rolls this back with everything else.
            if ($recommendation !== null && $recommendation->isDispatchSuggestionFor($lockedJob)
                && $recommendation->status === GptRecommendationStatus::PendingReview
                && Gate::forUser($actor)->allows('decide', $recommendation)) {
                $this->settle($actor, $lockedJob, $recommendation, $personnel, $assets);
            }

            return $this->assign->handle($actor, $job, $personnel, $assets, $version, $craneTypeConfirmations);
        });
    }

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     */
    private function settle(User $actor, DispatchJob $job, GptRecommendation $recommendation, array $personnel, array $assets): void
    {
        if ($recommendation->isExpired()) {
            $this->transitions->transitionLocked($recommendation, GptRecommendationStatus::Expired);

            return;
        }

        $kept = ProposedResources::from($recommendation)->keptIn($personnel, $assets);
        $isCurrent = ! $recommendation->isStale($this->contexts->buildForDispatchJob($job)['context_hash']);
        $isAdopted = $isCurrent && ($kept['user_ids'] !== [] || $kept['asset_ids'] !== []);

        if (! $isAdopted) {
            $this->transitions->transitionLocked($recommendation, GptRecommendationStatus::Stale);
            if ($isCurrent) {
                $this->recordMetric($recommendation, 'edited_after_review');
            }

            return;
        }

        $this->transitions->transitionLocked($recommendation, GptRecommendationStatus::Accepted, [
            'decided_by' => $actor->id,
            'decided_at' => now(),
        ]);
        $this->audit->handle($actor, $job, 'gpt.recommendation_accepted', null, [
            'recommendation_id' => $recommendation->id,
            'purpose' => $recommendation->purpose,
            'model' => $recommendation->model,
            'personnel_count' => count($kept['user_ids']),
            'assets_count' => count($kept['asset_ids']),
            'assigned_user_ids' => $kept['user_ids'],
            'assigned_asset_ids' => $kept['asset_ids'],
        ]);
        $this->recordMetric($recommendation, 'adopted');
    }

    /** Metrics are best effort and must never undo the manager's save. */
    private function recordMetric(GptRecommendation $recommendation, string $event): void
    {
        DB::afterCommit(function () use ($recommendation, $event): void {
            try {
                $this->metrics->handle($recommendation, $event);
            } catch (Throwable $exception) {
                Log::warning('GPT operational metric could not be recorded.', [
                    'recommendation_id' => $recommendation->id,
                    'event' => $event,
                    'error' => $exception::class,
                ]);
            }
        });
    }
}
