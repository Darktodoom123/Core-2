<?php

namespace App\Platform\Gpt\Support;

use App\Platform\Gpt\Models\GptRecommendation;

/** Reads the people and equipment a stored dispatch suggestion proposed. */
final readonly class ProposedResources
{
    /**
     * @param  array<int, string>  $personnel  assignment type by user id
     * @param  array<int, string>  $assets  assignment type by asset id
     */
    private function __construct(
        public array $personnel,
        public array $assets,
    ) {}

    public static function from(GptRecommendation $recommendation): self
    {
        $payload = $recommendation->recommendation ?? [];

        return new self(
            self::types($payload['proposed_personnel'] ?? null, ['user_id'], 'crew'),
            self::types($payload['proposed_assets'] ?? null, ['operational_asset_id', 'asset_id'], 'equipment'),
        );
    }

    public function isEmpty(): bool
    {
        return $this->personnel === [] && $this->assets === [];
    }

    /**
     * The proposed resources a manager kept, with the role they were proposed for.
     *
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     * @return array{user_ids: list<int>, asset_ids: list<int>}
     */
    public function keptIn(array $personnel, array $assets): array
    {
        $keptPeople = array_filter($personnel, fn (array $row): bool => ($this->personnel[(int) $row['user_id']] ?? null) === $row['assignment_type']);
        $keptAssets = array_filter($assets, fn (array $row): bool => ($this->assets[(int) $row['operational_asset_id']] ?? null) === $row['assignment_type']);

        return [
            'user_ids' => array_values(array_map(static fn (array $row): int => (int) $row['user_id'], $keptPeople)),
            'asset_ids' => array_values(array_map(static fn (array $row): int => (int) $row['operational_asset_id'], $keptAssets)),
        ];
    }

    /**
     * @param  list<string>  $idKeys
     * @return array<int, string>
     */
    private static function types(mixed $rows, array $idKeys, string $fallbackType): array
    {
        $types = [];
        foreach (is_array($rows) ? $rows : [] as $row) {
            $id = 0;
            foreach ($idKeys as $key) {
                $id = is_array($row) && is_numeric($row[$key] ?? null) ? (int) $row[$key] : $id;
                if ($id > 0) {
                    break;
                }
            }
            if ($id > 0) {
                $type = $row['assignment_type'] ?? null;
                $types[$id] = is_string($type) && $type !== '' ? $type : $fallbackType;
            }
        }

        return $types;
    }
}
