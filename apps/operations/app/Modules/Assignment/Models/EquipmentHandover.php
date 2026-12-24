<?php

namespace App\Modules\Assignment\Models;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * Durable custody record for an operator-to-relief equipment handover.
 * Secrets (handover token and PIN) are stored only as cryptographic hashes.
 *
 * @property int $id
 * @property int $dispatch_job_id
 * @property int $outgoing_user_id
 * @property int|null $relief_user_id
 * @property string $asset_code
 * @property string $handover_token_hash
 * @property string $pin_hash
 * @property int $wrong_pin_attempts
 * @property array<string, mixed> $payload
 * @property Carbon $expires_at
 * @property Carbon|null $claimed_at
 * @property int|null $claimed_by
 * @property Carbon|null $cancelled_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read DispatchJob $job
 * @property-read User $outgoingUser
 * @property-read User|null $reliefUser
 * @property-read User|null $claimer
 */
class EquipmentHandover extends Model
{
    protected $fillable = [
        'dispatch_job_id',
        'outgoing_user_id',
        'relief_user_id',
        'asset_code',
        'handover_token_hash',
        'pin_hash',
        'wrong_pin_attempts',
        'payload',
        'expires_at',
        'claimed_at',
        'claimed_by',
        'cancelled_at',
    ];

    protected $hidden = [
        'handover_token_hash',
        'pin_hash',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'dispatch_job_id' => 'integer',
            'outgoing_user_id' => 'integer',
            'relief_user_id' => 'integer',
            'wrong_pin_attempts' => 'integer',
            'payload' => 'array',
            'expires_at' => 'datetime',
            'claimed_at' => 'datetime',
            'claimed_by' => 'integer',
            'cancelled_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<DispatchJob, $this> */
    public function job(): BelongsTo
    {
        return $this->belongsTo(DispatchJob::class, 'dispatch_job_id');
    }

    /** @return BelongsTo<User, $this> */
    public function outgoingUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'outgoing_user_id');
    }

    /** @return BelongsTo<User, $this> */
    public function reliefUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'relief_user_id');
    }

    /** @return BelongsTo<User, $this> */
    public function claimer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'claimed_by');
    }

    /**
     * Unclaimed and uncancelled handovers (including rows that may have elapsed expiry).
     *
     * @param  Builder<EquipmentHandover>  $query
     * @return Builder<EquipmentHandover>
     */
    public function scopePending(Builder $query): Builder
    {
        return $query
            ->whereNull('claimed_at')
            ->whereNull('cancelled_at');
    }

    /**
     * Active handovers that are unclaimed, uncancelled, and not yet expired.
     *
     * @param  Builder<EquipmentHandover>  $query
     * @return Builder<EquipmentHandover>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query
            ->pending()
            ->where('expires_at', '>', now());
    }

    public function isExpired(?CarbonInterface $at = null): bool
    {
        return $this->expires_at->lessThanOrEqualTo($at ?? now());
    }

    /**
     * Cancel pending handovers for a dispatch job, optionally narrowed to a
     * specific outgoing operator and/or asset code. Locks rows in ascending ID order.
     */
    public static function cancelPendingForJob(int $jobId, ?int $outgoingUserId = null, ?string $assetCode = null): int
    {
        $normalizedAssetCode = $assetCode !== null ? Str::upper(trim($assetCode)) : null;
        if ($normalizedAssetCode === '') {
            $normalizedAssetCode = null;
        }

        $query = self::query()
            ->where('dispatch_job_id', $jobId)
            ->pending();

        if ($outgoingUserId !== null || $normalizedAssetCode !== null) {
            $query->where(static function (Builder $match) use ($outgoingUserId, $normalizedAssetCode): void {
                if ($outgoingUserId !== null) {
                    $match->where('outgoing_user_id', $outgoingUserId);
                }
                if ($normalizedAssetCode !== null) {
                    $outgoingUserId !== null
                        ? $match->orWhere('asset_code', $normalizedAssetCode)
                        : $match->where('asset_code', $normalizedAssetCode);
                }
            });
        }

        $pendingIds = $query->orderBy('id')->lockForUpdate()->pluck('id');
        if ($pendingIds->isEmpty()) {
            return 0;
        }

        return self::query()
            ->whereIn('id', $pendingIds)
            ->update(['cancelled_at' => now()]);
    }

    /**
     * Cancel all pending handovers for the given asset code (e.g., on safety lockout).
     */
    public static function cancelPendingForAsset(string $assetCode): int
    {
        $normalizedAssetCode = Str::upper(trim($assetCode));
        if ($normalizedAssetCode === '') {
            return 0;
        }

        $pendingIds = self::query()
            ->where('asset_code', $normalizedAssetCode)
            ->pending()
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id');

        if ($pendingIds->isEmpty()) {
            return 0;
        }

        return self::query()
            ->whereIn('id', $pendingIds)
            ->update(['cancelled_at' => now()]);
    }
}
