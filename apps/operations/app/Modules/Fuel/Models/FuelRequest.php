<?php

namespace App\Modules\Fuel\Models;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $reference
 * @property int $requester_id
 * @property int|null $submitted_by
 * @property int|null $dispatch_job_id
 * @property int|null $operational_asset_id
 * @property int|null $operator_shift_id
 * @property string $quantity_litres
 * @property string $fuel_type
 * @property string $purpose
 * @property string $urgency
 * @property Carbon|null $needed_by
 * @property int|null $current_fuel_level_percent
 * @property FuelRequestStatus $status
 * @property int|null $reviewed_by
 * @property int|null $approved_by
 * @property int|null $verified_by
 * @property Carbon|null $reviewed_at
 * @property Carbon|null $approved_at
 * @property Carbon|null $verified_at
 * @property Carbon|null $withdrawn_at
 * @property string|null $withdrawal_reason
 * @property string|null $decision_reason
 * @property FuelSource|null $fuel_source
 * @property string|null $authorized_station_code
 * @property string|null $authorized_station_name
 * @property string|null $po_number
 * @property string|null $external_po_number
 * @property Carbon|null $po_issued_at
 * @property int|null $po_issued_by
 * @property Carbon|null $po_expires_at
 * @property int|null $po_validity_hours
 * @property int|null $cancelled_by
 * @property Carbon|null $cancelled_at
 * @property string|null $cancellation_reason
 * @property int|null $superseded_from_request_id
 * @property User $requester
 * @property User|null $submitter
 * @property User|null $reviewer
 * @property User|null $approver
 * @property User|null $verifier
 * @property User|null $poIssuer
 * @property User|null $canceller
 * @property FuelRequest|null $supersededFrom
 * @property FuelRequest|null $supersededBy
 * @property Collection<int, FuelRequest> $reissuedRequests
 * @property DispatchJob|null $job
 * @property OperationalAsset|null $asset
 * @property OperatorShift|null $shift
 * @property Collection<int, FuelLog> $logs
 */
class FuelRequest extends Model
{
    protected $fillable = [
        'reference',
        'requester_id',
        'submitted_by',
        'dispatch_job_id',
        'operational_asset_id',
        'operator_shift_id',
        'quantity_litres',
        'fuel_type',
        'purpose',
        'urgency',
        'needed_by',
        'current_fuel_level_percent',
        'status',
        'reviewed_by',
        'approved_by',
        'verified_by',
        'reviewed_at',
        'approved_at',
        'verified_at',
        'withdrawn_at',
        'withdrawal_reason',
        'decision_reason',
        'fuel_source',
        'authorized_station_code',
        'authorized_station_name',
        'po_number',
        'external_po_number',
        'po_issued_at',
        'po_issued_by',
        'po_expires_at',
        'po_validity_hours',
        'cancelled_by',
        'cancelled_at',
        'cancellation_reason',
        'superseded_from_request_id',
    ];

    protected function casts(): array
    {
        return [
            'status' => FuelRequestStatus::class,
            'fuel_source' => FuelSource::class,
            'quantity_litres' => 'decimal:2',
            'needed_by' => 'datetime',
            'current_fuel_level_percent' => 'integer',
            'reviewed_at' => 'datetime',
            'approved_at' => 'datetime',
            'verified_at' => 'datetime',
            'withdrawn_at' => 'datetime',
            'po_issued_at' => 'datetime',
            'po_expires_at' => 'datetime',
            'po_validity_hours' => 'integer',
            'cancelled_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requester_id');
    }

    /** @return BelongsTo<User, $this> */
    public function submitter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'submitted_by');
    }

    /**
     * BR-FUL-014 self-action guard: an actor who is either the requester or the
     * submitter on behalf of a requester cannot approve, verify, extend, reissue,
     * or proxy-log that same request.
     */
    public function isSelfActor(User $actor): bool
    {
        return (int) $this->requester_id === (int) $actor->id
            || ($this->submitted_by !== null && (int) $this->submitted_by === (int) $actor->id);
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /** @return BelongsTo<User, $this> */
    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    /** @return BelongsTo<User, $this> */
    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    /** @return BelongsTo<User, $this> */
    public function poIssuer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'po_issued_by');
    }

    /** @return BelongsTo<User, $this> */
    public function canceller(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by');
    }

    /** @return BelongsTo<FuelRequest, $this> */
    public function supersededFrom(): BelongsTo
    {
        return $this->belongsTo(self::class, 'superseded_from_request_id');
    }

    /** @return HasMany<FuelRequest, $this> */
    public function reissuedRequests(): HasMany
    {
        return $this->hasMany(self::class, 'superseded_from_request_id');
    }

    /** @return HasOne<FuelRequest, $this> */
    public function supersededBy(): HasOne
    {
        return $this->hasOne(self::class, 'superseded_from_request_id')->latestOfMany();
    }

    /** @return BelongsTo<DispatchJob, $this> */
    public function job(): BelongsTo
    {
        return $this->belongsTo(DispatchJob::class, 'dispatch_job_id');
    }

    /** @return BelongsTo<OperationalAsset, $this> */
    public function asset(): BelongsTo
    {
        return $this->belongsTo(OperationalAsset::class, 'operational_asset_id');
    }

    /** @return BelongsTo<OperatorShift, $this> */
    public function shift(): BelongsTo
    {
        return $this->belongsTo(OperatorShift::class, 'operator_shift_id');
    }

    /** @return HasMany<FuelLog, $this> */
    public function logs(): HasMany
    {
        return $this->hasMany(FuelLog::class);
    }

    public function isPoExpired(): bool
    {
        return $this->fuel_source === FuelSource::PetronPartner
            && $this->po_number !== null
            && $this->status === FuelRequestStatus::Verified
            && $this->po_expires_at !== null
            && $this->po_expires_at->lte(now());
    }

    /**
     * @param  Builder<FuelRequest>  $query
     * @return Builder<FuelRequest>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $user->can(PermissionName::FuelViewAll->value) ? $query : $query->where('requester_id', $user->id);
    }
}
