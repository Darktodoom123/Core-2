<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Modules\Dvir\Enums\DvirInspectionOutcome;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\OperationalAsset;
use Generator;
use Illuminate\Database\Eloquent\Builder;

/** The Inspections report as a file: the operators' checks first, then the workshop inspections. */
final class InspectionsExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::Inspections;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::FleetViewAll->value) || $actor->can(PermissionName::EquipmentViewAll->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Time the inspection was completed';
    }

    public function headers(): array
    {
        return ['Record', 'Kind', 'Type', 'Asset Code', 'Asset Name', 'Result', 'Critical Defects', 'Checked By', 'Dispatch Reference', 'Completed At'];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->operatorChecks($actor, $filters)->count() + $this->workshop($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        $checks = $this->operatorChecks($actor, $filters)->with(['operationalAsset:id,code,name', 'dispatchJob:id,reference', 'checks']);
        foreach ($checks->orderBy('completed_at')->orderBy('id')->lazy(500) as $check) {
            yield [
                $check->reference, 'Operator check', $check->inspection_type->label(), $check->operationalAsset?->code, $check->operationalAsset?->name,
                self::result($check->outcome()), (int) $check->critical_defects_count, $check->inspector_name, $check->dispatchJob?->reference,
                self::manila($check->completed_at),
            ];
        }

        $inspections = $this->workshop($actor, $filters)->with(['asset:id,code,name', 'technician:id,name']);
        foreach ($inspections->orderBy('completed_at')->orderBy('id')->lazy(500) as $inspection) {
            yield [
                "INSP-{$inspection->id}", 'Workshop inspection', ucfirst(str_replace('_', ' ', (string) $inspection->type)), $inspection->asset?->code, $inspection->asset?->name,
                ucfirst((string) $inspection->result), null, $inspection->technician?->name, null, self::manila($inspection->completed_at),
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        return [
            ['Operator checks', $this->operatorChecks($actor, $filters)->count()],
            ['Operator checks with a defect', $this->operatorChecks($actor, $filters)
                ->where(static fn (Builder $defect) => $defect->where('has_defects', true)->orWhere('critical_defects_count', '>', 0))->count()],
            ['Operator checks with a critical defect', $this->operatorChecks($actor, $filters)->where('critical_defects_count', '>', 0)->count()],
            ['Workshop inspections', $this->workshop($actor, $filters)->count()],
            ['Workshop inspections failed', $this->workshop($actor, $filters)->where('result', 'failed')->count()],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<DvirInspection>
     */
    private function operatorChecks(User $actor, array $filters): Builder
    {
        $query = DvirInspection::query()->whereNotNull('completed_at')->whereIn('operational_asset_id', $this->assets($actor, $filters));

        return $this->applyDateFilters($query, $filters, 'completed_at');
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<Inspection>
     */
    private function workshop(User $actor, array $filters): Builder
    {
        $query = Inspection::query()->whereNotNull('completed_at')->whereIn('operational_asset_id', $this->assets($actor, $filters));

        return $this->applyDateFilters($query, $filters, 'completed_at');
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<OperationalAsset>
     */
    private function assets(User $actor, array $filters): Builder
    {
        $assets = OperationalAsset::query()->select('id')->visibleTo($actor);
        WorkspaceAssetsQuery::applyScope($assets, self::text($filters, 'scope', 'all'));

        return $assets;
    }

    private static function result(DvirInspectionOutcome $outcome): string
    {
        return match ($outcome) {
            DvirInspectionOutcome::PASSED => 'Passed',
            DvirInspectionOutcome::DEFECT_FLAGGED => 'Defect found',
            DvirInspectionOutcome::CRITICAL_DEFECT => 'Critical defect',
            DvirInspectionOutcome::INCOMPLETE => 'Not finished',
        };
    }
}
