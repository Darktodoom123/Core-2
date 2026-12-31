<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Data;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Collection;

/**
 * The crane operators and crane types of a job as they are after a change.
 *
 * @phpstan-type CraneOperator array{user_id: int, name: string, types: list<string>, names: list<string>, added: bool, supervises: bool}
 */
final readonly class CraneTypeState
{
    /**
     * @param  list<CraneOperator>  $operators
     * @param  list<string>  $jobTypes
     * @param  array<string, list<string>>  $codesByType  the units of each crane type
     */
    public function __construct(
        public array $operators,
        public array $jobTypes,
        public array $codesByType,
        public bool $craneAdded = false,
    ) {}

    /**
     * @param  Collection<int, User>  $operators  with their certificates loaded
     * @param  Collection<int, OperationalAsset>  $assets
     * @param  list<string>  $plannedTypes  cranes the typed plan still waits for
     * @param  list<int>  $addedUserIds
     * @param  list<int>  $addedAssetIds
     * @param  list<int>  $supervisorIds  who is on the job only as a lead or foreman
     */
    public static function of(DispatchJob $job, Collection $operators, Collection $assets, array $plannedTypes, array $addedUserIds = [], array $addedAssetIds = [], array $supervisorIds = []): self
    {
        $at = $job->scheduled_start ?? now();
        $codes = [];
        $craneAdded = false;
        foreach ($assets as $asset) {
            $type = CraneTypeCheck::ofAsset($asset->kind, $asset->subtype);
            if ($type !== null) {
                $codes[$type][] = $asset->code;
                $craneAdded = $craneAdded || in_array((int) $asset->getKey(), $addedAssetIds, true);
            }
        }

        return new self(
            array_values($operators->map(static fn (User $user): array => [
                'user_id' => (int) $user->getKey(),
                'name' => $user->name,
                ...CraneTypeCheck::certificate($user->personnelCredentials, $at),
                'added' => in_array((int) $user->getKey(), $addedUserIds, true),
                'supervises' => in_array((int) $user->getKey(), $supervisorIds, true),
            ])->all()),
            CraneTypeCheck::types([...array_keys($codes), ...$plannedTypes]),
            $codes,
            $craneAdded,
        );
    }

    /** The saved job as a page shows it, from the relations that page loaded. */
    public static function ofLoaded(DispatchJob $job): self
    {
        $crew = $job->personnelAssignments
            ->whereNull('active_until')
            ->whereIn('assignment_type', CraneTypeCheck::OPERATING_TYPES)
            ->loadMissing('user.personnelCredentials')
            ->toBase();
        $operators = $crew
            ->map(static fn (DispatchPersonnelAssignment $assignment): User => $assignment->user)
            ->unique('id')->values();
        $assignments = self::loadedAssets($job);

        return self::of($job, $operators, self::units($assignments), self::plannedTypes($job, $assignments), supervisorIds: self::supervisorIds(
            array_values($crew->map(static fn (DispatchPersonnelAssignment $assignment): array => ['user_id' => $assignment->user_id, 'assignment_type' => $assignment->assignment_type])->all()),
        ));
    }

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $crew
     * @return list<int>
     */
    public static function supervisorIds(array $crew): array
    {
        $operating = array_filter($crew, static fn (array $one): bool => ! in_array($one['assignment_type'], CraneTypeCheck::SUPERVISING_TYPES, true));

        return array_values(array_diff(array_column($crew, 'user_id'), array_column($operating, 'user_id')));
    }

    /**
     * The crane types of the saved job, with the typed plan's cranes still to come.
     *
     * @return list<string>
     */
    public static function typesOf(DispatchJob $job): array
    {
        $assignments = self::loadedAssets($job);
        $types = self::units($assignments)->map(static fn (OperationalAsset $asset): ?string => CraneTypeCheck::ofAsset($asset->kind, $asset->subtype));

        return CraneTypeCheck::types([...$types->all(), ...self::plannedTypes($job, $assignments)]);
    }

    /** @return list<CraneOperator> */
    public function mismatched(): array
    {
        return array_values(array_filter(
            $this->operators,
            fn (array $operator): bool => CraneTypeCheck::compare($operator['types'], $this->jobTypes) === 'mismatch',
        ));
    }

    public function operatorAdded(): bool
    {
        return in_array(true, array_column($this->operators, 'added'), true);
    }

    /**
     * @param  list<string>  $types
     * @return list<string>
     */
    public function codes(array $types): array
    {
        return array_merge(...array_values(array_intersect_key($this->codesByType, array_flip($types))));
    }

    /**
     * @param  Collection<int, DispatchAssetAssignment>  $assignments
     * @return Collection<int, OperationalAsset>
     */
    private static function units(Collection $assignments): Collection
    {
        return $assignments->pluck('asset')->whereInstanceOf(OperationalAsset::class)->values();
    }

    /** @return Collection<int, DispatchAssetAssignment> */
    private static function loadedAssets(DispatchJob $job): Collection
    {
        $assignments = $job->relationLoaded('assetAssignments') ? $job->assetAssignments : $job->assetAssignments()->get();

        return $assignments->whereNull('active_until')->loadMissing('asset')->toBase()->values();
    }

    /**
     * @param  Collection<int, DispatchAssetAssignment>  $assignments
     * @return list<string>
     */
    private static function plannedTypes(DispatchJob $job, Collection $assignments): array
    {
        return CraneTypeCheck::stillPlanned(
            $job->resource_requirements,
            array_values($assignments->map(static fn (DispatchAssetAssignment $assignment): string => $assignment->assignment_type)->all()),
        );
    }
}
