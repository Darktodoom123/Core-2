<?php

namespace App\Platform\Gpt\Jobs;

use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Models\GptRecommendation;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

final class PruneGptRecommendationsJob implements ShouldQueue
{
    use Queueable;

    private const CHUNK_SIZE = 100;

    /** Rows written before purge dates existed follow the same retention period. */
    private const UNDATED_RETENTION_DAYS = 90;

    public int $tries = 2;

    /** @var list<int> */
    public array $backoff = [60, 300];

    public function __construct()
    {
        $this->queue = 'ai';
        $this->onQueue('ai');
    }

    public function handle(RecordAuditEvent $audit): void
    {
        GptRecommendation::query()
            ->where(static fn (Builder $query) => $query
                ->where('purge_at', '<=', now())
                ->orWhere(static fn (Builder $undated) => $undated
                    ->whereNull('purge_at')
                    ->where('created_at', '<=', now()->subDays(self::UNDATED_RETENTION_DAYS))))
            ->orderBy('id')
            ->select('id')
            ->chunkById(self::CHUNK_SIZE, function ($recommendations) use ($audit): void {
                foreach ($recommendations as $recommendation) {
                    DB::transaction(function () use ($recommendation, $audit): void {
                        $locked = GptRecommendation::query()->lockForUpdate()->find($recommendation->id);
                        if ($locked === null || ! $this->isDue($locked)) {
                            return;
                        }

                        $audit->handle(
                            $locked->requestedBy,
                            $locked,
                            'gpt.recommendation_purged',
                            null,
                            ['recommendation_id' => $locked->id, 'purpose' => $locked->purpose],
                        );

                        $locked->delete();
                    });
                }
            });
    }

    private function isDue(GptRecommendation $recommendation): bool
    {
        $purgeAt = $recommendation->purge_at ?? $recommendation->created_at?->copy()->addDays(self::UNDATED_RETENTION_DAYS);

        return $purgeAt !== null && $purgeAt->lte(now());
    }
}
