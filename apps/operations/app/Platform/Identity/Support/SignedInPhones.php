<?php

declare(strict_types=1);

namespace App\Platform\Identity\Support;

use App\Platform\Identity\Models\User;
use Illuminate\Support\Collection;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * The phones an account is signed in on: its field app tokens that still work.
 * A session id is the token id behind the same "token-" prefix the mobile API uses.
 */
final class SignedInPhones
{
    private const PREFIX = 'token-';

    /** @return list<array<string, mixed>> */
    public static function sessionsFor(User $user): array
    {
        return array_values(self::working($user)->map(static function (PersonalAccessToken $token): array {
            $lastActive = $token->last_used_at ?? $token->created_at ?? now();

            return [
                'id' => self::PREFIX.$token->id,
                'is_current' => false,
                'is_phone' => true,
                // A token keeps no address or place, so neither is claimed.
                'ip_address' => 'Not recorded',
                'browser' => 'Field app',
                'platform' => 'Mobile',
                'device_type' => 'mobile',
                'device_label' => $token->name !== '' ? $token->name : 'Field app phone',
                'location' => 'Not recorded',
                'last_active_at' => $lastActive->toIso8601String(),
                'last_active_human' => $token->last_used_at === null
                    ? 'Signed in '.$lastActive->diffForHumans()
                    : 'Last used '.$lastActive->diffForHumans(),
            ];
        })->all());
    }

    public static function isPhoneId(string $sessionId): bool
    {
        return str_starts_with($sessionId, self::PREFIX);
    }

    /** The user's own token behind a phone session id, or null for anything else. */
    public static function find(User $user, string $sessionId): ?PersonalAccessToken
    {
        $id = substr($sessionId, strlen(self::PREFIX));

        if (! self::isPhoneId($sessionId) || ! ctype_digit($id)) {
            return null;
        }

        /** @var PersonalAccessToken|null */
        return $user->tokens()->whereKey((int) $id)->first();
    }

    /** A signed-out phone must not go on showing messages. Signing in registers it again. */
    public static function stopPush(User $user): void
    {
        $user->deviceTokens()->active()->update(['is_active' => false, 'revoked_at' => now()]);
    }

    /** @return Collection<int, PersonalAccessToken> */
    private static function working(User $user): Collection
    {
        $minutes = config('sanctum.expiration');

        /** @var Collection<int, PersonalAccessToken> */
        return $user->tokens()
            ->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->when(is_numeric($minutes), fn ($query) => $query->where('created_at', '>', now()->subMinutes((int) $minutes)))
            ->orderByDesc('last_used_at')
            ->orderByDesc('id')
            ->get();
    }
}
