<?php

namespace App\Platform\Safety\Jobs;

use App\Platform\Safety\Actions\EscalateUnacknowledgedSosIncident;
use App\Platform\Safety\Models\SosIncident;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Throwable;

final class SweepSosEscalationsJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct()
    {
        $queue = trim((string) config('sos.queue', 'emergency'));
        $this->onQueue($queue !== '' ? $queue : 'emergency');
    }

    public function handle(EscalateUnacknowledgedSosIncident $action): void
    {
        if (! (bool) config('sos.enabled')) {
            return;
        }

        $incidentIds = SosIncident::query()->awaitingEscalation()
            ->orderBy('escalation_due_at')
            ->limit((int) config('sos.sweep_batch_size', 100))
            ->pluck('id');

        foreach ($incidentIds as $id) {
            try {
                $action->handle((string) $id);
            } catch (Throwable $exception) {
                Log::error('Failed to escalate overdue SOS incident during sweep.', [
                    'incident_id' => (string) $id,
                    'exception' => $exception::class,
                ]);
            }
        }
    }
}
