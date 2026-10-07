<?php

namespace App\Platform\Identity\Models;

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Support\Username;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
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
#[Fillable(['name', 'username', 'email', 'phone', 'password', 'is_active', 'suspended_at', 'email_otp_enabled', 'email_verified_at'])]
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

    public function requiresDeviceVerification(): bool
    {
        if ($this->email_otp_enabled) {
            return true;
        }

        return $this->hasVerifiedEmail();
    }

    /**
     * Privileged accounts must pass device verification on every sign-in.
     */
    public function canTrustDevice(): bool
    {
        return ! $this->hasRole(RoleName::SystemAdministrator->value);
    }
}
