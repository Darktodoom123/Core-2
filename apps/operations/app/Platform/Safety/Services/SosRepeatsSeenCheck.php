<?php

declare(strict_types=1);

namespace App\Platform\Safety\Services;

use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use Illuminate\Validation\ValidationException;

/** Nobody closes a press of SOS that they have not seen (BR-SOS-009). */
final class SosRepeatsSeenCheck
{
    private const string TIMEZONE = 'Asia/Manila';

    /** Call it with the incident row locked: a press that waits for the lock then starts a new incident. */
    public function assertSeen(SosIncident $incident, ?int $seenRepeats): void
    {
        if (! SosIncidentRepeat::isReady()) {
            return;
        }

        $count = $incident->repeats()->count();
        if ($count === 0 || $count === $seenRepeats) {
            return;
        }

        $pressedAt = $incident->repeats()->latest('id')->firstOrFail()->received_at->timezone(self::TIMEZONE);
        $time = $pressedAt->isSameDay(now(self::TIMEZONE)) ? $pressedAt->format('H:i') : $pressedAt->format('H:i \o\n j M');

        throw ValidationException::withMessages([
            'repeat_count' => "The operator pressed SOS again at {$time}. Read it before you close this.",
        ]);
    }
}
