<?php

namespace App\Platform\Gpt\Observers;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\GptRecommendationTransition;
use App\Platform\Gpt\Support\AdviceUnderReview;

/** Advice waiting for review stops being current when its dispatch changes. */
final class DispatchAdviceObserver
{
    /** The dispatch facts the advice was based on. */
    private const ADVISED_FACTS = [
        'version', 'status', 'priority', 'title', 'site', 'scheduled_start', 'scheduled_end',
        'requirements', 'resource_requirements',
    ];

    public function __construct(
        private readonly GptRecommendationTransition $transitions,
        private readonly AdviceUnderReview $underReview,
    ) {}

    public function updated(DispatchJob $job): void
    {
        if ($job->wasChanged(self::ADVISED_FACTS)) {
            $this->markStale($job);
        }
    }

    public function deleted(DispatchJob $job): void
    {
        $this->markStale($job);
    }

    private function markStale(DispatchJob $job): void
    {
        GptRecommendation::query()
            ->where('subject_type', $job->getMorphClass())
            ->where('subject_id', $job->id)
            ->where('status', GptRecommendationStatus::PendingReview)
            ->orderBy('id')
            ->pluck('id')
            ->reject(fn (int $id): bool => $this->underReview->isHeld($id))
            ->each(function (int $id): void {
                $this->transitions->compareAndSet($id, GptRecommendationStatus::PendingReview, GptRecommendationStatus::Stale);
            });
    }
}
