<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchPlanApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchPlanRequirementSlot;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Carbon;

/**
 * Writes dispatch plan versions for DispatchV2CommandService: creates and supersedes
 * plans, syncs requirement slots, and provides the snapshot, hashing and
 * canonicalization helpers. Call the writes inside the command's transaction, because
 * supersedePlan() takes row locks.
 */
final class DispatchV2PlanWriter
{
    /** @param array<string, mixed> $snapshot */
    public function createPlan(
        DispatchExecutionAttempt $attempt,
        User $actor,
        array $snapshot,
        DispatchPlanVersionStatus $status,
        ?Carbon $scheduledStart = null,
        ?Carbon $scheduledEnd = null,
    ): DispatchPlanVersion {
        $scheduledStart ??= $attempt->scheduled_start;
        $scheduledEnd ??= $attempt->scheduled_end;

        return DispatchPlanVersion::query()->create([
            'attempt_id' => $attempt->id,
            'workspace_key' => $attempt->workspace_key,
            'version' => ((int) $attempt->planVersions()->max('version')) + 1,
            'status' => $status,
            'snapshot' => $snapshot,
            'content_hash' => $this->contentHash($snapshot),
            'scheduled_start' => $scheduledStart,
            'scheduled_end' => $scheduledEnd,
            'created_by' => $actor->id,
        ]);
    }

    public function supersedePlan(DispatchPlanVersion $plan): void
    {
        $plan->approvals()
            ->whereIn('status', [DispatchPlanApprovalStatus::Pending->value, DispatchPlanApprovalStatus::Approved->value])
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->each->update(['status' => DispatchPlanApprovalStatus::Superseded]);
        $plan->assignmentOffers()
            ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->each(fn (DispatchAssignmentOffer $offer) => $offer->transitionTo(DispatchAssignmentOfferStatus::Withdrawn, [
                'withdrawn_at' => now(),
                'response_reason' => 'Plan version superseded.',
            ]));
        $plan->update(['status' => DispatchPlanVersionStatus::Superseded, 'superseded_at' => now()]);
    }

    public function syncRequirementSlots(DispatchExecutionAttempt $attempt, DispatchPlanVersion $plan, User $actor): void
    {
        if ($plan->requirementSlots()->exists()) {
            return;
        }

        $requirements = $plan->snapshot['mandatory_assignments'] ?? [];
        if (is_array($requirements)) {
            foreach ($requirements as $key => $value) {
                if (is_string($value)) {
                    $assignmentType = $value;
                    $slotKey = $value;
                    $userId = null;
                    $mandatory = true;
                } elseif (is_array($value) && is_string($value['assignment_type'] ?? $value['type'] ?? $value['slot'] ?? null)) {
                    $assignmentType = (string) ($value['assignment_type'] ?? $value['type'] ?? $value['slot']);
                    $slotKey = is_string($value['slot'] ?? null) ? $value['slot'] : (string) $key;
                    $userId = is_numeric($value['user_id'] ?? null) ? (int) $value['user_id'] : null;
                    $mandatory = (bool) ($value['is_mandatory'] ?? true);
                } else {
                    continue;
                }
                DispatchPlanRequirementSlot::query()->create([
                    'attempt_id' => $attempt->id,
                    'plan_version_id' => $plan->id,
                    'workspace_key' => $attempt->workspace_key,
                    'kind' => 'personnel',
                    'slot_key' => $slotKey,
                    'assignment_type' => $assignmentType,
                    'is_mandatory' => $mandatory,
                    'user_id' => $userId,
                    'created_by' => $actor->id,
                ]);
            }
        }

        $assets = $plan->snapshot['assets'] ?? [];
        if (is_array($assets)) {
            foreach ($assets as $key => $value) {
                if (! is_array($value)) {
                    continue;
                }
                $assetId = $value['asset_id'] ?? $value['operational_asset_id'] ?? $value['id'] ?? null;
                if (! is_numeric($assetId)) {
                    continue;
                }
                DispatchPlanRequirementSlot::query()->create([
                    'attempt_id' => $attempt->id,
                    'plan_version_id' => $plan->id,
                    'workspace_key' => $attempt->workspace_key,
                    'kind' => 'asset',
                    'slot_key' => is_string($value['slot'] ?? null) ? $value['slot'] : 'asset_'.$key,
                    'assignment_type' => is_string($value['assignment_type'] ?? null) ? $value['assignment_type'] : 'asset',
                    'is_mandatory' => (bool) ($value['is_mandatory'] ?? true),
                    'operational_asset_id' => (int) $assetId,
                    'created_by' => $actor->id,
                ]);
            }
        }
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @return array{0: Carbon|null, 1: Carbon|null}
     */
    public function planSchedule(array $snapshot, DispatchExecutionAttempt $attempt): array
    {
        $start = $this->dateValue($snapshot['scheduled_start'] ?? null) ?? $attempt->scheduled_start;
        $end = $this->dateValue($snapshot['scheduled_end'] ?? null) ?? $attempt->scheduled_end;

        return [$start, $end];
    }

    private function dateValue(mixed $value): ?Carbon
    {
        if ($value === null || $value instanceof Carbon) {
            return $value;
        }
        if (! is_string($value) || trim($value) === '') {
            return null;
        }
        try {
            return Carbon::parse($value);
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @param  array<string, mixed>  $defaults
     * @return array<string, mixed>
     */
    public function snapshot(mixed $snapshot, array $defaults): array
    {
        $snapshot = is_array($snapshot) ? $snapshot : [];
        foreach ($defaults as $key => $value) {
            $snapshot[$key] ??= $value;
        }

        return $snapshot;
    }

    /** @param array<string, mixed> $snapshot */
    public function contentHash(array $snapshot): string
    {
        return hash('sha256', (string) json_encode($snapshot, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    public function canonicalize(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        $normalized = [];
        foreach ($value as $key => $child) {
            $normalized[$key] = $this->canonicalize($child);
        }

        if (array_keys($normalized) !== range(0, count($normalized) - 1)) {
            ksort($normalized);
        }

        return $normalized;
    }
}
