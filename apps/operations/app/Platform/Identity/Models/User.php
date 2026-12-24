<?php

namespace App\Platform\Identity\Models;

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Rental\Models\RentalOperatorAssignment;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Notifications\ResetPasswordNotification;
use App\Platform\Identity\Support\Username;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\HasApiTokens;
use Spatie\Permission\Traits\HasRoles;

/**
 * @property int $id
 * @property string $name
 * @property string $username
 * @property string $email
 * @property string|null $phone
 * @property bool $is_active
 * @property Carbon|null $suspended_at
 * @property bool $email_otp_enabled
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'username', 'email', 'phone', 'password'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasRoles, Notifiable;

    protected string $guard_name = 'web';

    protected static function newFactory(): UserFactory
    {
        return UserFactory::new();
    }

    /**
     * Two-step sign-in is on by default: it turns on when an email address is
     * verified, unless the same save sets the switch explicitly.
     */
    protected static function booted(): void
    {
        static::saving(function (User $user): void {
            if ($user->isDirty('email_verified_at')
                && $user->email_verified_at !== null
                && ! $user->isDirty('email_otp_enabled')) {
                $user->email_otp_enabled = true;
            }
        });
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_otp_enabled' => 'boolean',
            'email_verified_at' => 'datetime',
            'is_active' => 'boolean',
            'password' => 'hashed',
            'suspended_at' => 'datetime',
        ];
    }

    /** @return Attribute<string|null, string|null> */
    protected function username(): Attribute
    {
        return Attribute::make(
            set: static fn (?string $value): ?string => $value === null
                ? null
                : Username::normalize($value),
        );
    }

    public function operationalRole(): ?RoleName
    {
        $name = $this->getRoleNames()->first();

        return is_string($name) ? RoleName::tryFrom($name) : null;
    }

    /** Operators use only the field app; the web workspace is closed to them. */
    public function isFieldOnly(): bool
    {
        return $this->operationalRole() === RoleName::CraneOperator;
    }

    /** @return HasOne<PersonnelProfile, $this> */
    public function personnelProfile(): HasOne
    {
        return $this->hasOne(PersonnelProfile::class);
    }

    /** @return HasMany<PersonnelCredential, $this> */
    public function personnelCredentials(): HasMany
    {
        return $this->hasMany(PersonnelCredential::class);
    }

    /** @return HasMany<DispatchPersonnelAssignment, $this> */
    public function dispatchAssignments(): HasMany
    {
        return $this->hasMany(DispatchPersonnelAssignment::class);
    }

    /** @return HasMany<RentalOperatorAssignment, $this> */
    public function rentalOperatorAssignments(): HasMany
    {
        return $this->hasMany(RentalOperatorAssignment::class, 'user_id');
    }

    /** @return HasMany<TrustedDevice, $this> */
    public function trustedDevices(): HasMany
    {
        return $this->hasMany(TrustedDevice::class);
    }

    /** @return HasMany<UserDeviceToken, $this> */
    public function deviceTokens(): HasMany
    {
        return $this->hasMany(UserDeviceToken::class);
    }

    /**
     * Two-step sign-in follows the user's own switch. System Administrators
     * cannot turn it off, so they always verify once their email is verified.
     */
    public function requiresDeviceVerification(): bool
    {
        if ($this->email_otp_enabled) {
            return true;
        }

        return ! $this->canTrustDevice() && $this->hasVerifiedEmail();
    }

    /**
     * Privileged accounts must pass device verification on every sign-in.
     */
    public function canTrustDevice(): bool
    {
        return ! $this->hasRole(RoleName::SystemAdministrator->value);
    }

    public function isAccountActive(): bool
    {
        return (bool) $this->is_active && $this->suspended_at === null;
    }

    /**
     * @param  Builder<$this>  $query
     * @return Builder<$this>
     */
    public function scopeActiveAccount(Builder $query): Builder
    {
        return $query->where('is_active', true)->whereNull('suspended_at');
    }

    /**
     * Send the password reset notification.
     *
     * @param  string  $token
     */
    public function sendPasswordResetNotification(#[\SensitiveParameter] $token): void
    {
        $this->notify(new ResetPasswordNotification($token));
    }
}
