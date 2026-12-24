<?php

namespace App\Platform\Gpt\Services;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Services\DispatchResourceRequirements;
use App\Platform\Gpt\Support\SensitiveTextRedactor;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;

/**
 * Builds the facts the model may see for one dispatch: the job, and only the
 * people and equipment that are eligible for the types it needs. People are
 * sent as ids; the server adds their names back after the model answers.
 */
final class BoundedContextBuilder
{
    public function __construct(
        private readonly DispatchResourceEligibility $eligibility,
        private readonly EligibleDispatchResources $resources,
        private readonly SensitiveTextRedactor $redactor,
    ) {}

    /**
     * @return array{
     *     context: array<string, mixed>,
     *     context_hash: string,
     *     automation_hash: string,
     *     input_references: array{user_ids: list<int>, asset_ids: list<int>},
     *     prompt_summary: string
     * }
     */
    public function buildForDispatchJob(DispatchJob $job): array
    {
        // Context hashes must represent the persisted dispatch state. Database
        // defaults (such as version) are not present on an in-memory model
        // immediately after create(), which would otherwise make a valid
        // recommendation appear stale during locked acceptance.
        $job = $job->fresh() ?? $job;

        $plan = $this->planRequirements($job);
        $personnelTypes = $this->requiredTypes($job, 'personnel', $plan, DispatchResourceRequirements::PERSONNEL_TYPES);
        $assetTypes = $this->requiredTypes($job, 'assets', $plan, DispatchResourceRequirements::ASSET_TYPES);
        [$personnelCandidates, $assignedPersonnel] = $this->personnel($job, $personnelTypes);
        [$assetCandidates, $assignedAssets] = $this->assets($job, $assetTypes);

        $context = [
            'job' => [
                'id' => (int) $job->id,
                'reference' => $job->reference,
                'title' => $this->redactor->text($job->title),
                'status' => $job->status->value,
                'priority' => $job->priority->value,
                'version' => $job->version,
                'schedule_timezone' => 'Asia/Manila',
                'scheduled_start' => $job->scheduled_start?->copy()->setTimezone('Asia/Manila')->toIso8601String(),
                'scheduled_end' => $job->scheduled_end?->copy()->setTimezone('Asia/Manila')->toIso8601String(),
                'requirements' => $this->redactor->value($job->requirements ?? []),
                'resource_requirements' => $job->resource_requirements,
                'site_name' => $this->redactor->text($job->site),
                'assigned_personnel' => $assignedPersonnel,
                'assigned_assets' => $assignedAssets,
            ],
            'personnel_candidates' => $personnelCandidates,
            'asset_candidates' => $assetCandidates,
        ];
        if ($plan !== null) {
            $context['plan_requirements'] = $this->redactor->value($plan);
        }

        return [
            'context' => $context,
            'context_hash' => $this->hash($context),
            'automation_hash' => $this->automationHash($context),
            'input_references' => [
                'user_ids' => array_column($personnelCandidates, 'user_id'),
                'asset_ids' => array_column($assetCandidates, 'asset_id'),
            ],
            'prompt_summary' => sprintf('Dispatch recommendation requested (priority: %s).', $job->priority->value),
        ];
    }

    /** @return array<string, mixed>|null */
    private function planRequirements(DispatchJob $job): ?array
    {
        $plan = $job->currentAttempt?->planVersions()->latest('version')->first();

        return $plan === null ? null : [
            'mandatory_assignments' => $plan->snapshot['mandatory_assignments'] ?? [],
            'assets' => $plan->snapshot['assets'] ?? [],
            'slots' => $plan->requirementSlots()->orderBy('id')->get(['slot_key', 'kind', 'assignment_type', 'is_mandatory', 'user_id', 'operational_asset_id'])->toArray(),
            'offers' => $plan->assignmentOffers()->orderBy('id')->get(['user_id', 'assignment_type', 'is_mandatory', 'status'])->toArray(),
        ];
    }

    /**
     * The types this dispatch needs, or every supported type when none is recorded.
     *
     * @param  array<string, mixed>|null  $plan
     * @param  list<string>  $supported
     * @return list<string>
     */
    private function requiredTypes(DispatchJob $job, string $group, ?array $plan, array $supported): array
    {
        $quantities = $job->resource_requirements[$group] ?? [];
        $needed = array_keys(array_filter($quantities, static fn (mixed $quantity): bool => (int) $quantity > 0));
        foreach (['mandatory_assignments', 'slots', 'assets'] as $source) {
            foreach (is_array($plan[$source] ?? null) ? $plan[$source] : [] as $row) {
                $needed[] = is_array($row) ? ($row['assignment_type'] ?? null) : null;
            }
        }
        $types = array_values(array_intersect($supported, $needed));

        return $types === [] ? $supported : $types;
    }

