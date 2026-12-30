<?php

namespace App\Modules\Fuel\Models;

use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Enums\FuelNoReceiptReason;
use App\Modules\Fuel\Enums\FuelReceiptState;
use App\Modules\Fuel\Enums\FuelSource;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Identity\Models\User;
use App\Shared\Time\ManilaWeek;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $fuel_request_id
 * @property int $recorded_by
 * @property bool $is_proxy_recorded
 * @property string|null $proxy_reason
 * @property string $quantity_litres
 * @property int|null $odometer_km
 * @property string|null $hour_meter
 * @property string|null $price_per_litre
 * @property string|null $total_cost
 * @property string|null $fuel_station
 * @property string|null $normalized_fuel_station
 * @property string|null $remarks
 * @property string|null $receipt_path
 * @property string|null $receipt_number
 * @property string|null $normalized_receipt_number
 * @property string|null $no_receipt_reason
 * @property string|null $no_receipt_note
 * @property int|null $receipt_reviewed_by
 * @property Carbon|null $receipt_reviewed_at
 * @property string|null $receipt_review_note
 * @property string|null $variance_litres
 * @property string|null $variance_percentage
 * @property string|null $effective_burn_rate
 * @property string|null $burn_rate_unit
 * @property bool $is_anomaly
 * @property string|null $anomaly_reason
 * @property int|null $anomaly_reviewed_by
 * @property Carbon|null $anomaly_reviewed_at
 * @property string|null $anomaly_review_note
 * @property Carbon|null $recorded_at
 * @property Carbon|null $dispensed_at
 * @property FuelRequest $request
 * @property User $recorder
 */
class FuelLog extends Model
{
    public const PRUNED_RECEIPT_NOTE = 'Receipt attachment pruned after retention period.';

    protected $fillable = [
        'fuel_request_id',
        'recorded_by',
        'is_proxy_recorded',
        'proxy_reason',
        'quantity_litres',
        'odometer_km',
        'hour_meter',
        'receipt_path',
        'receipt_number',
        'no_receipt_reason',
        'no_receipt_note',
        'receipt_reviewed_by',
        'receipt_reviewed_at',
        'receipt_review_note',
        'recorded_at',
        'dispensed_at',
        'price_per_litre',
        'total_cost',
        'fuel_station',
        'remarks',
        'variance_litres',
        'variance_percentage',
        'effective_burn_rate',
        'burn_rate_unit',
        'is_anomaly',
        'anomaly_reason',
        'anomaly_reviewed_by',
        'anomaly_reviewed_at',
        'anomaly_review_note',
    ];

    protected static function booted(): void
    {
        static::saving(function (FuelLog $log): void {
            $log->normalized_fuel_station = self::normalizeStation($log->fuel_station);
            $log->normalized_receipt_number = self::normalizeReceiptNumber($log->receipt_number);
        });
    }

    public static function normalizeStation(?string $station): string
    {
        if ($station === null) {
            return '';
        }

        $trimmed = mb_strtolower(trim($station));
        if ($trimmed === '') {
            return '';
        }

        $normalized = preg_replace('/[^a-z0-9]+/', ' ', $trimmed);

        return mb_substr(trim($normalized ?? $trimmed), 0, 255);
    }

    public static function normalizeReceiptNumber(?string $receiptNumber): ?string
    {
        if ($receiptNumber === null) {
            return null;
        }

        $trimmed = trim($receiptNumber);
        if ($trimmed === '') {
            return null;
        }

        $upper = mb_strtoupper($trimmed);
        $normalized = preg_replace('/[\s\-]+/', '', $upper);
        $result = $normalized ?? $upper;

        if ($result === '') {
            return null;
        }

        return mb_substr($result, 0, 64);
    }

    protected function casts(): array
    {
        return [
            'quantity_litres' => 'decimal:2',
            'hour_meter' => 'decimal:2',
            'price_per_litre' => 'decimal:2',
            'total_cost' => 'decimal:2',
            'variance_litres' => 'decimal:2',
            'variance_percentage' => 'decimal:2',
            'effective_burn_rate' => 'decimal:4',
            'is_proxy_recorded' => 'boolean',
            'is_anomaly' => 'boolean',
            'recorded_at' => 'datetime',
            'dispensed_at' => 'datetime',
            'receipt_reviewed_at' => 'datetime',
            'anomaly_reviewed_at' => 'datetime',
        ];
    }

    /**
     * @param  Builder<FuelLog>  $query
     * @return Builder<FuelLog>
     */
    public function scopeAnomalies(Builder $query): Builder
    {
        return $query->where('is_anomaly', true);
    }

