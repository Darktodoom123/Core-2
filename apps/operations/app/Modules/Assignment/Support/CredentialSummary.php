<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Support;

use App\Platform\Identity\Models\PersonnelCredential;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * The one description of a certificate on the web: picker, saved crew, roster
 * and suggestions (BR-ASG-008). It carries no number, authority or notes.
 *
 * @phpstan-type CredentialLine array{name: string|null, kind_label: string, status: string, expires_at: string|null, expires_soon: bool}
 */
final class CredentialSummary
{
    private const string TIMEZONE = 'Asia/Manila';

    private const array ACRONYMS = ['Tesda' => 'TESDA', 'Nc' => 'NC', 'Ncii' => 'NCII', 'Ii' => 'II', 'Iii' => 'III', 'Iv' => 'IV', 'Lto' => 'LTO', 'Dole' => 'DOLE', 'Prc' => 'PRC'];

    /** The credential an assignment type requires (BR-ASG-002), or null when it needs none. */
    public static function kindFor(string $assignmentType): ?string
    {
        return match ($assignmentType) {
            'driver' => 'driver_license',
            'crane_operator', 'operator', 'field_foreman', 'foreman', 'lead' => 'operator_certification',
            default => null,
        };
    }

    public static function kindLabel(string $kind): string
    {
        return match ($kind) {
            'driver_license' => 'Driver license',
            'operator_certification' => 'Operator certification',
            default => ucfirst(str_replace('_', ' ', $kind)),
        };
    }

    /** The recorded name; a slug such as `tesda_nc_ii` becomes readable text. */
    public static function name(?string $type): ?string
    {
        $type = trim((string) $type);
        if ($type === '') {
            return null;
        }
        if (preg_match('/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/', $type) !== 1) {
            return $type;
        }

        return implode(' ', array_map(
            static fn (string $word): string => self::ACRONYMS[Str::ucfirst($word)] ?? Str::ucfirst($word),
            preg_split('/[_-]/', $type) ?: [$type],
        ));
    }

    /**
     * The best certificate a person holds for an assignment type on the day of
     * `$at`: a valid one, otherwise the latest with the reason it does not count.
     *
     * @param  Collection<int, PersonnelCredential>  $credentials
     * @return array{kind: string|null, label: string, name: string|null, kind_label: string, status: string, expires_at: string|null, expires_soon: bool}
     */
    public static function required(Collection $credentials, string $assignmentType, CarbonInterface $at): array
    {
        $kind = self::kindFor($assignmentType);
        if ($kind === null) {
            return ['kind' => null, 'label' => 'No credential required', ...self::without('No credential required', 'not_required')];
        }

        $held = $credentials->where('kind', $kind)
            ->sortByDesc(static fn (PersonnelCredential $credential): string => $credential->expires_at?->toDateString() ?? '9999-12-31')
            ->values();
        $best = $held->first(static fn (PersonnelCredential $credential): bool => self::status($credential, $at) === 'valid') ?? $held->first();

        return [
            'kind' => $kind,
            'label' => self::kindLabel($kind),
            ...($best instanceof PersonnelCredential ? self::of($best, $at) : self::without(self::kindLabel($kind), 'missing')),
        ];
    }

    /**
     * Every certificate of one kind that counts on the day of `$at`, not only the best one.
     *
     * @param  Collection<int, PersonnelCredential>  $credentials
     * @return Collection<int, PersonnelCredential>
     */
    public static function validOfKind(Collection $credentials, string $kind, CarbonInterface $at): Collection
    {
        return $credentials
            ->where('kind', $kind)
            ->filter(static fn (PersonnelCredential $credential): bool => self::status($credential, $at) === 'valid')
            ->values();
    }

    /** @return CredentialLine */
    public static function of(PersonnelCredential $credential, CarbonInterface $at): array
    {
        $status = self::status($credential, $at);

        return [
            'name' => self::name($credential->credential_type),
            'kind_label' => self::kindLabel($credential->kind),
            'status' => $status,
            'expires_at' => $credential->expires_at?->toDateString(),
            'expires_soon' => $status === 'valid' && $credential->expiresSoon(self::notBeforeNow($at)),
        ];
    }

    /**
     * Whether a certificate that counted at the scheduled start has expired by
     * now, on a job that should already have started. A caution, never a block.
     *
     * @param  array{status: string, expires_at: string|null}  $credential
     */
    public static function expiredSinceStart(array $credential): bool
    {
        return $credential['status'] === 'valid'
            && $credential['expires_at'] !== null
            && $credential['expires_at'] < self::day(Carbon::now());
    }

    public static function date(string $date): string
    {
        return Carbon::parse($date)->format('j M Y');
    }

    /** Judged on the stored date of `$at`, the scheduled start (BR-ASG-001), also when the job is late. */
    private static function status(PersonnelCredential $credential, CarbonInterface $at): string
    {
        return match (true) {
            $credential->status !== 'active' => 'inactive',
            $credential->issued_at !== null && $credential->issued_at->toDateString() > $at->toDateString() => 'not_yet_valid',
            $credential->expires_at !== null && $credential->expires_at->toDateString() < $at->toDateString() => 'expired',
            default => 'valid',
        };
    }

    /** @return CredentialLine */
    private static function without(string $kindLabel, string $status): array
    {
        return ['name' => null, 'kind_label' => $kindLabel, 'status' => $status, 'expires_at' => null, 'expires_soon' => false];
    }

    private static function notBeforeNow(CarbonInterface $at): CarbonInterface
    {
        $now = Carbon::now();

        return $at->lessThan($now) ? $now : $at;
    }

    private static function day(CarbonInterface $at): string
    {
        return Carbon::instance($at)->timezone(self::TIMEZONE)->toDateString();
    }
}
