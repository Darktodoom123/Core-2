<?php

declare(strict_types=1);

namespace App\Platform\Safety\ViewModels;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/**
 * The first press of an SOS and every press after it (BR-SOS-009). The saved
 * first details stay as they are; the office sees the newest position, job,
 * unit and reason, also after the incident is closed.
 */
final class SosPresses
{
    private const int MAX_LISTED_REPEATS = 10;

    /** @var Collection<int, SosIncidentRepeat> The newest repeats, oldest first. */
    private readonly Collection $listed;

    public function __construct(private readonly Model $incident)
    {
        $repeats = $incident instanceof SosIncident && $incident->relationLoaded('repeats') ? $incident->repeats : collect();
        $this->listed = $repeats->sortBy('id')->values()->toBase();
    }

    /**
     * Reads the presses that are listed and one repeat for each newest detail, however often SOS was pressed.
     *
     * @param  Collection<int, covariant Model>  $incidents
     */
    public static function load(Collection $incidents): void
    {
        if (! $incidents instanceof EloquentCollection || $incidents->isEmpty() || ! SosIncidentRepeat::isReady()) {
            return;
        }

        $incidents->loadCount('repeats')->load([
            'repeats' => static fn ($repeats) => $repeats->latest('id')->limit(self::MAX_LISTED_REPEATS),
            'repeats.dispatchJob:id,reference',
            'repeats.operationalAsset:id,code',
            'newestRepeatWithJob.dispatchJob:id,reference,title,site',
            'newestRepeatWithJob.dispatchJob.assetAssignments' => static fn ($assignments) => $assignments
                ->where(static fn ($open) => $open->whereNull('active_until')->orWhere('active_until', '>', now())),
            'newestRepeatWithJob.dispatchJob.assetAssignments.asset:id,code,name',
            'newestRepeatWithUnit.operationalAsset:id,code,name',
            'newestRepeatWithCategory',
            'newestRepeatWithLocation',
        ]);
    }

    public function currentDispatch(): ?DispatchJob
    {
        $repeat = $this->newest('newestRepeatWithJob');

        return ($repeat === null ? null : $this->related($repeat, 'dispatchJob', DispatchJob::class))
            ?? $this->related($this->incident, 'dispatchJob', DispatchJob::class);
    }

    /** The unit named last, unless that was for another job than the one shown. */
    public function currentAsset(): ?OperationalAsset
    {
        $jobId = $this->currentDispatch()?->id;
        $repeat = $this->newest('newestRepeatWithUnit');
        if ($repeat !== null && $repeat->dispatch_job_id === $jobId) {
            return $this->related($repeat, 'operationalAsset', OperationalAsset::class);
        }

        return $this->newest('newestRepeatWithJob') === null || $this->incident->getAttribute('dispatch_job_id') === $jobId
            ? $this->related($this->incident, 'operationalAsset', OperationalAsset::class)
            : null;
    }

    /** The press, or the incident itself, that holds the newest position, also when that was cleared since. */
    public function currentlyLocated(): Model
    {
        $repeat = $this->newest('newestRepeatWithLocation');
        $firstCapturedAt = $this->incident->getAttribute('location_captured_at');

        return $repeat === null || ($firstCapturedAt !== null && $firstCapturedAt->greaterThan($repeat->location_captured_at))
            ? $this->incident
            : $repeat;
    }

    /** A named reason is never replaced by "unclassified" (BR-SOS-002). */
    public function currentlyCategorised(): Model
    {
        return $this->newest('newestRepeatWithCategory') ?? $this->incident;
    }

    public function lastRepeatAt(): ?string
    {
        return $this->listed->last()?->received_at->toIso8601String();
    }

    public function repeatCount(): int
    {
        return (int) $this->incident->getAttribute('repeats_count');
    }

    /**
     * Empty until SOS is pressed again: one press is the incident itself.
     *
     * @return list<array{at: string, category: string, note: string|null, dispatch_reference: string|null, unit_code: string|null}>
     */
    public function list(): array
    {
        if ($this->listed->isEmpty() || ! $this->incident instanceof SosIncident) {
            return [];
        }

        return [
            $this->press($this->incident),
            ...$this->listed->map($this->press(...))->all(),
        ];
    }

    /** @return array{at: string, category: string, note: string|null, dispatch_reference: string|null, unit_code: string|null} */
    private function press(SosIncident|SosIncidentRepeat $press): array
    {
        return [
            'at' => $press->received_at->toIso8601String(),
            'category' => $press->category->label(),
            'note' => $press->worker_note,
            'dispatch_reference' => $this->related($press, 'dispatchJob', DispatchJob::class)?->reference,
            'unit_code' => $this->related($press, 'operationalAsset', OperationalAsset::class)?->code,
        ];
    }

    private function newest(string $relation): ?SosIncidentRepeat
    {
        return $this->related($this->incident, $relation, SosIncidentRepeat::class);
    }

    /**
     * @template TRelated of Model
     *
     * @param  class-string<TRelated>  $type
     * @return TRelated|null
     */
    private function related(Model $model, string $relation, string $type): ?Model
    {
        $value = $model->relationLoaded($relation) ? $model->getRelationValue($relation) : null;

        return $value instanceof $type ? $value : null;
    }
}