    /**
     * @param  Builder<FuelLog>  $query
     * @return Builder<FuelLog>
     */
    public function scopeForPeriod(Builder $query, Carbon $start, Carbon $end): Builder
    {
        return $query->whereBetween('recorded_at', [$start, $end]);
    }

    /**
     * @param  Builder<FuelLog>  $query
     * @return Builder<FuelLog>
     */
    public function scopeForWeek(Builder $query, ?Carbon $date = null): Builder
    {
        $target = $date ?? now();

        return $query->whereBetween('recorded_at', [$target->copy()->startOfWeek(), $target->copy()->endOfWeek()]);
    }

    /** @return BelongsTo<FuelRequest, $this> */
    public function request(): BelongsTo
    {
        return $this->belongsTo(FuelRequest::class, 'fuel_request_id');
    }

    /** @return BelongsTo<User, $this> */
    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    public function isAuthorizedBowserWithoutReceipt(): bool
    {
        return $this->receipt_path === null
            && $this->no_receipt_reason === FuelNoReceiptReason::OnSiteBowser->value
            && $this->request->fuel_source === FuelSource::OnSiteBowser;
    }

    public function requiresReceiptReview(): bool
    {
        if ($this->isAuthorizedBowserWithoutReceipt()) {
            return false;
        }

        return $this->no_receipt_reason !== null && $this->receipt_reviewed_at === null;
    }

    public function isReceiptPruned(): bool
    {
        return $this->receipt_path === null
            && $this->no_receipt_reason === null
            && $this->receipt_review_note === self::PRUNED_RECEIPT_NOTE;
    }

    public function receiptState(): FuelReceiptState
    {
        if ($this->receipt_path !== null) {
            return FuelReceiptState::ReceiptAttached;
        }

        if ($this->isAuthorizedBowserWithoutReceipt()) {
            return FuelReceiptState::NotRequired;
        }

        if ($this->no_receipt_reason !== null) {
            return $this->receipt_reviewed_at === null
                ? FuelReceiptState::ExceptionPendingReview
                : FuelReceiptState::ExceptionReviewed;
        }

        if ($this->isReceiptPruned()) {
            return FuelReceiptState::ReceiptPruned;
        }

        return FuelReceiptState::Missing;
    }

    /**
     * The day the fuel was pumped, when it is a believable Manila day before the one it was logged.
     * Shown beside the log time only: weeks, totals, filters and sorting use `recorded_at`.
     */
    public function pumpedAt(): ?CarbonInterface
    {
        $pumped = $this->dispensed_at;
        $logged = $this->recorded_at;
        $released = $this->request->verified_at;

        if ($pumped === null || $logged === null || $released === null
            || $pumped->lt($released->copy()->subMinutes(5)) || $pumped->gte($logged)) {
            return null;
        }

        $day = static fn (CarbonInterface $moment): string => $moment->copy()->setTimezone(ManilaWeek::TIMEZONE)->toDateString();

        return $day($pumped) < $day($logged) ? $pumped : null;
    }

    public function displayBurnRate(): ?string
    {
        if ($this->effective_burn_rate === null) {
            return null;
        }

        $rate = (float) $this->effective_burn_rate;
        if ($this->burn_rate_unit === FuelBurnRateUnit::LitresPerKm->value) {
            return $rate > 0 ? number_format(1.0 / $rate, 2, '.', '') : null;
        }

        if ($this->burn_rate_unit === FuelBurnRateUnit::LitresPerHour->value
            || $this->burn_rate_unit === FuelBurnRateUnit::KmPerLitre->value) {
            return number_format($rate, 2, '.', '');
        }

        return null;
    }

    public function displayBurnRateUnit(): ?string
    {
        if ($this->burn_rate_unit === FuelBurnRateUnit::LitresPerKm->value) {
            return FuelBurnRateUnit::KmPerLitre->value;
        }

        return $this->burn_rate_unit;
    }

    public function requiresAnomalyReview(): bool
    {
        return (bool) $this->is_anomaly && $this->anomaly_reviewed_at === null;
    }

    /** @return BelongsTo<User, $this> */
    public function anomalyReviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'anomaly_reviewed_by');
    }

    /** @return BelongsTo<User, $this> */
    public function receiptReviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'receipt_reviewed_by');
    }

    /** @return MorphMany<Attachment, $this> */
    public function attachments(): MorphMany
    {
        return $this->morphMany(Attachment::class, 'owner');
    }
}
