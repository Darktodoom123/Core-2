<?php

namespace App\Platform\Safety\Actions;

use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Events\SosIncidentChanged;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Platform\Safety\Services\SosRepeatsSeenCheck;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelSosIncident
{
    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly SosRepeatsSeenCheck $repeats,
    ) {}

    /** @param int|null $seenRepeats how many repeated presses the person who cancels has seen */
    public function handle(User $actor, SosIncident $incident, string $reason, ?int $seenRepeats = null): SosIncident
    {
        $updated = DB::transaction(function () use ($actor, $incident, $reason, $seenRepeats): SosIncident {
            $incident = SosIncident::query()->whereKey($incident->id)->lockForUpdate()->firstOrFail();
            if ($incident->status->isTerminal()) {
                throw ValidationException::withMessages(['status' => 'A terminal SOS incident cannot be cancelled again.']);
            }
            if ($incident->reporter_id === $actor->id && SosIncidentRepeat::isReady() && $incident->repeats()->exists()) {
                throw ValidationException::withMessages(['status' => 'SOS was pressed more than once, so the alert is still active. Tell your manager if it was a false alarm.']);
            }

            $this->repeats->assertSeen($incident, $seenRepeats);

            $before = $incident->auditSnapshot();
            $incident->forceFill([
                'status' => SosIncidentStatus::Cancelled,
                'cancelled_by' => $actor->id,
                'cancelled_at' => now(),
                'cancellation_reason' => $reason,
                'version' => $incident->version + 1,
            ])->save();
            $this->audit->handle($actor, $incident, 'safety.sos_cancelled', $before, $incident->auditSnapshot(), $reason);

            return $incident->fresh();
        }, 3);

        DB::afterCommit(fn () => SosIncidentChanged::dispatch($updated, 'cancelled'));

        return $updated;
    }
}
