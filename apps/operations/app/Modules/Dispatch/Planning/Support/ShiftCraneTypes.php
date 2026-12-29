<?php

declare(strict_types=1);

namespace App\Modules\Dispatch\Planning\Support;

use App\Modules\Assignment\Data\CraneTypeState;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectAllocation;
use Illuminate\Support\Collection;

/**
 * The crane types a shift has once its crew is saved. A shift that is not sent
 * takes the units its phase reserves then; a sent shift keeps its own.
 */
final class ShiftCraneTypes
{
    /**
     * @param  Collection<int, ProjectAllocation>  $allocations  of the shift's phase, with their assets
     * @return list<string>
     */
    public static function afterRosterSave(DispatchJob $job, Collection $allocations): array
    {
        if (! $job->status->acceptsNewAssignments()) {
            return CraneTypeState::typesOf($job);
        }

        $units = $allocations
            ->filter(static fn (ProjectAllocation $allocation): bool => $allocation->kind === 'reservation'
                && $job->scheduled_start !== null && $allocation->starts_at->lte($job->scheduled_start)
                && $job->scheduled_end !== null && $allocation->ends_at->gte($job->scheduled_end))
            ->map(static fn (ProjectAllocation $allocation) => $allocation->asset)
            ->unique('id')
            ->values();

        return CraneTypeCheck::types([
            ...$units->map(static fn ($unit): ?string => CraneTypeCheck::ofAsset($unit->kind, $unit->subtype))->all(),
            ...CraneTypeCheck::stillPlanned($job->resource_requirements, array_values($units->map(static fn ($unit): string => $unit->kind)->all())),
        ]);
    }
}
