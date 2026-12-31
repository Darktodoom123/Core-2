<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Support;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetCategory;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Compares the crane types a person's certificates name with the cranes on a job
 * (BR-ASG-009). A name that states no type is never read as a match, and nothing
 * here decides who is eligible.
 *
 * @phpstan-type CraneCertificate array{types: list<string>, names: list<string>}
 * @phpstan-type CraneCertificateProp array{status: 'match'|'mismatch'|'not_stated'|'not_compared', types: list<string>, names: list<string>}
 */
final class CraneTypeCheck
{
    public const string TOWER = 'tower_cranes';

    /** A mobile crane whose kind is not stated; it fits every kind below. */
    public const string MOBILE = 'mobile_cranes';

    public const string TRUCK = 'truck_cranes';

    public const string ROUGH_TERRAIN = 'rough_terrain_cranes';

    public const string CRAWLER = 'crawler_cranes';

    public const string OTHER = 'other_cranes';

    /** TESDA certifies each of these on its own. */
    private const array MOBILE_KINDS = [self::CRAWLER, self::ROUGH_TERRAIN, self::TRUCK];

    /** Every assignment that needs an operator certificate; the v2 API uses all of them. */
    public const array OPERATING_TYPES = ['crane_operator', 'operator', ...self::SUPERVISING_TYPES];

    /** They may operate the crane, so they are checked too, but nobody can rely on it. */
    public const array SUPERVISING_TYPES = ['lead', 'foreman', 'field_foreman'];

    private const array WORDS = [
        self::TOWER => 'a tower crane',
        self::MOBILE => 'a mobile crane',
        self::TRUCK => 'a truck-mounted crane',
        self::ROUGH_TERRAIN => 'a rough terrain crane',
        self::CRAWLER => 'a crawler crane',
        self::OTHER => 'a gantry, overhead or bridge crane',
    ];

    /** A crane the certificate leaves out ("No. 1234" is a number, not a refusal). */
    private const string LEAVES_OUT = '/\b(?:not|nor|non|no(?! \d)|never|cannot|without|but|except(?:ing|ion|ions)?|excl|exclud(?:es?|ed|ing)|exclusions?|(?:other|rather) than|instead of)\b/';

    /** Work around a crane, not operating one. */
    private const string OTHER_WORK = '/\b(?:rigg(?:ers?|ing)|signal(?:s|lers?|ers?|ling|ing|man|men|person)?|erect(?:ion|ors?)|maintenance|inspect(?:ors?|ion)|banks(?:man|men|person)|flag(?:man|men|person|gers?|ging)|sling(?:ers?|ing)|spott(?:ers?|ing)|mechanics?|technicians?|electricians?|repairs?|helpers?|supervisors?)\b/';

    /** Not, or not yet, or no longer allowed to operate one. */
    private const string NOT_QUALIFIED = '/\b(?:pending|trainees?|apprentices?|students?|learners?|assistants?|applicants?|provisional|probationary|expired|revoked|suspended)\b/';

    /** "Tower crane only" states a type; "theory only" does not. */
    private const string LIMITED = '/(?<!crane|cranes|tower|mobile|crawler|terrain|mounted|topless|hammerhead|gantry|overhead|bridge|truck|trucks|operator|operation) only\b/';

    private const string TYPE_WORD = '(?:tower|hammerhead|topless|mobile|crawler|rough terrain|all terrain|truck mounted|gantry|overhead|bridge)';

    /** One or more type words: "tower", "mobile hydraulic", "tower , mobile and crawler". */
    private const string TYPE_WORDS = self::TYPE_WORD.'(?: (?:(?:and|or|,) )*(?:'.self::TYPE_WORD.'|hydraulic|telescopic|lattice|boom|luffing|travell?ing))*';

    /**
     * Where a name ties a type to a crane: "tower and mobile crane", or "crane
     * operator (tower)". In "crane and mobile plant" the word belongs elsewhere.
     */
    private const array CRANE_WITH_TYPE = [
        '/\b(?:'.self::TYPE_WORDS.' cranes?|towercranes?|truck cranes?|boom trucks?)\b/',
        '/\bcranes?(?: (?:operat(?:ors?|ions?|ing)|types?|nc|i{1,3}|iv|\d+))*(?: ,)? '.self::TYPE_WORDS.'(?=$| (?:\)|,|only\b|types?\b|nc\b|\d))/',
    ];

    private const array CERTIFICATE_WORDS = [
        self::TOWER => '/\b(?:tower|towercranes?|hammerhead|topless)\b/',
        self::MOBILE => '/\b(?:mobile|all terrain)\b/',
        self::TRUCK => '/\b(?:truck mounted|truck cranes?|boom trucks?)\b/',
        self::ROUGH_TERRAIN => '/\brough terrain\b/',
        self::CRAWLER => '/\bcrawler\b/',
        self::OTHER => '/\b(?:gantry|overhead|bridge)\b/',
    ];

