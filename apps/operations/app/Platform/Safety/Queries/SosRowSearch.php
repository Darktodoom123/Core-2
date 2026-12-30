<?php

declare(strict_types=1);

namespace App\Platform\Safety\Queries;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Support\LikePattern;
use Illuminate\Database\Eloquent\Builder;

/**
 * Finds incidents by what a history row shows: reference, reporter, job, unit and reason.
 * Job, unit and reason are those of the newest press, as SosPresses works them out.
 */
final class SosRowSearch
{
    /** @param Builder<SosIncident> $query */
    public function apply(Builder $query, string $term): void
    {
        $pattern = LikePattern::contains($term);
        $repeats = SosIncidentRepeat::isReady();
        $job = $this->currentJob($repeats);

        $query->where(function (Builder $matches) use ($pattern, $term, $repeats, $job): void {
            $matches->whereRaw("LOWER(sos_incidents.reference) LIKE ? ESCAPE '!'", [$pattern])
                // A row without a reference shows the start of its id.
                ->orWhere(static fn (Builder $unnamed) => $unnamed->whereNull('sos_incidents.reference')
                    ->whereRaw("CAST(sos_incidents.id AS TEXT) LIKE ? ESCAPE '!'", [$pattern]))
                ->orWhereIn('reporter_id', User::query()->select('id')->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]))
                ->orWhereExists(DispatchJob::query()->selectRaw('1')
                    ->whereRaw("dispatch_jobs.id = {$job}")
                    ->whereRaw("LOWER(dispatch_jobs.reference) LIKE ? ESCAPE '!'", [$pattern]))
                ->orWhereExists(OperationalAsset::query()->selectRaw('1')
                    ->whereRaw('operational_assets.id = '.$this->currentUnit($repeats, $job))
                    ->whereRaw("LOWER(operational_assets.code) LIKE ? ESCAPE '!'", [$pattern]));
            $this->matchReason($matches, $term, $repeats);
        });
    }

    /** @return literal-string */
    private function currentJob(bool $repeats): string
    {
        return $repeats
            ? 'COALESCE('.$this->newest('dispatch_job_id', 'dispatch_job_id IS NOT NULL').', sos_incidents.dispatch_job_id)'
            : 'sos_incidents.dispatch_job_id';
    }

    /**
     * The unit named last, unless that was for another job than the one shown.
     *
     * @param  literal-string  $job
     * @return literal-string
     */
    private function currentUnit(bool $repeats, string $job): string
    {
        if (! $repeats) {
            return 'sos_incidents.operational_asset_id';
        }

        $named = 'operational_asset_id IS NOT NULL';
        $unit = $this->newest('operational_asset_id', $named);
        $unitJob = $this->newest('COALESCE(dispatch_job_id, 0)', $named);
        $repeatJob = $this->newest('dispatch_job_id', 'dispatch_job_id IS NOT NULL');

        return "(CASE WHEN {$unitJob} = COALESCE({$job}, 0) THEN {$unit}"
            ." WHEN {$repeatJob} IS NULL OR COALESCE(sos_incidents.dispatch_job_id, 0) = COALESCE({$job}, 0)"
            .' THEN sos_incidents.operational_asset_id END)';
    }

    /**
     * @param  literal-string  $column
     * @param  literal-string  $condition
     * @return literal-string
     */
    private function newest(string $column, string $condition): string
    {
        return "(SELECT {$column} FROM sos_incident_repeats"
            ." WHERE sos_incident_repeats.sos_incident_id = sos_incidents.id AND {$condition}"
            .' ORDER BY sos_incident_repeats.id DESC LIMIT 1)';
    }

    /** @param Builder<SosIncident> $matches */
    private function matchReason(Builder $matches, string $term, bool $repeats): void
    {
        $needle = mb_strtolower(trim($term));
        $categories = array_values(array_map(
            static fn (SosIncidentCategory $category): string => $category->value,
            array_filter(SosIncidentCategory::cases(), static fn (SosIncidentCategory $category): bool => str_contains(mb_strtolower($category->label()), $needle)
                || str_contains(str_replace('_', ' ', $category->value), $needle)),
        ));
        if ($categories === []) {
            return;
        }

        $unclassified = SosIncidentCategory::Unclassified->value;
        $current = $repeats
            ? 'COALESCE('.$this->newest('category', "category <> '{$unclassified}'").', sos_incidents.category)'
            : 'sos_incidents.category';
        $places = implode(', ', array_fill(0, count($categories), '?'));

        $matches->orWhereRaw("{$current} IN ({$places})", $categories);
    }
}
