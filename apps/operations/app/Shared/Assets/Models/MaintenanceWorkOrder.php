<?php

namespace App\Shared\Assets\Models;

use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\MaintenanceWorkOrderStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $operational_asset_id
 * @property string $defect
 * @property string $status
 * @property bool $dispatch_blocking
 * @property Carbon|null $scheduled_at
 * @property Carbon|null $completed_at
 * @property Carbon|null $released_at
 * @property Carbon|null $next_due_at
 * @property OperationalAsset $asset
 */
class MaintenanceWorkOrder extends Model
{
    protected $fillable = ['operational_asset_id', 'technician_id', 'status', 'defect', 'work_performed', 'parts', 'dispatch_blocking', 'completed_at', 'released_at', 'scheduled_at', 'next_due_at', 'remarks', 'release_verified_by', 'release_checklist', 'release_override_reason'];

    protected function casts(): array
    {
        return [
            'work_performed' => 'array',
            'parts' => 'array',
            'dispatch_blocking' => 'boolean',
            'completed_at' => 'datetime',
            'released_at' => 'datetime',
            'scheduled_at' => 'datetime',
            'next_due_at' => 'datetime',
            'release_checklist' => 'array',
        ];
    }

    /**
     * Open blocking orders with a recorded repair: what a post-repair inspection must confirm (BR-AST-004).
     *
     * @param  Builder<MaintenanceWorkOrder>  $query
     */
    public function scopeRepairedAndBlocking(Builder $query): void
    {
        $query->where('dispatch_blocking', true)->whereNull('released_at')->whereNotNull('completed_at');
    }

    public function statusEnum(): ?MaintenanceWorkOrderStatus
    {
        return MaintenanceWorkOrderStatus::tryFrom((string) $this->status);
    }

    /** @return BelongsTo<OperationalAsset, $this> */
    public function asset(): BelongsTo
    {
        return $this->belongsTo(OperationalAsset::class, 'operational_asset_id');
    }

    /** @return BelongsTo<User, $this> */
    public function technician(): BelongsTo
    {
        return $this->belongsTo(User::class, 'technician_id');
    }

    /** @return BelongsTo<User, $this> */
    public function releaseVerifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'release_verified_by');
    }
}
