<?php

namespace Tracking\Services;

use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Tracking\Models\LatestLocation;

/**
 * Row helpers for TelemetryIngestService: builds latest-location update fields and DTOs,
 * hydrates projection state from a stored row, and bulk-inserts rows returning their ids.
 */
final class TelemetryProjectionRows
{
    /**
     * Build the column update map for an existing LatestLocation row.
     *
     * @param  array<string, mixed>  $dirtyState
     * @return array<string, mixed>
     */
    public function buildDirtyLatestUpdateFields(array $dirtyState, ?int $winningSampleId, string $txNowFormatted): array
    {
        $updateFields = [
            'operational_asset_id' => $dirtyState['operational_asset_id'],
            'updated_at' => $txNowFormatted,
        ];

        if ($winningSampleId !== null) {
            $updateFields['dispatch_job_id'] = $dirtyState['dispatch_job_id'];
            $updateFields['location_sample_id'] = $winningSampleId;
            $updateFields['latitude'] = $dirtyState['latitude'];
            $updateFields['longitude'] = $dirtyState['longitude'];
            $updateFields['accuracy_metres'] = $dirtyState['accuracy_metres'];
            $updateFields['speed'] = $dirtyState['speed'];
            $updateFields['remarks'] = $dirtyState['remarks'];
            $updateFields['source'] = $dirtyState['source'];
            $updateFields['sharing_enabled'] = $dirtyState['sharing_enabled'];
            $updateFields['command_id'] = $dirtyState['command_id'];
            $updateFields['captured_at'] = $dirtyState['captured_at_formatted'];
            $updateFields['received_at'] = $dirtyState['received_at_formatted'];
        }

        return $updateFields;
    }

    /**
     * Hydrate an in-memory projection state map from a base LatestLocation row.
     *
     * @return array<string, mixed>
     */
    public function hydrateProjectionState(object $projection): array
    {
        $row = get_object_vars($projection);
        $capturedAt = is_string($row['captured_at'] ?? null) && $row['captured_at'] !== ''
            ? CarbonImmutable::parse($row['captured_at'])
            : null;
        $receivedAt = is_string($row['received_at'] ?? null) && $row['received_at'] !== ''
            ? CarbonImmutable::parse($row['received_at'])
            : null;

        return [
            'id' => (int) ($row['id'] ?? 0),
            'user_id' => isset($row['user_id']) ? (int) $row['user_id'] : null,
            'operational_asset_id' => isset($row['operational_asset_id']) ? (int) $row['operational_asset_id'] : null,
            'dispatch_job_id' => isset($row['dispatch_job_id']) ? (int) $row['dispatch_job_id'] : null,
            'location_sample_id' => isset($row['location_sample_id']) ? (int) $row['location_sample_id'] : null,
            'latitude' => isset($row['latitude']) ? (float) $row['latitude'] : null,
            'longitude' => isset($row['longitude']) ? (float) $row['longitude'] : null,
            'accuracy_metres' => isset($row['accuracy_metres']) ? (float) $row['accuracy_metres'] : null,
            'speed' => isset($row['speed']) ? (float) $row['speed'] : null,
            'remarks' => isset($row['remarks']) ? (string) $row['remarks'] : null,
            'source' => (string) ($row['source'] ?? 'mobile'),
            'sharing_enabled' => (bool) ($row['sharing_enabled'] ?? false),
            'command_id' => isset($row['command_id']) ? (string) $row['command_id'] : null,
            'captured_at' => $capturedAt,
            'received_at' => $receivedAt,
        ];
    }

