<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Which assigned units are really at their job's site (FR-FLT-006): the crew recorded the
 * arrival, and the unit was already on the job then. A planned, late or travelling job,
 * or a unit that joined after the arrival, says nothing about where the unit is.
 */
final class UnitsAtJobSite
{
    /**
     * @param  Collection<int, DispatchAssetAssignment>  $assignments  with their job loaded
     * @return array<int, true> keyed by assignment id
     */
    public static function among(Collection $assignments): array
    {
        $arrived = $assignments->filter(static function (DispatchAssetAssignment $assignment): bool {
            // A soft-deleted job leaves the relation null despite its non-null PHPDoc type.
            $job = $assignment->getRelationValue('job');

            return $job instanceof DispatchJob && $job->status->isOnSite();
        });
        if ($arrived->isEmpty()) {
            return [];
        }

        $arrivedAt = self::arrivalTimes(array_values(array_unique(
            $arrived->map(static fn (DispatchAssetAssignment $assignment): int => (int) $assignment->dispatch_job_id)->all(),
        )));

        $atSite = [];
        foreach ($arrived as $assignment) {
            $arrival = $arrivedAt[(int) $assignment->dispatch_job_id] ?? null;

            if ($arrival === null || $assignment->created_at === null || $assignment->created_at->lessThanOrEqualTo($arrival)) {
                $atSite[(int) $assignment->id] = true;
            }
        }

        return $atSite;
    }

    /**
     * @param  list<int>  $jobIds
     * @return array<int, CarbonInterface|null> the last recorded arrival, keyed by job id
     */
    private static function arrivalTimes(array $jobIds): array
    {
        $events = AuditEvent::query()
            ->where('subject_type', (new DispatchJob)->getMorphClass())
            ->whereIn('subject_id', array_map(strval(...), $jobIds))
            ->where('action', 'dispatch.status_updated')
            ->where('after->status', DispatchStatus::Arrived->value)
            ->orderBy('id')
            ->get(['id', 'subject_id', 'occurred_at']);

        $arrivedAt = [];
        foreach ($events as $event) {
            $arrivedAt[(int) $event->getAttribute('subject_id')] = $event->occurred_at;
        }

        return $arrivedAt;
    }
}
