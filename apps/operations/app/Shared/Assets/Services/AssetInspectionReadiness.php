<?php

namespace App\Shared\Assets\Services;

use App\Modules\Dvir\Models\DvirInspection;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Collection;

final class AssetInspectionReadiness
{
    /**
     * Activation requires a completed passing workshop inspection. A clean DVIR
     * cannot establish or restore workshop clearance, while a later defective
     * DVIR invalidates it until a subsequent passing workshop inspection.
     *
     * @param  Collection<int, Inspection>  $inspections
     */
    public function lacksPassingClearance(
        Collection $inspections,
        ?DvirInspection $latestDvir,
        ?DvirInspection $latestDefectiveDvir = null,
    ): bool {
        $latestLegacy = $inspections
            ->filter(static fn (Inspection $inspection): bool => $inspection->completed_at !== null)
            ->sortByDesc('completed_at')
            ->first();

        if ($latestLegacy === null || $latestLegacy->result !== 'passed') {
            return true;
        }

        if ($this->isDefectiveAfter($latestDvir, $latestLegacy)) {
            return true;
        }

        return $this->isDefectiveAfter($latestDefectiveDvir, $latestLegacy);
    }

    /**
     * Planning can include an asset awaiting its first workshop inspection,
     * but must reject one with recorded failed or defective safety evidence.
     *
     * @param  Collection<int, Inspection>  $inspections
     */
    public function hasUnsafeEvidence(
        Collection $inspections,
        ?DvirInspection $latestDvir,
        ?DvirInspection $latestDefectiveDvir = null,
    ): bool {
        $latestLegacy = $inspections
            ->filter(static fn (Inspection $inspection): bool => $inspection->completed_at !== null)
            ->sortByDesc('completed_at')
            ->first();

        if ($latestLegacy !== null && $latestLegacy->result !== 'passed') {
            return true;
        }

        if ($this->isDefectiveAfter($latestDvir, $latestLegacy)) {
            return true;
        }

        return $this->isDefectiveAfter($latestDefectiveDvir, $latestLegacy);
    }

    /** A clean DVIR after a defective one does not undo it, so the defective one is looked up too. */
    public function latestDefectiveDvir(OperationalAsset $asset): ?DvirInspection
    {
        return $asset->dvirInspections()
            ->whereNotNull('completed_at')
            ->where(static function ($query): void {
                $query->where('has_defects', true)->orWhere('critical_defects_count', '>', 0);
            })
            ->latest('completed_at')
            ->first();
    }

    private function isDefectiveAfter(?DvirInspection $dvir, ?Inspection $latestLegacy): bool
    {
        if ($dvir === null) {
            return false;
        }

        if (! $dvir->has_defects && $dvir->critical_defects_count <= 0) {
            return false;
        }

        return $latestLegacy === null || $dvir->completed_at->greaterThan($latestLegacy->completed_at);
    }
}
