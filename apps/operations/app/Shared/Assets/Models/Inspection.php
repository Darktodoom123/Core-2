<?php

namespace App\Shared\Assets\Models;

use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property Carbon|null $completed_at
 * @property array<array-key, mixed>|null $checklist
 */
class Inspection extends Model
{
    protected $fillable = ['operational_asset_id', 'technician_id', 'type', 'result', 'checklist', 'findings', 'completed_at'];

    protected function casts(): array
    {
        return ['checklist' => 'array', 'completed_at' => 'datetime'];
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
}
