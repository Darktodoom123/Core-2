<?php

namespace Tracking\Services;

use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tracking\Models\LatestLocation;
use Tracking\Models\LocationSample;
use Tracking\Models\TrackingCommandReceipt;

final class TelemetryIngestService
{
    /**
     * Ingest a single location sample.
     *
     * @param  array<string, mixed>  $data
     * @return array{payload: array<string, mixed>, status: int}
     */
    public function ingest(array $data, ?string $commandId = null): array
    {
        $batch = [$data];
        if ($commandId !== null && $commandId !== '') {
            $batch[0]['command_id'] = $commandId;
        }

        $results = $this->ingestBatch($batch);

        return $results[0];
    }

    /**
     * Ingest a batch of location samples under ascending ID row locks on the primary database.
     *
     * @param  list<array<string, mixed>>  $batch
     * @return list<array{payload: array<string, mixed>, status: int, sample_id?: int, command_id?: ?string}>
     */
    public function ingestBatch(array $batch): array
    {
        if (empty($batch)) {
            return [];
        }

        $now = CarbonImmutable::now();
        $retentionCutoff = $now->subDays(30);

        // Pre-normalize samples and compute canonical hashes
        $normalizedSamples = [];
        $userIds = [];
        $assetIds = [];
        $commandIds = [];

        foreach ($batch as $index => $item) {
            $commandId = $item['command_id'] ?? null;
            $userId = (int) ($item['user_id'] ?? 0);
            $assetId = isset($item['operational_asset_id'])
                ? (int) $item['operational_asset_id']
                : null;
            $jobId = isset($item['dispatch_job_id'])
                ? (int) $item['dispatch_job_id']
                : null;
            $sharingEnabled = isset($item['sharing_enabled']) ? (bool) $item['sharing_enabled'] : true;

            $capturedAt = isset($item['captured_at'])
                ? CarbonImmutable::parse($item['captured_at'])
                : $now;
            $receivedAt = isset($item['received_at'])
                ? CarbonImmutable::parse($item['received_at'])
                : $now;

            // 30-day retention guardrail: immediately nullify coordinates for samples older than 30 days
            $isExpiredRetention = $capturedAt->lessThan($retentionCutoff);

            $rawLat = isset($item['latitude']) ? round((float) $item['latitude'], 7) : null;
            $rawLng = isset($item['longitude']) ? round((float) $item['longitude'], 7) : null;

            $lat = ($sharingEnabled && ! $isExpiredRetention) ? $rawLat : null;
            $lng = ($sharingEnabled && ! $isExpiredRetention) ? $rawLng : null;

            $accuracy = ($sharingEnabled && ! $isExpiredRetention && isset($item['accuracy_metres']))
                ? (float) $item['accuracy_metres']
                : null;
            $speed = ($sharingEnabled && ! $isExpiredRetention && isset($item['speed']))
                ? (float) $item['speed']
                : null;

            $rawRemarks = isset($item['remarks']) ? (string) $item['remarks'] : null;
            $remarks = $rawRemarks;
            if ($isExpiredRetention) {
                $remarks = trim(($rawRemarks ? $rawRemarks.' ' : '').'[COORDINATES_PURGED_RETENTION_EXPIRED]');
            }

            $canonicalPayload = [
                'user_id' => $userId,
                'operational_asset_id' => $assetId,
                'dispatch_job_id' => $jobId,
                'latitude' => $rawLat !== null ? round((float) $rawLat, 7) : null,
                'longitude' => $rawLng !== null ? round((float) $rawLng, 7) : null,
                'accuracy_metres' => isset($item['accuracy_metres']) ? round((float) $item['accuracy_metres'], 2) : null,
                'speed' => isset($item['speed']) ? round((float) $item['speed'], 2) : null,
                'remarks' => $rawRemarks,
                'source' => (string) ($item['source'] ?? 'mobile'),
                'sharing_enabled' => $sharingEnabled,
                'captured_at' => isset($item['captured_at']) ? $capturedAt->toIso8601String() : null,
            ];
            ksort($canonicalPayload);
            $payloadHash = hash('sha256', json_encode($canonicalPayload, JSON_THROW_ON_ERROR));

            $normalizedCommandId = is_string($commandId) && $commandId !== '' ? $commandId : null;

            $normalizedSamples[$index] = [
                'user_id' => $userId,
                'operational_asset_id' => $assetId,
                'dispatch_job_id' => $jobId,
                'latitude' => $lat,
                'longitude' => $lng,
                'accuracy_metres' => $accuracy,
                'speed' => $speed,
                'remarks' => $remarks,
                'source' => (string) ($item['source'] ?? 'mobile'),
                'sharing_enabled' => $sharingEnabled,
                'command_id' => $normalizedCommandId,
                'captured_at' => $capturedAt,
                'received_at' => $receivedAt,
                'payload_hash' => $payloadHash,
                'is_expired_retention' => $isExpiredRetention,
            ];

            if ($userId > 0) {
                $userIds[$userId] = true;
            }

            if ($assetId !== null) {
                $assetIds[$assetId] = true;
            }

            if ($normalizedCommandId !== null) {
                $commandIds[$normalizedCommandId] = true;
            }
        }

        // Batch-preload current asset holders so their user_ids participate in ascending lock order
        $uniqueAssetIds = array_keys($assetIds);
        if ($uniqueAssetIds !== []) {
            $assetHolderUserIds = LatestLocation::onWriteConnection()
                ->whereIn('operational_asset_id', $uniqueAssetIds)
                ->whereNotNull('user_id')
                ->pluck('user_id');

            foreach ($assetHolderUserIds as $holderId) {
                if ((int) $holderId > 0) {
                    $userIds[(int) $holderId] = true;
                }
            }
        }

        // Ascending sort of user IDs to avoid row-level lock deadlocks across concurrent batches
        $sortedUserIds = array_keys($userIds);
        sort($sortedUserIds, SORT_NUMERIC);

        $uniqueCommandIds = array_keys($commandIds);
        $dateFormat = (new LocationSample)->getDateFormat();
        $txNowFormatted = $now->format($dateFormat);
        $nowUnix = $now->getTimestamp();

        $runTransaction = function () use ($normalizedSamples, $sortedUserIds, $uniqueAssetIds, $uniqueCommandIds, $dateFormat, $txNowFormatted, $nowUnix): array {
            /** @var array<int, array<string, mixed>> $latestByUser */
            $latestByUser = [];
            /** @var array<int, int> $assetHolderByAssetId Maps operational_asset_id => user_id */
            $assetHolderByAssetId = [];
            /** @var array<int, array<string, mixed>> $nullUserAssetHolders */
            $nullUserAssetHolders = [];

            // Pessimistic row locking in ascending user ID order on the write connection
            if ($sortedUserIds !== []) {
                $lockedProjections = LatestLocation::onWriteConnection()
                    ->toBase()
                    ->whereIn('user_id', $sortedUserIds)
                    ->orderBy('user_id', 'asc')
                    ->lockForUpdate()
                    ->get();

                foreach ($lockedProjections as $projection) {
                    $state = $this->hydrateProjectionState($projection);
                    if ($state['user_id'] !== null) {
                        $latestByUser[$state['user_id']] = $state;
                        if ($state['operational_asset_id'] !== null) {
                            $assetHolderByAssetId[$state['operational_asset_id']] = $state['user_id'];
                        }
                    } elseif ($state['operational_asset_id'] !== null) {
                        $nullUserAssetHolders[$state['operational_asset_id']] = $state;
                    }
                }
            }

            // Guard against a concurrent worker claiming an asset between pre-lookup and tx lock
            if ($uniqueAssetIds !== []) {
                $missingAssetIds = array_values(array_diff(
                    $uniqueAssetIds,
                    array_keys($assetHolderByAssetId),
                    array_keys($nullUserAssetHolders)
                ));
                if ($missingAssetIds !== []) {
                    $concurrentHolders = LatestLocation::onWriteConnection()
                        ->toBase()
                        ->whereIn('operational_asset_id', $missingAssetIds)
                        ->orderBy('id', 'asc')
                        ->lockForUpdate()
                        ->get();

                    foreach ($concurrentHolders as $holder) {
                        $state = $this->hydrateProjectionState($holder);
                        if ($state['user_id'] !== null) {
                            if (! isset($latestByUser[$state['user_id']])) {
                                $latestByUser[$state['user_id']] = $state;
                            }
                            if ($state['operational_asset_id'] !== null) {
                                $assetHolderByAssetId[$state['operational_asset_id']] = $state['user_id'];
                            }
                        } elseif ($state['operational_asset_id'] !== null) {
                            $nullUserAssetHolders[$state['operational_asset_id']] = $state;
                        }
                    }
                }
            }

            // Batch-preload existing command receipts for strict idempotency checks
            /** @var array<string, array{payload_hash: ?string, response_payload: array<string, mixed>|string|null, status_code: int, location_sample_id: ?int, user_id: ?int}> $receiptsByCommandId */
            $receiptsByCommandId = [];
            if ($uniqueCommandIds !== []) {
                $existingReceipts = TrackingCommandReceipt::onWriteConnection()
                    ->toBase()
                    ->whereIn('command_id', $uniqueCommandIds)
                    ->lockForUpdate()
                    ->get(['command_id', 'payload_hash', 'response_payload', 'status_code', 'location_sample_id', 'user_id']);

                foreach ($existingReceipts as $existingReceipt) {
                    $receiptsByCommandId[(string) $existingReceipt->command_id] = [
                        'payload_hash' => $existingReceipt->payload_hash !== null ? (string) $existingReceipt->payload_hash : null,
                        'response_payload' => is_string($existingReceipt->response_payload) ? $existingReceipt->response_payload : null,
                        'status_code' => (int) $existingReceipt->status_code,
                        'location_sample_id' => $existingReceipt->location_sample_id !== null ? (int) $existingReceipt->location_sample_id : null,
                        'user_id' => $existingReceipt->user_id !== null ? (int) $existingReceipt->user_id : null,
                    ];
                }
            }

            /** @var array<int, array{payload: array<string, mixed>, status: int, sample_id?: int, command_id?: ?string}> $resultsByIndex */
            $resultsByIndex = [];
            /** @var array<string, array{payload_hash: string, result_index: int}> $inBatchCommands */
            $inBatchCommands = [];
            /** @var array<int, int> $deferredDuplicateResultIndex */
            $deferredDuplicateResultIndex = [];
            /** @var list<array<string, mixed>> $sampleRowsToInsert */
            $sampleRowsToInsert = [];
            /** @var list<array<string, mixed>> $samplePlan */
            $samplePlan = [];
            /** @var array<int, array<string, mixed>> $newLatestRowsByUser */
            $newLatestRowsByUser = [];
            /** @var array<int, array<string, mixed>> $newLatestWinnerByUser */
            $newLatestWinnerByUser = [];
            /** @var array<int, array<string, mixed>> $dirtyExistingLatestByUser */
            $dirtyExistingLatestByUser = [];
            /** @var list<int> $nullUserIdsToClear */
            $nullUserIdsToClear = [];

            // Pass 1: Resolve idempotency, asset ownership, and latest projection state in memory
            foreach ($normalizedSamples as $index => $sample) {
                $commandId = $sample['command_id'];
                $payloadHash = $sample['payload_hash'];
                $userId = $sample['user_id'];
                $assetId = $sample['operational_asset_id'];
                $jobId = $sample['dispatch_job_id'];
                $sharingEnabled = $sample['sharing_enabled'];
                $lat = $sample['latitude'];
                $lng = $sample['longitude'];
                /** @var CarbonImmutable $capturedAt */
                $capturedAt = $sample['captured_at'];
                /** @var CarbonImmutable $receivedAt */
                $receivedAt = $sample['received_at'];

                if ($commandId !== null) {
                    if (isset($receiptsByCommandId[$commandId])) {
                        $receipt = $receiptsByCommandId[$commandId];

                        if ($receipt['payload_hash'] !== null && ! hash_equals($receipt['payload_hash'], $payloadHash)) {
                            $resultsByIndex[$index] = [
                                'payload' => [
                                    'message' => 'This command ID was already used for a different command payload.',
                                    'error' => 'conflict',
                                ],
                                'status' => 409,
                                'command_id' => $commandId,
                            ];

                            continue;
                        }

                        $cachedPayload = is_string($receipt['response_payload'])
                            ? json_decode($receipt['response_payload'], true)
                            : $receipt['response_payload'];

                        if (! is_array($cachedPayload)) {
                            $sampleModel = $receipt['location_sample_id'] !== null
                                ? LocationSample::onWriteConnection()->find($receipt['location_sample_id'])
                                : null;
                            $cachedPayload = [
                                'data' => $sampleModel !== null
                                    ? $sampleModel->toDtoArray()
                                    : [
                                        'command_id' => $commandId,
                                        'location_sample_id' => $receipt['location_sample_id'],
                                        'user_id' => $receipt['user_id'],
                                    ],
                            ];
                        }

                        /** @var array<string, mixed> $typedPayload */
                        $typedPayload = $cachedPayload;
                        $cachedEntry = [
                            'payload' => $typedPayload,
                            'status' => $receipt['status_code'],
                            'command_id' => $commandId,
                        ];
                        if ($receipt['location_sample_id'] !== null) {
                            $cachedEntry['sample_id'] = $receipt['location_sample_id'];
                        }
                        $resultsByIndex[$index] = $cachedEntry;

                        continue;
                    }

                    if (isset($inBatchCommands[$commandId])) {
                        $prior = $inBatchCommands[$commandId];
                        if (! hash_equals($prior['payload_hash'], $payloadHash)) {
                            $resultsByIndex[$index] = [
                                'payload' => [
                                    'message' => 'This command ID was already used for a different command payload.',
                                    'error' => 'conflict',
                                ],
                                'status' => 409,
                                'command_id' => $commandId,
                            ];

                            continue;
                        }

                        $deferredDuplicateResultIndex[$index] = $prior['result_index'];

                        continue;
                    }
                }

                $existingState = $latestByUser[$userId] ?? null;
                $isNewerForUser = $existingState === null
                    || $existingState['captured_at'] === null
                    || $capturedAt->greaterThanOrEqualTo($existingState['captured_at']);

                // Ensure an asset is only claimed by a single user at any given time in latest_locations,
                // unless an out-of-order sample is older than the current holder's position or older than
                // this user's own latest projection (in which case it will not update latest_locations).
                $effectiveLatestAssetId = $assetId;
                if ($assetId !== null && $isNewerForUser) {
                    if (isset($assetHolderByAssetId[$assetId])) {
                        $holderUserId = $assetHolderByAssetId[$assetId];
                        if ($holderUserId !== $userId && isset($latestByUser[$holderUserId])) {
                            $holderState = $latestByUser[$holderUserId];
                            $holderTime = $holderState['captured_at'] ?? $holderState['received_at'];
                            if ($holderTime !== null && $holderTime->greaterThan($capturedAt)) {
                                $effectiveLatestAssetId = null;
                            } else {
                                $latestByUser[$holderUserId]['operational_asset_id'] = null;
                                unset($assetHolderByAssetId[$assetId]);
                                if ($holderState['id'] !== null) {
                                    $dirtyExistingLatestByUser[$holderUserId] = $latestByUser[$holderUserId];
                                } elseif (isset($newLatestRowsByUser[$holderUserId])) {
                                    $newLatestRowsByUser[$holderUserId]['operational_asset_id'] = null;
                                }
                            }
                        }
                    } elseif (isset($nullUserAssetHolders[$assetId])) {
                        $holderState = $nullUserAssetHolders[$assetId];
                        $holderTime = $holderState['captured_at'] ?? $holderState['received_at'];
                        if ($holderTime !== null && $holderTime->greaterThan($capturedAt)) {
                            $effectiveLatestAssetId = null;
                        } else {
                            if ($holderState['id'] !== null) {
                                $nullUserIdsToClear[] = (int) $holderState['id'];
                            }
                            unset($nullUserAssetHolders[$assetId]);
                        }
                    }
                }

                $capturedAtFormatted = $capturedAt->format($dateFormat);
                $receivedAtFormatted = $receivedAt->format($dateFormat);
                $samplePos = count($sampleRowsToInsert);

                $sampleRowsToInsert[] = [
                    'user_id' => $userId,
                    'operational_asset_id' => $assetId,
                    'dispatch_job_id' => $jobId,
                    'latitude' => $lat,
                    'longitude' => $lng,
                    'accuracy_metres' => $sample['accuracy_metres'],
                    'speed' => $sample['speed'],
                    'remarks' => $sample['remarks'],
                    'source' => $sample['source'],
                    'sharing_enabled' => $sharingEnabled,
                    'command_id' => $commandId,
                    'captured_at' => $capturedAtFormatted,
                    'received_at' => $receivedAtFormatted,
                    'created_at' => $txNowFormatted,
                    'updated_at' => $txNowFormatted,
                ];

                $sampleUpdatesLatest = false;

                if ($existingState !== null) {
                    /** @var ?CarbonImmutable $existingCapturedAt */
                    $existingCapturedAt = $existingState['captured_at'];
                    $isNewer = $isNewerForUser;

                    $canUpdateSharing = $isNewer;
                    if (! $existingState['sharing_enabled'] && $sharingEnabled) {
                        $canUpdateSharing = $existingCapturedAt === null || $capturedAt->greaterThan($existingCapturedAt);
                    }

                    if ($isNewer) {
                        $sampleUpdatesLatest = true;
                        $previousAssetId = $existingState['operational_asset_id'];
                        $effectiveSharing = $canUpdateSharing ? $sharingEnabled : false;

                        $updatedState = [
                            'id' => $existingState['id'],
                            'user_id' => $userId,
                            'operational_asset_id' => $effectiveLatestAssetId,
                            'dispatch_job_id' => $jobId,
                            'location_sample_id' => $existingState['location_sample_id'],
                            'latitude' => $effectiveSharing ? $lat : null,
                            'longitude' => $effectiveSharing ? $lng : null,
                            'accuracy_metres' => $effectiveSharing ? $sample['accuracy_metres'] : null,
                            'speed' => $effectiveSharing ? $sample['speed'] : null,
                            'remarks' => $sample['remarks'],
                            'source' => $sample['source'],
                            'sharing_enabled' => $effectiveSharing,
                            'command_id' => $commandId,
                            'captured_at' => $capturedAt,
                            'received_at' => $receivedAt,
                            'captured_at_formatted' => $capturedAtFormatted,
                            'received_at_formatted' => $receivedAtFormatted,
                        ];

                        $latestByUser[$userId] = $updatedState;

                        if ($previousAssetId !== null && $previousAssetId !== $effectiveLatestAssetId && ($assetHolderByAssetId[$previousAssetId] ?? null) === $userId) {
                            unset($assetHolderByAssetId[$previousAssetId]);
                        }
                        if ($effectiveLatestAssetId !== null) {
                            $assetHolderByAssetId[$effectiveLatestAssetId] = $userId;
                        }

                        if ($existingState['id'] !== null) {
                            $dirtyExistingLatestByUser[$userId] = $updatedState;
                        } else {
                            $newLatestRowsByUser[$userId] = [
                                'user_id' => $userId,
                                'operational_asset_id' => $effectiveLatestAssetId,
                                'dispatch_job_id' => $jobId,
                                'location_sample_id' => null,
                                'latitude' => $effectiveSharing ? $lat : null,
                                'longitude' => $effectiveSharing ? $lng : null,
                                'accuracy_metres' => $effectiveSharing ? $sample['accuracy_metres'] : null,
                                'speed' => $effectiveSharing ? $sample['speed'] : null,
                                'remarks' => $sample['remarks'],
                                'source' => $sample['source'],
                                'sharing_enabled' => $effectiveSharing,
                                'command_id' => $commandId,
                                'captured_at' => $capturedAtFormatted,
                                'received_at' => $receivedAtFormatted,
                                'created_at' => $txNowFormatted,
                                'updated_at' => $txNowFormatted,
                            ];
                            $newLatestWinnerByUser[$userId] = ['sample_pos' => $samplePos];
                        }
                    }

                    $dtoSnapshot = $latestByUser[$userId];
                } else {
                    $sampleUpdatesLatest = true;
                    $newState = [
                        'id' => null,
                        'user_id' => $userId,
                        'operational_asset_id' => $effectiveLatestAssetId,
                        'dispatch_job_id' => $jobId,
                        'location_sample_id' => null,
                        'latitude' => $lat,
                        'longitude' => $lng,
                        'accuracy_metres' => $sharingEnabled ? $sample['accuracy_metres'] : null,
                        'speed' => $sharingEnabled ? $sample['speed'] : null,
                        'remarks' => $sample['remarks'],
                        'source' => $sample['source'],
                        'sharing_enabled' => $sharingEnabled,
                        'command_id' => $commandId,
                        'captured_at' => $capturedAt,
                        'received_at' => $receivedAt,
                        'captured_at_formatted' => $capturedAtFormatted,
                        'received_at_formatted' => $receivedAtFormatted,
                    ];

                    $latestByUser[$userId] = $newState;
                    if ($effectiveLatestAssetId !== null) {
                        $assetHolderByAssetId[$effectiveLatestAssetId] = $userId;
                    }

                    $newLatestRowsByUser[$userId] = [
                        'user_id' => $userId,
                        'operational_asset_id' => $effectiveLatestAssetId,
                        'dispatch_job_id' => $jobId,
                        'location_sample_id' => null,
                        'latitude' => $lat,
                        'longitude' => $lng,
                        'accuracy_metres' => $sharingEnabled ? $sample['accuracy_metres'] : null,
                        'speed' => $sharingEnabled ? $sample['speed'] : null,
                        'remarks' => $sample['remarks'],
                        'source' => $sample['source'],
                        'sharing_enabled' => $sharingEnabled,
                        'command_id' => $commandId,
                        'captured_at' => $capturedAtFormatted,
                        'received_at' => $receivedAtFormatted,
                        'created_at' => $txNowFormatted,
                        'updated_at' => $txNowFormatted,
                    ];
                    $newLatestWinnerByUser[$userId] = ['sample_pos' => $samplePos];
                    $dtoSnapshot = $newState;
                }

                if ($commandId !== null) {
                    $inBatchCommands[$commandId] = [
                        'payload_hash' => $payloadHash,
                        'result_index' => $index,
                    ];
                }

                $samplePlan[] = [
                    'sample_pos' => $samplePos,
                    'result_index' => $index,
                    'user_id' => $userId,
                    'command_id' => $commandId,
                    'payload_hash' => $payloadHash,
                    'received_at_formatted' => $receivedAtFormatted,
                    'updates_latest' => $sampleUpdatesLatest,
                    'dto_snapshot' => $dtoSnapshot,
                ];
            }

            if ($sampleRowsToInsert === []) {
                ksort($resultsByIndex);

                return array_values($resultsByIndex);
            }

            // Bulk-insert all LocationSample rows and obtain generated IDs
            $sampleIds = $this->insertRowsReturningIds('location_samples', $sampleRowsToInsert);

            // Clear prior asset holders BEFORE inserting new LatestLocation rows or claiming assets
            // on existing rows so the unique operational_asset_id constraint is never transiently violated.
            if ($nullUserIdsToClear !== []) {
                LatestLocation::onWriteConnection()
                    ->toBase()
                    ->whereIn('id', $nullUserIdsToClear)
                    ->update([
                        'operational_asset_id' => null,
                        'updated_at' => $txNowFormatted,
                    ]);
            }

            /** @var array<int, int> $winningSampleIdByUser */
            $winningSampleIdByUser = [];
            if ($dirtyExistingLatestByUser !== []) {
                foreach ($samplePlan as $planItem) {
                    if ($planItem['updates_latest']) {
                        $winningSampleIdByUser[$planItem['user_id']] = $sampleIds[$planItem['sample_pos']];
                    }
                }

                // First pass: update rows that are releasing their asset (operational_asset_id === null)
                foreach ($dirtyExistingLatestByUser as $dirtyUserId => $dirtyState) {
                    if ($dirtyState['operational_asset_id'] !== null) {
                        continue;
                    }

                    $updateFields = $this->buildDirtyLatestUpdateFields(
                        $dirtyState,
                        $winningSampleIdByUser[$dirtyUserId] ?? null,
                        $txNowFormatted,
                    );

                    LatestLocation::onWriteConnection()
                        ->toBase()
                        ->where('id', (int) $dirtyState['id'])
                        ->update($updateFields);
                }
            }

            // Resolve location_sample_id on new LatestLocation rows before bulk-inserting them
            /** @var array<int, int> $newLatestIdByUser */
            $newLatestIdByUser = [];
            if ($newLatestRowsByUser !== []) {
                $newUsersOrder = array_keys($newLatestRowsByUser);
                $newLatestRows = [];
                foreach ($newUsersOrder as $newUserId) {
                    $row = $newLatestRowsByUser[$newUserId];
                    $row['location_sample_id'] = $sampleIds[$newLatestWinnerByUser[$newUserId]['sample_pos']];
                    $newLatestRows[] = $row;
                }

                $insertedLatestIds = $this->insertRowsReturningIds('latest_locations', $newLatestRows);
                foreach ($newUsersOrder as $idx => $newUserId) {
                    $newLatestIdByUser[$newUserId] = $insertedLatestIds[$idx];
                }
            }

            // Second pass: update existing rows that retain or claim an operational_asset_id
            if ($dirtyExistingLatestByUser !== []) {
                foreach ($dirtyExistingLatestByUser as $dirtyUserId => $dirtyState) {
                    if ($dirtyState['operational_asset_id'] === null) {
                        continue;
                    }

                    $updateFields = $this->buildDirtyLatestUpdateFields(
                        $dirtyState,
                        $winningSampleIdByUser[$dirtyUserId] ?? null,
                        $txNowFormatted,
                    );

                    LatestLocation::onWriteConnection()
                        ->toBase()
                        ->where('id', (int) $dirtyState['id'])
                        ->update($updateFields);
                }
            }

            // Pass 2: Materialize final response payloads and batch-insert command receipts
            /** @var list<array<string, mixed>> $pendingReceiptRows */
            $pendingReceiptRows = [];

            foreach ($samplePlan as $planItem) {
                $sampleId = $sampleIds[$planItem['sample_pos']];
                $userId = $planItem['user_id'];
                $dtoState = $planItem['dto_snapshot'];

                if ($dtoState['id'] === null) {
                    $dtoState['id'] = $newLatestIdByUser[$userId];
                }
                if ($planItem['updates_latest']) {
                    $dtoState['location_sample_id'] = $sampleId;
                }

                $responsePayload = [
                    'data' => $this->buildLatestLocationDto($dtoState, $nowUnix),
                ];

                $commandId = $planItem['command_id'];
                if ($commandId !== null) {
                    $pendingReceiptRows[] = [
                        'command_id' => $commandId,
                        'action' => 'telemetry.ingest',
                        'payload_hash' => $planItem['payload_hash'],
                        'user_id' => $userId,
                        'location_sample_id' => $sampleId,
                        'status_code' => 201,
                        'response_payload' => json_encode($responsePayload, JSON_THROW_ON_ERROR),
                        'received_at' => $planItem['received_at_formatted'],
                        'created_at' => $txNowFormatted,
                        'updated_at' => $txNowFormatted,
                    ];
                }

                $resultsByIndex[$planItem['result_index']] = [
                    'payload' => $responsePayload,
                    'status' => 201,
                    'sample_id' => $sampleId,
                    'command_id' => $commandId,
                ];
            }

            foreach ($deferredDuplicateResultIndex as $dupIndex => $originalResultIndex) {
                $resultsByIndex[$dupIndex] = $resultsByIndex[$originalResultIndex];
            }

            if ($pendingReceiptRows !== []) {
                TrackingCommandReceipt::onWriteConnection()->toBase()->insert($pendingReceiptRows);
            }

            ksort($resultsByIndex);

            return array_values($resultsByIndex);
        };

        for ($attempt = 0; $attempt < 3; $attempt++) {
            try {
                return DB::transaction($runTransaction, 2);
            } catch (QueryException $e) {
                if ($attempt === 2) {
                    throw $e;
                }
            }
        }

        return DB::transaction($runTransaction, 2);
    }

    /**
     * Build the column update map for an existing LatestLocation row.
     *
     * @param  array<string, mixed>  $dirtyState
     * @return array<string, mixed>
     */
    private function buildDirtyLatestUpdateFields(array $dirtyState, ?int $winningSampleId, string $txNowFormatted): array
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
    private function hydrateProjectionState(object $projection): array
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
    private function insertRowsReturningIds(string $table, array $rows): array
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
            foreach ($inserted as $item) {
                $itemVars = is_object($item) ? get_object_vars($item) : (array) $item;
                $ids[] = (int) ($itemVars['id'] ?? 0);
            }
        }

        return $ids;
    }

    /**
     * Build a LatestLocation DTO payload without per-row Eloquent hydration or now() calls.
     *
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    private function buildLatestLocationDto(array $state, int $nowUnix): array
    {
        /** @var ?CarbonImmutable $capturedAt */
        $capturedAt = $state['captured_at'];
        /** @var ?CarbonImmutable $receivedAt */
        $receivedAt = $state['received_at'];
        $sharingEnabled = (bool) $state['sharing_enabled'];
        $freshnessRef = $capturedAt ?? $receivedAt;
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
