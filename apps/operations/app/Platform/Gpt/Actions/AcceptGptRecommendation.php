<?php

namespace App\Platform\Gpt\Actions;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Gpt\Services\GptRecommendationTransition;
use App\Platform\Gpt\Support\ProposedResources;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Records that a manager read a suggestion which proposed no people or
 * equipment. It never changes assignments: a suggestion with resources is
 * reviewed in the assignment picker and saved by SaveReviewedSuggestion.
 */
final class AcceptGptRecommendation
{
    public function __construct(
        private readonly BoundedContextBuilder $contextBuilder,
        private readonly RecordAuditEvent $audit,
        private readonly GptRecommendationTransition $transitions,
    ) {}

    public function handle(User $actor, GptRecommendation $recommendation, int $expectedVersion): DispatchJob
    {
        if ($recommendation->purpose === 'dispatch_blocker_resolution') {
            throw ValidationException::withMessages(['gpt' => 'Review a blocker option in the assignment workspace.']);
        }
        Gate::forUser($actor)->authorize('decide', $recommendation);

        $result = DB::transaction(function () use ($actor, $recommendation, $expectedVersion): DispatchJob|string {
            // Lock order everywhere: dispatch job first, then its recommendation.
            $job = DispatchJob::query()->lockForUpdate()->find($recommendation->subject_id);
            $locked = GptRecommendation::query()->lockForUpdate()->findOrFail($recommendation->id);
            if ($job === null || ! $locked->isDispatchSuggestionFor($job)) {
                return 'Recommendation subject is not a dispatch job.';
            }

            // A privilege revoked while this request waited must fail closed.
            $lockedActor = User::query()->findOrFail($actor->id);
            Gate::forUser($lockedActor)->authorize('decide', $locked);
            Gate::forUser($lockedActor)->authorize('assignResources', $job);

            if ($locked->status !== GptRecommendationStatus::PendingReview) {
                return "Recommendation cannot be accepted in status '{$locked->status->value}'.";
            }
            if ($job->status->isTerminal()) {
                return "This dispatch is {$job->status->label()}, so its suggestions can no longer be accepted.";
            }
            if ($job->version !== $expectedVersion) {
                throw ValidationException::withMessages([
                    'expected_version' => 'This dispatch changed after you opened it. Refresh and review it again.',
                ]);
            }
            if ($locked->isExpired()) {
                $this->transitions->transitionLocked($locked, GptRecommendationStatus::Expired);

                return 'This GPT recommendation has expired (valid for 15 minutes). Please generate a fresh recommendation.';
            }
            if ($locked->isStale($this->contextBuilder->buildForDispatchJob($job)['context_hash'])) {
                $this->transitions->transitionLocked($locked, GptRecommendationStatus::Stale);

                return 'The underlying dispatch context has changed since this recommendation was generated. Please generate a fresh recommendation.';
            }
            if (! ProposedResources::from($locked)->isEmpty()) {
                return 'Review this suggestion in the assignment picker.';
            }

            $this->transitions->transitionLocked($locked, GptRecommendationStatus::Accepted, [
                'decided_by' => $lockedActor->id,
                'decided_at' => now(),
            ]);
            $this->audit->handle($lockedActor, $job, 'gpt.recommendation_accepted', null, [
                'recommendation_id' => $locked->id,
                'purpose' => $locked->purpose,
                'model' => $locked->model,
                'personnel_count' => 0,
                'assets_count' => 0,
                'assigned_user_ids' => [],
                'assigned_asset_ids' => [],
            ]);

            return $job;
        });

        // Returned instead of thrown, so an expired or stale mark is committed.
        if (is_string($result)) {
            throw ValidationException::withMessages(['gpt' => $result]);
        }

        return $result;
    }
}
