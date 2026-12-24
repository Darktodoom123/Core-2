<?php

namespace App\Platform\Identity\Services;

use App\Platform\Identity\Models\TrustedDevice;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\Support\UserAgentParser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;

class DeviceTrustService
{
    public const COOKIE_NAME = 'core2_device_trust';

    public const TRUST_DURATION_DAYS = 30;

    /**
     * Resolve the active device trust cookie name with HTTPS-gated cookie prefixes.
     * Uses __Host- when Secure with root path and no Domain attribute, __Secure- when
     * Secure with custom Domain/Path, and unprefixed on HTTP local/testing hosts.
     *
     * @return non-empty-string
     */
    public static function cookieName(): string
    {
        if (! (bool) config('session.secure', false)) {
            return self::COOKIE_NAME;
        }

        $domain = config('session.domain');
        $hasEmptyDomain = $domain === null || (is_string($domain) && trim($domain) === '');
        $path = (string) config('session.path', '/');

        if ($hasEmptyDomain && $path === '/') {
            return '__Host-'.self::COOKIE_NAME;
        }

        return '__Secure-'.self::COOKIE_NAME;
    }

    /**
     * Read the device trust token from the active cookie name, falling back to the
     * legacy unprefixed cookie name during prefix rollouts.
     */
    public static function readCookieToken(Request $request): ?string
    {
        $primaryName = self::cookieName();
        $primary = $request->cookie($primaryName);
        if (is_string($primary) && trim($primary) !== '') {
            return $primary;
        }

        if ($primaryName !== self::COOKIE_NAME) {
            $legacy = $request->cookie(self::COOKIE_NAME);
            if (is_string($legacy) && trim($legacy) !== '') {
                return $legacy;
            }
        }

        return null;
    }

    /**
     * Build a hardened device trust cookie matching the active prefix requirements.
     */
    public static function makeCookie(string $token): Cookie
    {
        $secure = (bool) config('session.secure', false);
        $path = (string) config('session.path', '/');
        $rawDomain = config('session.domain');
        $domain = is_string($rawDomain) && trim($rawDomain) !== '' ? trim($rawDomain) : null;

        return cookie(
            self::cookieName(),
            $token,
            self::TRUST_DURATION_DAYS * 24 * 60,
            $path,
            $domain,
            $secure,
            true,
            false,
            'lax',
        );
    }

    /**
     * Build expired cookies for the active trust cookie name and, when prefixed,
     * the legacy unprefixed cookie name as well.
     *
     * @return list<Cookie>
     */
    public static function forgetCookies(): array
    {
        $secure = (bool) config('session.secure', false);
        $path = (string) config('session.path', '/');
        $rawDomain = config('session.domain');
        $domain = is_string($rawDomain) && trim($rawDomain) !== '' ? trim($rawDomain) : null;

        $cookieName = self::cookieName();
        $cookies = [
            cookie($cookieName, null, -2628000, $path, $domain, $secure, true, false, 'lax'),
        ];

        if ($cookieName !== self::COOKIE_NAME) {
            $cookies[] = cookie(self::COOKIE_NAME, null, -2628000, $path, $domain, $secure, true, false, 'lax');
        }

        return $cookies;
    }

    /**
     * Verify whether a trust token corresponds to an active, unexpired trusted device for this user.
     */
    public function verifyTrust(User $user, ?string $token): ?TrustedDevice
    {
        if ($token === null || trim($token) === '' || ! $user->canTrustDevice()) {
            return null;
        }

        $keyHash = hash('sha256', $token);

        /** @var TrustedDevice|null $device */
        $device = TrustedDevice::query()
            ->where('user_id', $user->id)
            ->where('device_key_hash', $keyHash)
            ->where('expires_at', '>', now())
            ->first();

        if ($device) {
            // Record last activity without extending the fixed 30-day expiration window
            $device->update(['last_used_at' => now()]);
        }

        return $device;
    }

    /**
     * Issue a cryptographically random, revocable trust token bound to the account.
     * Fixed 30-day expiry without rolling extensions.
     *
     * @return array{token: string, device: TrustedDevice}
     */
    public function issueTrust(
        User $user,
        Request $request,
        string $platform = 'web',
        ?string $customLabel = null,
    ): array {
        $token = Str::random(64);
        $keyHash = hash('sha256', $token);
        $deviceId = (string) Str::uuid();

        $parsed = UserAgentParser::parse($request->userAgent());
        $deviceLabel = $customLabel
            ?: ($platform === 'mobile'
                ? ('Mobile Device ('.($parsed['platform'] ?: 'Field Mobile').')')
                : $parsed['label']);

        $expiresAt = now()->addDays(self::TRUST_DURATION_DAYS);

        /** @var TrustedDevice $device */
        $device = TrustedDevice::query()->create([
            'user_id' => $user->id,
            'device_id' => $deviceId,
            'device_key_hash' => $keyHash,
            'device_label' => $deviceLabel,
            'platform' => $platform,
            'ip_address' => $request->ip(),
            'last_used_at' => now(),
            'expires_at' => $expiresAt,
        ]);

        return [
            'token' => $token,
            'device' => $device,
        ];
    }

    /**
     * Revoke a single trusted device by public device ID.
     */
    public function revokeDevice(User $user, string $deviceId): bool
    {
        return TrustedDevice::query()
            ->where('user_id', $user->id)
            ->where('device_id', $deviceId)
            ->delete() > 0;
    }

    /**
     * Revoke all trusted devices for a user.
     */
    public function revokeAllDevices(User $user): int
    {
        return TrustedDevice::query()
            ->where('user_id', $user->id)
            ->delete();
    }

    /**
     * Revoke a device by token (e.g.  Sign out and forget this device).
     */
    public function revokeByToken(User $user, string $token): bool
    {
        $keyHash = hash('sha256', $token);

        return TrustedDevice::query()
            ->where('user_id', $user->id)
            ->where('device_key_hash', $keyHash)
            ->delete() > 0;
    }

    /**
     * Lost-device action (BR-IAM-005): revokes the device trust record, clears
     * remember_token, deletes all web sessions (excluding $exceptSessionId only
     * when reporting a different device from web), and deletes all API tokens.
     */
    public function markDeviceLost(User $user, string $deviceId, ?string $exceptSessionId = null): bool
    {
        return DB::transaction(function () use ($user, $deviceId, $exceptSessionId): bool {
            /** @var TrustedDevice|null $device */
            $device = TrustedDevice::query()
                ->where('user_id', $user->id)
                ->where('device_id', $deviceId)
                ->lockForUpdate()
                ->first();

            if (! $device) {
                return false;
            }

            // Revoke the trust record
            $device->delete();

            // Invalidate remember-me cookie persistence
            $user->forceFill(['remember_token' => null])->save();

            // Revoke all web sessions for this user (optionally preserving the reporting web session)
            DB::table('sessions')
                ->where('user_id', $user->id)
                ->when($exceptSessionId !== null && $exceptSessionId !== '', static function ($query) use ($exceptSessionId): void {
                    $query->where('id', '!=', $exceptSessionId);
                })
                ->delete();

            // Revoke all mobile personal access tokens
            $user->tokens()->delete();

            return true;
        });
    }
}