    /**
     * Bulk-insert rows on the primary write connection and return generated IDs in order.
     *
     * @param  non-empty-list<array<string, mixed>>  $rows
     * @return list<int>
     */
    public function insertRowsReturningIds(string $table, array $rows): array
    {
        $query = DB::connection()->query()->from($table);
        $query->useWritePdo = true;

        if (count($rows) === 1) {
            return [(int) $query->insertGetId($rows[0])];
        }

        $conn = $query->getConnection();
        if (! $conn instanceof Connection || ! in_array($conn->getDriverName(), ['pgsql', 'sqlite'], true)) {
            $ids = [];
            foreach ($rows as $row) {
                $ids[] = (int) $query->newQuery()->insertGetId($row);
            }

            return $ids;
        }

        $columns = array_keys($rows[0]);
        $grammar = $conn->getQueryGrammar();
        $wrappedTable = $grammar->wrapTable($table);
        $wrappedCols = implode(', ', array_map($grammar->wrap(...), $columns));
        $rowPlaceholder = '('.implode(', ', array_fill(0, count($columns), '?')).')';
        $wrappedId = $grammar->wrap('id');

        $ids = [];
        foreach (array_chunk($rows, 50) as $chunk) {
            $placeholders = implode(', ', array_fill(0, count($chunk), $rowPlaceholder));
            $bindings = [];
            foreach ($chunk as $row) {
                foreach ($columns as $col) {
                    $bindings[] = $row[$col];
                }
            }

            $sql = "insert into {$wrappedTable} ({$wrappedCols}) values {$placeholders} returning {$wrappedId}";
            $inserted = $conn->select($sql, $bindings, false);
            $chunkIds = [];
            foreach ($inserted as $item) {
                $itemVars = is_object($item) ? get_object_vars($item) : (array) $item;
                $chunkIds[] = (int) ($itemVars['id'] ?? 0);
            }

            // IDs are assigned in row order, but RETURNING does not promise to list them that way.
            sort($chunkIds, SORT_NUMERIC);
            $ids = [...$ids, ...$chunkIds];
        }

        return $ids;
    }

    /**
     * Build a LatestLocation DTO payload without per-row Eloquent hydration or now() calls.
     *
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    public function buildLatestLocationDto(array $state, int $nowUnix): array
    {
        /** @var ?CarbonImmutable $capturedAt */
        $capturedAt = $state['captured_at'];
        /** @var ?CarbonImmutable $receivedAt */
        $receivedAt = $state['received_at'];
        $sharingEnabled = (bool) $state['sharing_enabled'];
        $freshnessRef = $receivedAt ?? $capturedAt;
        $hasCoordinates = $state['latitude'] !== null && $state['longitude'] !== null;
        $freshnessStatus = LatestLocation::computeFreshness(
            $freshnessRef,
            $sharingEnabled,
            $nowUnix,
            $hasCoordinates,
        );

        return [
            'id' => (int) $state['id'],
            'user_id' => $state['user_id'] !== null ? (int) $state['user_id'] : null,
            'operational_asset_id' => $state['operational_asset_id'] !== null ? (int) $state['operational_asset_id'] : null,
            'dispatch_job_id' => $state['dispatch_job_id'] !== null ? (int) $state['dispatch_job_id'] : null,
            'location_sample_id' => $state['location_sample_id'] !== null ? (int) $state['location_sample_id'] : null,
            'latitude' => $sharingEnabled && $state['latitude'] !== null ? (float) $state['latitude'] : null,
            'longitude' => $sharingEnabled && $state['longitude'] !== null ? (float) $state['longitude'] : null,
            'accuracy_metres' => $sharingEnabled && $state['accuracy_metres'] !== null ? (float) $state['accuracy_metres'] : null,
            'speed' => $sharingEnabled && $state['speed'] !== null ? (float) $state['speed'] : null,
            'remarks' => $state['remarks'],
            'source' => (string) $state['source'],
            'sharing_enabled' => $sharingEnabled,
            'command_id' => $state['command_id'],
            'captured_at' => $capturedAt?->toIso8601String(),
            'received_at' => $receivedAt?->toIso8601String(),
            'freshness_status' => $freshnessStatus,
        ];
    }
}
