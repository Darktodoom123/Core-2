<?php

namespace App\Platform\Gpt\Services;

use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Workspace\Events\WorkspaceUpdated;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use LogicException;
use Throwable;

final class GptRecommendationTransition
{
    /** @param array<string, mixed> $attributes */
    public function transitionLocked(
        GptRecommendation $recommendation,
        GptRecommendationStatus $to,
        array $attributes = [],
    ): void {
        $from = $recommendation->status;
        $this->assertAllowed($from, $to);

        $recommendation->update([
            ...$attributes,
            'status' => $to,
        ]);
        $this->broadcastUpdate($recommendation);
    }

    /**
     * Apply a transition only when the row is still in the expected source
     * state. This deliberately retains the worker compare-and-set guarantee.
     *
     * @param  array<string, mixed>  $attributes
     */
    public function compareAndSet(
        int $recommendationId,
        GptRecommendationStatus $from,
        GptRecommendationStatus $to,
        array $attributes = [],
    ): bool {
        $this->assertAllowed($from, $to);

        $updated = GptRecommendation::query()
            ->whereKey($recommendationId)
            ->where('status', $from->value)
            ->update([
                ...$attributes,
                'status' => $to->value,
            ]) === 1;

        if ($updated) {
            $this->broadcastUpdate(GptRecommendation::query()->find($recommendationId, ['id', 'subject_id']));
        }

        return $updated;
    }

    /** Names the dispatch so an open page can ignore advice about another one. */
    private function broadcastUpdate(?GptRecommendation $recommendation): void
    {
        $dispatchJobId = $recommendation?->subject_id === null ? null : (int) $recommendation->subject_id;

        DB::afterCommit(static function () use ($dispatchJobId): void {
            try {
                WorkspaceUpdated::dispatch('gpt', 'updated', null, $dispatchJobId);
            } catch (Throwable $exception) {
                Log::warning('GPT workspace update could not be broadcast.', ['error' => $exception::class]);
            }
        });
    }

    private function assertAllowed(GptRecommendationStatus $from, GptRecommendationStatus $to): void
    {
        if (! $from->canTransitionTo($to)) {
            throw new LogicException("GPT recommendation cannot transition from '{$from->value}' to '{$to->value}'.");
        }
    }
}
