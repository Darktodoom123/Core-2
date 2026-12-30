<?php

namespace App\Platform\Safety\Jobs;

use App\Platform\Safety\Contracts\SosResponderDelivery;
use App\Platform\Safety\Models\SosIncidentRecipient;
use App\Platform\Safety\Models\SosIncidentRepeat;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/** Alerts the responders again after another press of SOS (BR-SOS-009). */
final class DeliverSosRepeatAlertJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    /** @var array<int, int> */
    public array $backoff = [5, 15, 30];

    /** @param array<string, mixed> $unsaved the press itself, when it could not be stored */
    public function __construct(public readonly ?int $repeatId, public readonly array $unsaved = [])
    {
        $queue = trim((string) config('sos.queue', 'emergency'));
        $this->onQueue($queue !== '' ? $queue : 'emergency');
    }

    public static function dispatchFor(SosIncidentRepeat $repeat): void
    {
        self::dispatch(
            $repeat->exists ? $repeat->id : null,
            $repeat->exists ? [] : [
                ...$repeat->only(['sos_incident_id', 'command_id', 'dispatch_job_id']),
                'category' => $repeat->category->value,
                'received_at' => $repeat->received_at->toIso8601String(),
            ],
        );
    }

    public function handle(SosResponderDelivery $delivery): void
    {
        $repeat = $this->repeatId === null
            ? new SosIncidentRepeat($this->unsaved)
            : SosIncidentRepeat::query()->with('incident')->findOrFail($this->repeatId);
        if ($repeat->alerted_at !== null || $repeat->incident->status->isTerminal()) {
            return;
        }

        $repeat->incident->recipients()->with('user')->get()
            ->each(static fn (SosIncidentRecipient $recipient) => $delivery->deliverRepeat($recipient, $repeat));

        if ($repeat->exists) {
            $repeat->forceFill(['alerted_at' => now()])->save();
        }
    }
}
