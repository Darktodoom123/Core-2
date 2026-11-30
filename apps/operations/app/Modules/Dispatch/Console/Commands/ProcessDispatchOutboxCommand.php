<?php

namespace App\Modules\Dispatch\Console\Commands;

use App\Modules\Dispatch\Enums\DispatchOutboxStatus;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use App\Modules\Dispatch\Services\DispatchOutboxDeliveryService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

final class ProcessDispatchOutboxCommand extends Command
{
    protected $signature = 'dispatch:outbox:process {--limit= : Maximum number of due outbox messages to process}';

    protected $description = 'Deliver due pending and retryable failed dispatch outbox messages';

    public function handle(DispatchOutboxDeliveryService $delivery): int
    {
        $rawLimit = $this->option('limit');
        $defaultLimit = max(1, (int) config('dispatch.outbox.batch_size', 100));
        $limit = is_scalar($rawLimit) && (string) $rawLimit !== '' && is_numeric((string) $rawLimit)
            ? max(1, (int) $rawLimit)
            : $defaultLimit;

        $maxAttempts = max(1, (int) config('dispatch.outbox.max_attempts', 5));
        $leaseSeconds = max(30, (int) config('dispatch.outbox.processing_lease_seconds', 300));
        $now = now();
        $staleCutoff = $now->copy()->subSeconds($leaseSeconds);

        // Reclaim stale Processing rows left behind by worker crashes (OOM/SIGKILL) past their lease window.
        $reclaimed = DB::transaction(static function () use ($staleCutoff, $now, $limit): int {
            $staleMessages = DispatchOutboxMessage::query()
                ->where('status', DispatchOutboxStatus::Processing->value)
                ->where('updated_at', '<=', $staleCutoff)
                ->orderBy('id')
                ->limit($limit)
                ->lockForUpdate()
                ->get();

            $count = 0;
            foreach ($staleMessages as $stale) {
                if ($stale->statusEnum() !== DispatchOutboxStatus::Processing) {
                    continue;
                }

                $stale->update([
                    'status' => DispatchOutboxStatus::Failed->value,
                    'available_at' => $now,
                    'last_error' => 'Reclaimed stale processing lease after worker interruption.',
                ]);
                $count++;
            }

            return $count;
        });

        if ($reclaimed > 0) {
            Log::warning('dispatch.outbox.stale_processing_reclaimed', [
                'reclaimed' => $reclaimed,
                'lease_seconds' => $leaseSeconds,
            ]);
        }

        // DispatchOutboxStatus and the DB check constraint only permit pending|processing|delivered|failed,
        // so exhausted failed rows remain in Failed without being retried.
        $exhausted = DispatchOutboxMessage::query()
            ->where('status', DispatchOutboxStatus::Failed->value)
            ->where('attempts', '>=', $maxAttempts)
            ->where(static function ($query) use ($now): void {
                $query->whereNull('available_at')
                    ->orWhere('available_at', '<=', $now);
            })
            ->count();

        if ($exhausted > 0) {
            Log::warning('dispatch.outbox.exhausted_messages_skipped', [
                'exhausted' => $exhausted,
                'max_attempts' => $maxAttempts,
            ]);
        }

        $dueMessages = DispatchOutboxMessage::query()
            ->where(static function ($query) use ($maxAttempts): void {
                $query->where('status', DispatchOutboxStatus::Pending->value)
                    ->orWhere(static function ($failed) use ($maxAttempts): void {
                        $failed->where('status', DispatchOutboxStatus::Failed->value)
                            ->where('attempts', '<', $maxAttempts);
                    });
            })
            ->where(static function ($query) use ($now): void {
                $query->whereNull('available_at')
                    ->orWhere('available_at', '<=', $now);
            })
            ->orderBy('id')
            ->limit($limit)
            ->get();

        $processed = 0;
        $delivered = 0;
        $failed = 0;

        foreach ($dueMessages as $message) {
            $processed++;

            try {
                $result = $delivery->deliver((int) $message->id);

                if ($result->statusEnum() === DispatchOutboxStatus::Delivered) {
                    $delivered++;
                }
            } catch (Throwable $exception) {
                $failed++;

                Log::error('dispatch.outbox.sweep_delivery_failed', [
                    'message_id' => (int) $message->id,
                    'dedupe_key' => (string) $message->dedupe_key,
                    'topic' => (string) $message->getAttribute('topic'),
                    'attempts' => (int) $message->attempts + 1,
                    'error' => mb_substr($exception->getMessage(), 0, 500),
                ]);
            }
        }

        $summary = [
            'reclaimed' => $reclaimed,
            'processed' => $processed,
            'delivered' => $delivered,
            'failed' => $failed,
            'exhausted' => $exhausted,
        ];

        $this->line(json_encode($summary, JSON_THROW_ON_ERROR));

        return self::SUCCESS;
    }
}
