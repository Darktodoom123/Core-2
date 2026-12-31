<?php

namespace App\Platform\Gpt\Services;

use App\Modules\Assignment\Data\CraneTypeState;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Support\ProposedResources;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Facades\Gate;

/**
 * Prefills the normal assignment picker from a dispatch suggestion. It never
 * writes: the manager saves through the ordinary assignment action.
 */
final class SuggestionReview
{
    public function __construct(
        private readonly BoundedContextBuilder $contexts,
        private readonly DispatchResourceEligibility $eligibility,
    ) {}

    /**
     * @param  list<int>|null  $personnelIds  proposed people left ticked, or null for all
     * @param  list<int>|null  $assetIds  proposed equipment left ticked, or null for all
     * @return array{advice_id: int, expected_version: int, personnel: list<array<string, mixed>>, assets: list<array<string, mixed>>}|null
     */
    public function prefill(User $actor, DispatchJob $job, int $adviceId, ?array $personnelIds = null, ?array $assetIds = null): ?array
    {
        $recommendation = GptRecommendation::query()->find($adviceId);
        if ($recommendation === null || ! $recommendation->isDispatchSuggestionFor($job)
            || $recommendation->status !== GptRecommendationStatus::PendingReview
            || $recommendation->isExpired()
            || Gate::forUser($actor)->denies('decide', $recommendation)
            || Gate::forUser($actor)->denies('assignResources', $job)
            || $recommendation->isStale($this->contexts->buildForDispatchJob($job)['context_hash'])) {
            return null;
        }

        $proposed = ProposedResources::from($recommendation);
        $assets = array_values(array_filter($this->assets($job, $this->only($proposed->assets, $assetIds)), static fn (array $row): bool => $row['eligible']));
        $craneTypes = CraneTypeCheck::types([...CraneTypeState::typesOf($job), ...array_column($assets, 'crane_type')]);
        $personnel = $this->personnel($job, $this->only($proposed->personnel, $personnelIds), $craneTypes);

        return [
            'advice_id' => (int) $recommendation->id,
            'expected_version' => (int) $job->version,
            'personnel' => array_values(array_filter($personnel, static fn (array $row): bool => $row['eligible'])),
            'assets' => $assets,
        ];
    }

    /**
     * @param  array<int, string>  $types
     * @param  list<int>|null  $ids
     * @return array<int, string>
     */
    private function only(array $types, ?array $ids): array
    {
        return $ids === null ? $types : array_intersect_key($types, array_flip($ids));
    }

    /**
     * @param  array<int, string>  $types
     * @param  list<string>  $craneTypes  of the job with the proposed cranes
     * @return list<array<string, mixed>>
     */
    private function personnel(DispatchJob $job, array $types, array $craneTypes): array
    {
        $users = User::query()->with(['roles:id,name', 'personnelProfile', 'personnelCredentials', 'dispatchAssignments.job'])
            ->findMany(array_keys($types))->keyBy('id');
        $rows = [];
        foreach ($types as $id => $type) {
            $user = $users->get($id);
            if ($user instanceof User) {
                $rows[] = [
                    'id' => $id,
                    'name' => $user->name,
                    'assignment_type' => $type,
                    'assignment_label' => $this->eligibility->personnelAssignmentLabel($type),
                    ...$this->eligibility->personnel($user, $type, $job),
                    ...CraneTypeCheck::row($user, $type, $job, $craneTypes),
                ];
            }
        }

        return $rows;
    }

    /**
     * @param  array<int, string>  $types
     * @return list<array<string, mixed>>
     */
    private function assets(DispatchJob $job, array $types): array
    {
        $assets = OperationalAsset::query()->with(['inspections', 'latestDvirInspection'])->findMany(array_keys($types))->keyBy('id');
        $rows = [];
        foreach ($types as $id => $type) {
            $asset = $assets->get($id);
            if ($asset instanceof OperationalAsset) {
                $rows[] = [
                    'id' => $id,
                    'code' => $asset->code,
                    'name' => $asset->name,
                    'crane_type' => CraneTypeCheck::ofAsset($asset->kind, $asset->subtype),
                    'assignment_type' => $type,
                    'assignment_label' => $this->eligibility->assetAssignmentLabel($type),
                    ...$this->eligibility->asset($asset, $type, $job),
                ];
            }
        }

        return $rows;
    }
}
