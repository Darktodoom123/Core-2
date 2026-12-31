<?php

declare(strict_types=1);

namespace App\Platform\Safety\Models;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;

/**
 * Another press of SOS while the operator's incident is still open (BR-SOS-009).
 *
 * @property int $id
 * @property string $sos_incident_id
 * @property string $command_id
 * @property int|null $dispatch_job_id
 * @property int|null $operational_asset_id
 * @property SosIncidentCategory $category
 * @property string|null $worker_note
 * @property Carbon $device_activated_at
 * @property Carbon $received_at
 * @property string|null $latitude
 * @property string|null $longitude
 * @property string|null $accuracy_metres
 * @property Carbon|null $location_captured_at
 * @property Carbon|null $location_pruned_at
 * @property bool $reopened_incident
 * @property bool $alerts_responders
 * @property Carbon|null $alerted_at
 */
final class SosIncidentRepeat extends Model
{
    /**
     * An SOS must work when the code is deployed before the migration has run, or after it is
     * rolled back. Asked every time: a remembered answer would outlive the table in a worker.
     */
    public static function isReady(): bool
    {
        return Schema::hasTable('sos_incident_repeats');
    }

    protected $fillable = [
        'sos_incident_id', 'command_id', 'dispatch_job_id', 'operational_asset_id', 'category', 'worker_note',
        'device_activated_at', 'received_at', 'latitude', 'longitude', 'accuracy_metres', 'location_captured_at',
        'location_pruned_at', 'reopened_incident', 'alerts_responders', 'alerted_at',
    ];

    protected function casts(): array
    {
        return [
            'category' => SosIncidentCategory::class,
            'device_activated_at' => 'datetime',
            'received_at' => 'datetime',
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'accuracy_metres' => 'decimal:2',
            'location_captured_at' => 'datetime',
            'location_pruned_at' => 'datetime',
            'reopened_incident' => 'boolean',
            'alerts_responders' => 'boolean',
            'alerted_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<SosIncident, $this> */
    public function incident(): BelongsTo
    {
        return $this->belongsTo(SosIncident::class, 'sos_incident_id');
    }

    /** @return BelongsTo<DispatchJob, $this> */
    public function dispatchJob(): BelongsTo
    {
        return $this->belongsTo(DispatchJob::class, 'dispatch_job_id');
    }

    /** @return BelongsTo<OperationalAsset, $this> */
    public function operationalAsset(): BelongsTo
    {
        return $this->belongsTo(OperationalAsset::class, 'operational_asset_id');
    }
}
