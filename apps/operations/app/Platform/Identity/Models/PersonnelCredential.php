<?php

namespace App\Platform\Identity\Models;

use App\Platform\Attachments\Models\Attachment;
use App\Platform\Identity\Enums\PersonnelCredentialStatus;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\MorphOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $user_id
 * @property string $kind
 * @property string $credential_number
 * @property string $credential_type
 * @property string|null $issuing_authority
 * @property Carbon|null $issued_at
 * @property Carbon|null $expires_at
 * @property string $status
 * @property string|null $notes
 * @property int|null $verified_by
 * @property Carbon|null $verified_at
 * @property Carbon|null $deleted_at
 * @property-read Attachment|null $latestAttachment
 */
class PersonnelCredential extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'user_id',
        'kind',
        'credential_number',
        'credential_type',
        'issuing_authority',
        'issued_at',
        'expires_at',
        'status',
        'notes',
        'verified_by',
        'verified_at',
    ];

    protected function casts(): array
    {
        return [
            'issued_at' => 'date',
            'expires_at' => 'date',
            'verified_at' => 'datetime',
        ];
    }

    public function statusEnum(): ?PersonnelCredentialStatus
    {
        return PersonnelCredentialStatus::tryFrom((string) $this->status);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<User, $this> */
    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    /** @return MorphMany<Attachment, $this> */
    public function attachments(): MorphMany
    {
        return $this->morphMany(Attachment::class, 'owner');
    }

    /** @return MorphOne<Attachment, $this> */
    public function latestAttachment(): MorphOne
    {
        return $this->morphOne(Attachment::class, 'owner')->latestOfMany();
    }

    public function isExpired(?CarbonInterface $now = null): bool
    {
        if ($this->expires_at === null) {
            return false;
        }

        $at = $now ? Carbon::instance($now)->timezone('Asia/Manila')->startOfDay() : Carbon::now('Asia/Manila')->startOfDay();
        $expiry = Carbon::parse($this->expires_at, 'Asia/Manila')->startOfDay();

        return $expiry->lessThan($at);
    }

    public function expiresSoon(?CarbonInterface $now = null, int $days = 30): bool
    {
        if ($this->expires_at === null || $this->isExpired($now)) {
            return false;
        }

        $at = $now ? Carbon::instance($now)->timezone('Asia/Manila')->startOfDay() : Carbon::now('Asia/Manila')->startOfDay();
        $expiry = Carbon::parse($this->expires_at, 'Asia/Manila')->startOfDay();

        $diff = $at->diffInDays($expiry, false);

        return $diff >= 0 && $diff <= $days;
    }

    public function validityStatus(?CarbonInterface $now = null): string
    {
        if ($this->statusEnum() === PersonnelCredentialStatus::Revoked) {
            return 'revoked';
        }

        if ($this->statusEnum() === PersonnelCredentialStatus::Superseded) {
            return 'superseded';
        }

        if ($this->isExpired($now)) {
            return 'expired';
        }

        if ($this->expiresSoon($now)) {
            return 'expiring_soon';
        }

        if ($this->expires_at === null) {
            return 'no_expiration';
        }

        return 'valid';
    }

    /**
     * @param  Builder<PersonnelCredential>  $query
     * @return Builder<PersonnelCredential>
     */
    public function scopeValidAt(Builder $query, CarbonInterface $at): Builder
    {
        return $query->where('status', 'active')
            ->where(fn (Builder $credentials): Builder => $credentials
                ->whereNull('issued_at')->orWhere('issued_at', '<=', $at->toDateString()))
            ->where(fn (Builder $credentials): Builder => $credentials
                ->whereNull('expires_at')->orWhere('expires_at', '>=', $at->toDateString()));
    }
}
