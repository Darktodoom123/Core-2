<?php

declare(strict_types=1);

namespace App\Platform\Safety\Data;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use Carbon\CarbonInterface;

/** What an alert says: the newest job, reason and time of all presses, else those of the first (BR-SOS-009). */
final readonly class SosNewestDetails
{
    private function __construct(
        public ?DispatchJob $job,
        public SosIncidentCategory $category,
        public CarbonInterface $receivedAt,
        public bool $hasCoordinates,
    ) {}

    /** @param SosIncidentRepeat|null $unsaved a press that could not be stored */
    public static function of(SosIncident $incident, ?SosIncidentRepeat $unsaved = null): self
    {
        $isStored = SosIncidentRepeat::isReady();
        $withJob = $isStored ? $incident->newestRepeatWithJob : $unsaved;
        $withCategory = $isStored ? $incident->newestRepeatWithCategory : $unsaved;
        $newest = $isStored ? $incident->repeats()->latest('id')->first() : $unsaved;
        $isNamed = $withCategory !== null && $withCategory->category !== SosIncidentCategory::Unclassified;

        return new self(
            $withJob->dispatchJob ?? $incident->dispatchJob,
            $isNamed ? $withCategory->category : $incident->category,
            $newest->received_at ?? $incident->received_at,
            $incident->latitude !== null && $incident->longitude !== null && $incident->location_pruned_at === null
                || $isStored && $incident->newestRepeatWithLocation?->latitude !== null,
        );
    }
}