    private const string ASSET_IS_CRANE = '/crane|\bboom trucks?\b/';

    private const string ASSET_WITHOUT_TYPE = '/\b(?:gantry|overhead|bridge)\b/';

    private const string ASSET_MOBILE = '/\b(?:mobile|crawler|rough terrain|all terrain|truck|telescopic|loader)\b/';

    private const array ASSET_MOBILE_KINDS = [
        self::CRAWLER => '/\bcrawler\b/',
        self::ROUGH_TERRAIN => '/\brough terrain\b/',
        self::TRUCK => '/\btruck\b/',
    ];

    private const string ASSET_TOWER = '/\b(?:tower|towercranes?|topless|flat ?top|self erect(?:ing|or)|hammerhead|luffing)\b/';

    private const array TRUCK_KINDS = ['truck', 'vehicle', 'trailer'];

    /**
     * The crane types one certificate name states; empty when it states none.
     *
     * @return list<string>
     */
    public static function namedIn(?string $certificateName): array
    {
        $name = self::certificateText((string) $certificateName);
        if (array_any([self::LEAVES_OUT, self::OTHER_WORK, self::NOT_QUALIFIED, self::LIMITED], static fn (string $words): bool => preg_match($words, $name) === 1)) {
            return [];
        }

        $cranes = implode(' ', array_merge(...array_map(static function (string $pattern) use ($name): array {
            preg_match_all($pattern, $name, $found);

            return $found[0];
        }, self::CRANE_WITH_TYPE)));

        $types = self::types(array_keys(array_filter(
            self::CERTIFICATE_WORDS,
            static fn (string $words): bool => preg_match($words, $cranes) === 1,
        )));

        // "Mobile crane (crawler)" states its kind, so it is not for every mobile crane.
        return array_intersect($types, self::MOBILE_KINDS) === []
            ? $types
            : array_values(array_diff($types, [self::MOBILE]));
    }

    public static function operatesCrane(?string $assignmentType): bool
    {
        return in_array($assignmentType, self::OPERATING_TYPES, true);
    }

    /**
     * What all of a person's operator certificates valid at `$at` say together.
     *
     * @param  Collection<int, PersonnelCredential>  $credentials
     * @return CraneCertificate
     */
    public static function certificate(Collection $credentials, CarbonInterface $at): array
    {
        $kind = (string) CredentialSummary::kindFor(self::OPERATING_TYPES[0]);
        $recorded = CredentialSummary::validOfKind($credentials, $kind, $at)->pluck('credential_type');
        $names = $recorded->map(CredentialSummary::name(...))->filter()->unique()->sort();

        return [
            'types' => self::types($recorded->flatMap(self::namedIn(...))->all()),
            'names' => array_values($names->all()),
        ];
    }

    /** The crane type of a unit, or null when it is no crane or its type is unknown. */
    public static function ofAsset(string $kind, ?string $subtype): ?string
    {
        $kind = self::normalise($kind);
        $subtype = self::normalise((string) $subtype);
        $both = trim("{$kind} {$subtype}");

        return match (true) {
            in_array($kind, self::TRUCK_KINDS, true), preg_match(self::ASSET_IS_CRANE, $both) !== 1 => null,
            $kind === 'tower crane' => self::TOWER,
            preg_match(self::ASSET_WITHOUT_TYPE, $both) === 1 => null,
            AssetCategory::fromAsset($kind, $subtype) === AssetCategory::TowerCranes => self::TOWER,
            preg_match(self::ASSET_MOBILE, $both) === 1 => self::mobileKind($both),
            preg_match(self::ASSET_TOWER, $both) === 1 => self::TOWER,
            default => self::MOBILE,
        };
    }

    /** The one kind of mobile crane a unit's words state, or a plain mobile crane. */
    private static function mobileKind(string $words): string
    {
        $kinds = array_keys(array_filter(
            self::ASSET_MOBILE_KINDS,
            static fn (string $pattern): bool => preg_match($pattern, $words) === 1,
        ));

        return count($kinds) === 1 ? $kinds[0] : self::MOBILE;
    }

    /**
     * What a confirmation may name: any set of job types. A job type is never "other".
     *
     * @return list<string>
     */
    public static function confirmable(): array
    {
        $keys = [];
        foreach (self::types([self::TOWER, self::MOBILE, ...self::MOBILE_KINDS]) as $type) {
            $keys = [...$keys, $type, ...array_map(static fn (string $key): string => "{$key}+{$type}", $keys)];
        }

        return $keys;
    }

