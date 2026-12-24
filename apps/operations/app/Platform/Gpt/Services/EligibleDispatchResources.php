<?php

namespace App\Platform\Gpt\Services;

use App\Modules\Assignment\Queries\AssetCandidateQuery;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Loads field crew and equipment for advice in a fixed number of queries,
 * however many people and assets are on record.
 */
final class EligibleDispatchResources
{
    private const ALREADY_ASSIGNED = 'Asset is already assigned to this dispatch.';

    public function __construct(
        private readonly AssetCandidateQuery $assetCandidates,
    ) {}

    /**
     * Active field crew with every relation the eligibility check reads.
     *
     * @return Builder<User>
     */
    public function crewQuery(DispatchJob $job): Builder
    {
        return User::query()
            ->where('is_active', true)
            ->whereNull('suspended_at')
            ->whereHas('roles', fn ($roles) => $roles->where('name', RoleName::CraneOperator->value))
            ->with($this->crewRelations($job));
    }

    /** @return array<int|string, mixed> */
    public function crewRelations(DispatchJob $job): array
    {
        return [
            'roles:id,name',
            'personnelProfile',
            'personnelCredentials',
            'dispatchAssignments' => fn ($query) => $query->whereNull('active_until')->with('job'),
            'rentalOperatorAssignments' => fn ($query) => $query
                ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', $job->scheduled_start ?? now()))
                ->with('reservation:id,reference,status,dispatch_job_id'),
        ];
    }

    /**
     * Applies the checks that assigning, or reassigning on a live dispatch, applies on save.
     *
     * @param  Collection<int, OperationalAsset>  $assets
     * @return array<int, array{eligible: bool, still_fits: bool, readiness: string, activation_constraints: list<string>}>
     */
    public function assessAssets(Collection $assets, DispatchJob $job): array
    {
        $ids = array_values($assets->map(static fn (OperationalAsset $asset): int => (int) $asset->id)->all());
        $evidence = $this->assetCandidates->evidence($ids, $job, assets: $assets, requireActivationClearance: $job->status->isPostActivation());
        $assessments = [];
        foreach ($assets as $asset) {
            $assessment = $this->assetCandidates->assess($asset, $job, $evidence);
            $otherReasons = array_values(array_diff($assessment['reasons'], [self::ALREADY_ASSIGNED]));

            $assessments[(int) $asset->id] = [
                'eligible' => $assessment['eligible'],
                'still_fits' => $otherReasons === [],
                'readiness' => $assessment['readiness']['value'],
                'activation_constraints' => $assessment['activation_constraints'],
            ];
        }

        return $assessments;
    }
}
