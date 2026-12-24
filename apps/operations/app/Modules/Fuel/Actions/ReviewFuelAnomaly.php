<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Models\FuelLog;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** A verifier reviews a fuel variance anomaly without erasing the original flag. */
final class ReviewFuelAnomaly
{
    public function __construct(private readonly RecordAuditEvent $audit) {}

    public function handle(User $actor, FuelLog $log, ?string $note = null): FuelLog
    {
        if (! $actor->can(PermissionName::FuelVerify->value)) {
            throw new AuthorizationException;
        }

        return DB::transaction(function () use ($actor, $log, $note): FuelLog {
            /** @var FuelLog $locked */
            $locked = FuelLog::query()->with('request')->lockForUpdate()->findOrFail($log->id);

            // BR-FUL-014: requester, submitter, and log recorder cannot review anomalies on their own request or log.
            if ($locked->request->isSelfActor($actor) || (int) $locked->recorded_by === (int) $actor->id) {
                throw new AuthorizationException;
            }

            if (! $locked->requiresAnomalyReview()) {
                throw ValidationException::withMessages([
                    'anomaly' => 'This fuel log has no unreviewed anomaly waiting for review.',
                ]);
            }

            $reviewNote = $note !== null && trim($note) !== '' ? trim($note) : null;

            $locked->update([
                'anomaly_reviewed_by' => $actor->id,
                'anomaly_reviewed_at' => now(),
                'anomaly_review_note' => $reviewNote,
            ]);

            $this->audit->handle(
                $actor,
                $locked,
                'fuel.anomaly_reviewed',
                null,
                [
                    'is_anomaly' => (bool) $locked->is_anomaly,
                    'anomaly_reason' => $locked->anomaly_reason,
                ],
                $reviewNote,
            );

            return $locked->refresh();
        });
    }
}