    /**
     * The typed plan's cranes that no saved unit fills yet. A plan that only says
     * "crane" names no type.
     *
     * @param  array<string, mixed>|null  $plan
     * @param  list<string>  $assignedTypes  the assignment type of each unit on the job
     * @return list<string>
     */
    public static function stillPlanned(?array $plan, array $assignedTypes): array
    {
        $asked = is_array($plan['assets'] ?? null) ? $plan['assets'] : [];
        $assigned = array_count_values($assignedTypes);
        $types = [];
        foreach (['tower_crane' => self::TOWER, 'mobile_crane' => self::MOBILE] as $assetType => $craneType) {
            if ((int) ($asked[$assetType] ?? 0) > ($assigned[$assetType] ?? 0)) {
                $types[] = $craneType;
            }
        }

        return $types;
    }

    /**
     * @param  list<string>  $named
     * @param  list<string>  $jobTypes
     * @return 'match'|'mismatch'|'not_stated'|'not_compared'
     */
    public static function compare(array $named, array $jobTypes): string
    {
        return match (true) {
            $named === [] => 'not_stated',
            $jobTypes === [] => 'not_compared',
            count(self::notNamed($jobTypes, $named)) < count($jobTypes) => 'match',
            default => 'mismatch',
        };
    }

    /**
     * The job's crane types that no named type fits.
     *
     * @param  list<string>  $jobTypes
     * @param  list<string>  $named
     * @return list<string>
     */
    public static function notNamed(array $jobTypes, array $named): array
    {
        return array_values(array_filter(
            $jobTypes,
            static fn (string $jobType): bool => ! array_any($named, static fn (string $type): bool => self::fits($type, $jobType)),
        ));
    }

    /** Kinds of mobile crane differ, but a plain "mobile crane" does not say which it is. */
    private static function fits(string $named, string $jobType): bool
    {
        return $named === $jobType
            || ($named === self::MOBILE && in_array($jobType, self::MOBILE_KINDS, true))
            || ($jobType === self::MOBILE && in_array($named, self::MOBILE_KINDS, true));
    }

    /**
     * @param  Collection<int, PersonnelCredential>  $credentials
     * @param  list<string>  $jobTypes
     * @return CraneCertificateProp
     */
    public static function prop(Collection $credentials, CarbonInterface $at, array $jobTypes): array
    {
        $certificate = self::certificate($credentials, $at);

        return ['status' => self::compare($certificate['types'], $jobTypes), ...$certificate];
    }

    /**
     * The warning beside a person whose certificate names other cranes; a
     * certificate that states no type is a note, not a warning.
     *
     * @param  CraneCertificateProp|null  $certificate
     * @param  list<string>  $jobTypes
     * @return list<array{code: 'crane_type_mismatch', severity: 'warning', message: string}>
     */
    public static function warnings(?array $certificate, array $jobTypes): array
    {
        return $certificate === null || $certificate['status'] !== 'mismatch' ? [] : [[
            'code' => 'crane_type_mismatch',
            'severity' => 'warning',
            'message' => self::mismatchMessage($certificate['types'], $jobTypes),
        ]];
    }

    /**
     * What a proposed person's row adds for the picker.
     *
     * @param  list<string>  $jobTypes
     * @return array{crane_certificate: CraneCertificateProp|null, warnings: list<array{code: 'crane_type_mismatch', severity: 'warning', message: string}>}
     */
    public static function row(User $user, string $assignmentType, DispatchJob $job, array $jobTypes): array
    {
        $certificate = self::operatesCrane($assignmentType)
            ? self::prop($user->personnelCredentials, $job->scheduled_start ?? now(), $jobTypes)
            : null;

        return ['crane_certificate' => $certificate, 'warnings' => self::warnings($certificate, $jobTypes)];
    }

    /** @param  list<string>  $types */
    public static function key(array $types): string
    {
        return implode('+', self::types($types));
    }

    /**
     * Sorted and without repeats, so equal sets compare equal.
     *
     * @param  array<array-key, string|null>  $types
     * @return list<string>
     */
    public static function types(array $types): array
    {
        $unique = array_unique(array_filter($types));
        sort($unique);

        return $unique;
    }

    /** @param  list<string>  $types */
    public static function describe(array $types): string
    {
        return implode(' and ', array_map(static fn (string $type): string => self::WORDS[$type], $types));
    }

    /**
     * @param  list<string>  $named
     * @param  list<string>  $jobTypes
     */
    public static function mismatchMessage(array $named, array $jobTypes): string
    {
        return sprintf('Certificate names %s; this job is for %s.', self::describe($named), self::describe($jobTypes));
    }

    /** Lower case, with a closing bracket and a comma kept as words: they end a phrase. */
    private static function certificateText(string $name): string
    {
        $text = (string) preg_replace(
            ['/\bw\/o\b/u', '/[)\]]/u', '/[,;]/u', '/[\/&+]/u', '/[\s_\-–—.:(\[]+/u'],
            [' without ', ' ) ', ' , ', ' and ', ' '],
            mb_strtolower($name),
        );

        return trim($text);
    }

    private static function normalise(string $text): string
    {
        return trim((string) preg_replace('/[\s_\-\/(),+&.]+/u', ' ', mb_strtolower($text)));
    }
}
