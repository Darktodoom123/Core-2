<?php

namespace App\Shared\Assets\Models;

use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fleet\Models\AssetDocument;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Audit\Relations\AuditSubjectMorphOne;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $code
 * @property string $name
 * @property string $kind
 * @property string|null $subtype
 * @property AssetStatus $status
 * @property string|null $location
 * @property array<string, mixed>|null $specifications
 * @property string|null $registration_number
 * @property string|null $serial_number
 * @property Carbon|null $purchase_date
 * @property string|null $manufacturer
 * @property string|null $model
 * @property string|null $rated_capacity
 * @property string|null $capacity_unit
 * @property string|null $meter_type
 * @property string|null $meter_value
 * @property string|null $baseline_burn_rate
 * @property string|null $burn_rate_unit
 * @property-read Collection<int, MaintenanceWorkOrder> $maintenanceWorkOrders
 * @property-read Collection<int, Inspection> $inspections
 * @property-read Collection<int, DvirInspection> $dvirInspections
 * @property-read DvirInspection|null $latestDvirInspection
 * @property-read Collection<int, OperatorShift> $operatorShifts
 * @property-read OperatorShift|null $activeOperatorShift
 * @property-read MaintenanceWorkOrder|null $activeBlockingWorkOrder
 */
class OperationalAsset extends Model
{
    use SoftDeletes;

    /** Matches BR-AST-001 and WorkspaceAssetsQuery::SCOPE_KINDS. */
    public const FLEET_KINDS = ['truck', 'vehicle'];

    /** Matches BR-AST-001 and WorkspaceAssetsQuery::SCOPE_KINDS. */
    public const EQUIPMENT_KINDS = ['crane', 'mobile_crane', 'tower_crane', 'equipment'];

    protected $fillable = ['code', 'name', 'kind', 'subtype', 'status', 'location', 'specifications', 'registration_number', 'serial_number', 'purchase_date', 'manufacturer', 'model', 'rated_capacity', 'capacity_unit', 'meter_type', 'meter_value', 'baseline_burn_rate', 'burn_rate_unit'];

    protected function casts(): array
    {
        return ['status' => AssetStatus::class, 'specifications' => 'array', 'purchase_date' => 'date:Y-m-d', 'rated_capacity' => 'decimal:2', 'meter_value' => 'decimal:2', 'baseline_burn_rate' => 'decimal:2'];
    }

    /** @return HasMany<MaintenanceWorkOrder, $this> */
    public function maintenanceWorkOrders(): HasMany
    {
        return $this->hasMany(MaintenanceWorkOrder::class);
    }

    /** @return HasMany<Inspection, $this> */
    public function inspections(): HasMany
    {
        return $this->hasMany(Inspection::class);
    }

    /** @return HasMany<AssetDocument, $this> */
    public function documents(): HasMany
    {
        return $this->hasMany(AssetDocument::class, 'operational_asset_id');
    }

    /** @return HasMany<DvirInspection, $this> */
    public function dvirInspections(): HasMany
    {
        return $this->hasMany(DvirInspection::class, 'operational_asset_id');
    }

    /** @return HasOne<DvirInspection, $this> */
    public function latestDvirInspection(): HasOne
    {
        return $this->hasOne(DvirInspection::class, 'operational_asset_id')
            ->whereNotNull('completed_at')
            ->latestOfMany('completed_at');
    }

    /** @return HasMany<OperatorShift, $this> */
    public function operatorShifts(): HasMany
    {
        return $this->hasMany(OperatorShift::class, 'operational_asset_id');
    }

    /** @return HasOne<OperatorShift, $this> */
    public function activeOperatorShift(): HasOne
    {
        return $this->hasOne(OperatorShift::class, 'operational_asset_id')
            ->whereIn('status', [ShiftStatus::ACTIVE, ShiftStatus::ON_BREAK])
            ->latestOfMany('started_at');
    }

    /**
     * Who is on the unit now. A shift usually starts before the unit is
     * linked, so the shift's own unit is often empty; the open link is not.
     *
     * @return HasOne<UnitLink, $this>
     */
    public function openUnitLink(): HasOne
    {
        return $this->hasOne(UnitLink::class, 'operational_asset_id')
            ->whereNull('released_at')
            ->latestOfMany('linked_at');
    }

    /** @return HasOne<MaintenanceWorkOrder, $this> */
    public function activeBlockingWorkOrder(): HasOne
    {
        return $this->hasOne(MaintenanceWorkOrder::class, 'operational_asset_id')
            ->where('dispatch_blocking', true)
            ->whereNull('released_at')
            ->latestOfMany();
    }

    /** @return AuditSubjectMorphOne<AuditEvent, $this> */
    public function latestStatusChange(): AuditSubjectMorphOne
    {
        $instance = $this->newRelatedInstance(AuditEvent::class);
        $table = $instance->getTable();

        return (new AuditSubjectMorphOne(
            $instance->newQuery(),
            $this,
            $table.'.subject_type',
            $table.'.subject_id',
            $this->getKeyName(),
        ))
            ->where('action', 'asset.status_updated')
            ->latestOfMany('occurred_at');
    }

    /**
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->can(PermissionName::FleetViewAll->value) || $user->can(PermissionName::EquipmentViewAll->value)) {
            return $query;
        }

        return $query->whereExists(function ($assignment) use ($user): void {
            $assignment->selectRaw('1')
                ->from('dispatch_asset_assignments as asset_assignments')
                ->join('dispatch_personnel_assignments as personnel_assignments', 'personnel_assignments.dispatch_job_id', '=', 'asset_assignments.dispatch_job_id')
                ->whereColumn('asset_assignments.operational_asset_id', 'operational_assets.id')
                ->whereNull('asset_assignments.active_until')
                ->where('personnel_assignments.user_id', $user->id)
                ->whereNull('personnel_assignments.active_until');
        });
    }

    public function isStationary(): bool
    {
        $subtype = strtolower((string) $this->subtype);
        $kind = strtolower((string) $this->kind);

        return str_contains($subtype, 'tower')
            || str_contains($subtype, 'hoist')
            || str_contains($subtype, 'climbing')
            || $kind === 'tower_crane'
            || $kind === 'hoist';
    }

    public function requiresRoadTransit(): bool
    {
        return ! $this->isStationary();
    }
}
