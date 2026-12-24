<?php

namespace App\Platform\Gpt\Services;

use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;

/**
 * Turns the ids a model proposed into server-owned records. Anything the model
 * wrote about a person or asset is discarded; only offered ids survive.
 */
final class ProposedResourceResolver
{
    public function __construct(private readonly DispatchResourceEligibility $eligibility) {}

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>|null null when any proposed resource is unknown, repeated or not eligible
     */
    public function resolve(DispatchJob $job, array $payload, array $context): ?array
    {
        $personnel = $this->pick($payload['proposed_personnel'] ?? [], ['user_id'], $context['personnel_candidates'] ?? [], 'user_id', $this->openNeeds($context, 'personnel'));
        $assets = $this->pick($payload['proposed_assets'] ?? [], ['operational_asset_id', 'asset_id'], $context['asset_candidates'] ?? [], 'asset_id', $this->openNeeds($context, 'assets'));
        if ($personnel === null || $assets === null) {
            return null;
        }

        $people = User::query()->with('roles:id,name')->findMany(array_keys($personnel))->keyBy('id');
        $equipment = OperationalAsset::query()->findMany(array_keys($assets))->keyBy('id');
        $proposedPersonnel = [];
        foreach ($personnel as $id => $pick) {
            $user = $people->get($id);
            if (! $user instanceof User) {
                return null;
            }
            $proposedPersonnel[] = ['user_id' => $id, 'name' => $user->name, 'role' => $user->operationalRole()?->value, ...$pick];
        }
        $proposedAssets = [];
        foreach ($assets as $id => $pick) {
            $asset = $equipment->get($id);
            // The batched candidate check is confirmed with the one saving uses.
            if (! $asset instanceof OperationalAsset || ! $this->eligibility->asset($asset, $pick['assignment_type'], $job)['eligible']) {
                return null;
            }
            $proposedAssets[] = array_filter([
                'operational_asset_id' => $id,
                'name' => $asset->name,
                'asset_code' => $asset->code,
                'kind' => $asset->kind,
                'capacity' => $asset->rated_capacity === null ? null : trim(((float) $asset->rated_capacity).' '.$asset->capacity_unit),
                ...$pick,
            ], static fn (mixed $value): bool => $value !== null);
        }

        return [...$payload, 'proposed_personnel' => $proposedPersonnel, 'proposed_assets' => $proposedAssets];
    }

    /**
     * @param  list<string>  $idKeys
     * @param  array<int, mixed>  $candidates
     * @param  array<string, int>|null  $needs  open slots by type, or null when none are recorded
     * @return array<int, array{assignment_type: string, optional: bool}>|null
     */
    private function pick(mixed $rows, array $idKeys, array $candidates, string $candidateKey, ?array $needs): ?array
    {
        $offered = array_column($candidates, 'assignment_types', $candidateKey);
        $picked = [];
        foreach (is_array($rows) ? $rows : [] as $row) {
            $value = null;
            foreach ($idKeys as $key) {
                $value ??= is_array($row) ? ($row[$key] ?? null) : null;
            }
            $id = is_int($value) || (is_string($value) && ctype_digit($value)) ? (int) $value : 0;
            $types = $offered[$id] ?? [];
            if ($types === [] || isset($picked[$id])) {
                return null;
            }

            $type = $this->type($types, $row['assignment_type'] ?? null, $needs);
            $picked[$id] = ['assignment_type' => $type, 'optional' => $needs !== null && ($needs[$type] ?? 0) <= 0];
            if ($needs !== null) {
                $needs[$type] = ($needs[$type] ?? 0) - 1;
            }
        }

        return $picked;
    }

    /**
     * @param  non-empty-list<string>  $types
     * @param  array<string, int>|null  $needs
     */
    private function type(array $types, mixed $requested, ?array $needs): string
    {
        if (is_string($requested) && in_array($requested, $types, true)) {
            return $requested;
        }
        foreach ($types as $type) {
            if (($needs[$type] ?? 0) > 0) {
                return $type;
            }
        }

        return $types[0];
    }

    /**
     * @param  array<string, mixed>  $context
     * @return array<string, int>|null
     */
    private function openNeeds(array $context, string $group): ?array
    {
        $required = $context['job']['resource_requirements'][$group] ?? null;
        if (! is_array($required)) {
            return null;
        }
        $needs = array_map(intval(...), $required);
        foreach ($context['job']['assigned_'.$group] ?? [] as $assignment) {
            if (($assignment['needs_replacement'] ?? false) !== true) {
                $type = $assignment['assignment_type'];
                $needs[$type] = ($needs[$type] ?? 0) - 1;
            }
        }

        return $needs;
    }
}