    /**
     * @param  list<string>  $types
     * @return array{list<array<string, mixed>>, list<array<string, mixed>>}
     */
    private function personnel(DispatchJob $job, array $types): array
    {
        $candidates = [];
        foreach ($this->resources->crewQuery($job)->orderBy('id')->get() as $user) {
            $eligibleTypes = [];
            $availability = 'not_recorded';
            foreach ($types as $type) {
                $assessment = $this->eligibility->personnel($user, $type, $job);
                if ($assessment['eligible']) {
                    $eligibleTypes[] = $type;
                    $availability = $assessment['availability']['value'];
                }
            }
            if ($eligibleTypes !== []) {
                $candidates[] = ['user_id' => (int) $user->id, 'assignment_types' => $eligibleTypes, 'availability' => $availability];
            }
        }

        $assigned = [];
        $assignments = $job->personnelAssignments()->open()->orderBy('id')->get(['user_id', 'assignment_type', 'response_status']);
        $crew = User::query()->with($this->resources->crewRelations($job))->findMany($assignments->pluck('user_id'))->keyBy('id');
        foreach ($assignments as $assignment) {
            $user = $crew->get($assignment->user_id);
            $assigned[] = [
                'user_id' => (int) $assignment->user_id,
                'assignment_type' => $assignment->assignment_type,
                'response_status' => $assignment->response_status->value,
                'needs_replacement' => $assignment->response_status === AssignmentResponse::Rejected
                    || ! $user instanceof User
                    || ! $this->eligibility->personnel($user, $assignment->assignment_type, $job, true)['eligible'],
            ];
        }

        return [$candidates, $assigned];
    }

    /**
     * @param  list<string>  $types
     * @return array{list<array<string, mixed>>, list<array<string, mixed>>}
     */
    private function assets(DispatchJob $job, array $types): array
    {
        // A mobile crane may fill a crane slot, as in the assignment picker.
        $kinds = in_array('crane', $types, true) ? array_values(array_unique([...$types, 'mobile_crane'])) : $types;
        $assignments = $job->assetAssignments()->open()->orderBy('id')->get(['operational_asset_id', 'assignment_type']);
        $assets = OperationalAsset::query()
            ->where(fn ($query) => $query->whereIn('kind', $kinds)->orWhereIn('id', $assignments->pluck('operational_asset_id')))
            ->orderBy('id')
            ->get();
        $assessments = $this->resources->assessAssets($assets, $job);

        $candidates = [];
        foreach ($assets as $asset) {
            $assessment = $assessments[(int) $asset->id];
            $fills = array_values(array_filter($types, static fn (string $type): bool => $asset->kind === $type
                || ($type === 'crane' && $asset->kind === 'mobile_crane')));
            if ($assessment['eligible'] && $fills !== []) {
                $candidates[] = [
                    'asset_id' => (int) $asset->id,
                    'code' => $asset->code,
                    'kind' => $asset->kind,
                    'assignment_types' => $fills,
                    'rated_capacity' => $asset->rated_capacity,
                    'capacity_unit' => $asset->capacity_unit,
                    'readiness' => $assessment['readiness'],
                    'activation_constraints' => $assessment['activation_constraints'],
                ];
            }
        }

        $assigned = [];
        foreach ($assignments as $assignment) {
            $assigned[] = [
                'operational_asset_id' => (int) $assignment->operational_asset_id,
                'assignment_type' => $assignment->assignment_type,
                'needs_replacement' => ! ($assessments[(int) $assignment->operational_asset_id]['still_fits'] ?? false),
            ];
        }

        return [$candidates, $assigned];
    }

    /**
     * Only a change in what the job needs, holds or could be given starts a new
     * automatic suggestion. The full context hash still guards human review.
     *
     * @param  array<string, mixed>  $context
     */
    private function automationHash(array $context): string
    {
        $job = $context['job'];

        return $this->hash([
            'schedule' => [$job['scheduled_start'], $job['scheduled_end']],
            'requirements' => [$job['requirements'], $job['resource_requirements'], $context['plan_requirements'] ?? null],
            'assigned' => [
                array_map(static fn (array $row): array => [$row['user_id'], $row['assignment_type'], $row['needs_replacement']], $job['assigned_personnel']),
                array_map(static fn (array $row): array => [$row['operational_asset_id'], $row['assignment_type'], $row['needs_replacement']], $job['assigned_assets']),
            ],
            'candidates' => [
                array_map(static fn (array $row): array => [$row['user_id'], $row['assignment_types']], $context['personnel_candidates']),
                array_map(static fn (array $row): array => [$row['asset_id'], $row['assignment_types']], $context['asset_candidates']),
            ],
        ]);
    }

    /** @param array<string, mixed> $facts */
    private function hash(array $facts): string
    {
        // Relationship and JSON-cast maps do not promise key order. Hash a
        // canonical form so unchanged context is not mistaken for stale data.
        return hash('sha256', json_encode($this->canonicalize($facts), JSON_THROW_ON_ERROR));
    }

    private function canonicalize(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        $normalized = array_map(fn (mixed $item): mixed => $this->canonicalize($item), $value);
        if (! array_is_list($normalized)) {
            ksort($normalized);
        }

        return $normalized;
    }
}
