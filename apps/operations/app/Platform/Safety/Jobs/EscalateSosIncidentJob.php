<?php

namespace App\Platform\Safety\Jobs;

use App\Platform\Safety\Actions\EscalateUnacknowledgedSosIncident;
use App\Platform\Safety\Models\SosIncident;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

final class EscalateSosIncidentJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(public readonly string $incidentId)
    {
        $queue = trim((string) config('sos.queue', 'emergency'));
        $this->onQueue($queue !== '' ? $queue : 'emergency');
    }

    /** Runs when the deadline passes; a synchronous queue has no delay, so the sweep does it there. */
    public static function dispatchAtDeadline(SosIncident $incident): void
    {
        if (config('queue.default') !== 'sync') {
            self::dispatch($incident->id)->delay($incident->escalation_due_at);
        }
    }

    public function handle(EscalateUnacknowledgedSosIncident $action): void
    {
        $action->handle($this->incidentId);
    }
}
