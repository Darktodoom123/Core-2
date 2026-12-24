<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Data\DispatchReadinessProjection;
use App\Modules\Dispatch\Data\DispatchV2Mutation;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\DispatchV2CommandCode;
use App\Modules\Dispatch\Exceptions\DispatchV2CommandException;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchEmergencyOverride;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanRequirementSlot;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Planning\Services\ProjectShiftReadiness;
use App\Modules\Dispatch\Queries\DispatchReadinessEvaluator;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

final class DispatchV2CommandService
{
    public function __construct(
        private readonly DispatchV2TransactionEnvelope $transactions,
        private readonly DispatchV2Authorization $authorization,
        private readonly DispatchReadinessEvaluator $readiness,
        private readonly DispatchEmergencyOverrideCommandService $overrides,
        private readonly DispatchPlanMateriality $materiality,
        private readonly DispatchPreTripGate $preTripGate,
        private readonly ?UnitLinkReleaser $unitLinks = null,
    ) {}

    public function create(
        User $actor,
        DispatchJob|int $job,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        return $this->createInternal($actor, $job, $mutation, false);
    }

    public function createWithinTransaction(
        User $actor,
        DispatchJob|int $job,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        return $this->createInternal($actor, $job, $mutation, true);
    }

    private function createInternal(
        User $actor,
        DispatchJob|int $job,
        DispatchV2Mutation $mutation,
        bool $withinTransaction,
    ): DispatchExecutionAttempt {
        $operation = function (DispatchJob $legacyJob) use ($actor, $mutation): DispatchExecutionAttempt {
            $canonical = is_array($mutation->payload['canonical_handoff'] ?? null)
                ? $mutation->payload['canonical_handoff']
                : [];
            if ($legacyJob->canonicalHandoff()->exists() && (($canonical['allow_new_attempt'] ?? false) !== true)) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'The dispatch already has a canonical execution attempt.',
                );
            }

            $scheduleStart = $legacyJob->scheduled_start;
            $scheduleEnd = $legacyJob->scheduled_end;
            $snapshot = $this->snapshot($mutation->payload['plan_snapshot'] ?? [], [
                'scheduled_start' => $scheduleStart?->toIso8601String(),
                'scheduled_end' => $scheduleEnd?->toIso8601String(),
            ]);
            $sourceType = (string) ($canonical['source_type'] ?? $legacyJob->source_type ?: 'manual');
            $sourceId = (int) ($canonical['source_id'] ?? $legacyJob->source_id ?: $legacyJob->id);
            $sourceReference = (string) ($canonical['external_reference'] ?? $canonical['source_reference'] ?? $legacyJob->source_reference ?: $legacyJob->reference);
            $sourceSystem = (string) ($canonical['source_system'] ?? 'core2');
            $sourcePayload = is_array($canonical['payload'] ?? null)
                ? $canonical['payload']
                : ['legacy_dispatch_job_id' => $legacyJob->id, 'reference' => $legacyJob->reference];
            $sourcePayloadHash = hash('sha256', (string) json_encode($this->canonicalize($sourcePayload), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
            $claimId = $legacyJob->getAttribute('_dispatch_v2_idempotency_key_id');

            $sourceTypeEnum = DispatchSourceType::tryFrom($sourceType);
            if (! $sourceTypeEnum instanceof DispatchSourceType || $sourceId < 1 || $sourceSystem === '' || strlen($sourceSystem) > 64) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'The canonical source identity is invalid.',
                );
            }
            if ($sourceReference === '' || strlen($sourceReference) > 128) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'The canonical source reference is invalid.',
                );
            }
            if ($legacyJob->source_type !== null && (string) $legacyJob->source_type !== $sourceType) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'The canonical source type does not match the legacy source link.',
                );
            }
            if ($legacyJob->source_id !== null && (int) $legacyJob->source_id !== $sourceId) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'The canonical source identifier does not match the legacy source link.',
                );
            }
            if ($sourceTypeEnum === DispatchSourceType::Manual && $sourceId !== (int) $legacyJob->id) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'A manual canonical source must belong to its legacy dispatch.',
                );
            }
            if ($mutation->idempotencyKey !== null) {
                $expectedOwner = $sourceTypeEnum === DispatchSourceType::Manual
                    ? [User::class, $actor->id]
                    : [$sourceTypeEnum->value, $sourceId];
                $actualOwner = [$mutation->idempotencyOwnerType, $mutation->idempotencyOwnerId ?? $actor->id];
                if ($actualOwner !== $expectedOwner) {
                    throw new DispatchV2CommandException(
                        DispatchV2CommandCode::Forbidden,
                        'The idempotency owner is not authorized for this canonical source.',
                        status: 403,
                    );
                }
            }

            $allowNewAttempt = ($canonical['allow_new_attempt'] ?? false) === true;
            $handoff = DispatchHandoff::query()
                ->where('workspace_key', $mutation->workspaceKey)
                ->where('source_system', $sourceSystem)
                ->where('source_type', $sourceType)
                ->where('source_id', $sourceId)
                ->lockForUpdate()
                ->first();
            if ($handoff instanceof DispatchHandoff && ! $allowNewAttempt) {
                throw new DispatchV2CommandException(
                    DispatchV2CommandCode::InvalidCommand,
                    'The canonical source already has an execution attempt.',
                );
            }
            if (! $handoff instanceof DispatchHandoff) {
                $handoff = DispatchHandoff::query()->create([
                    'workspace_key' => $mutation->workspaceKey,
                    'source_system' => $sourceSystem,
                    'source_type' => $sourceType,
                    'source_id' => $sourceId,
                    'source_reference' => $sourceReference,
                    'external_reference' => $sourceReference,
                    'payload_hash' => $sourcePayloadHash,
                    'inbound_owner_type' => $mutation->idempotencyKey !== null ? $mutation->idempotencyOwnerType : null,
                    'inbound_owner_id' => $mutation->idempotencyKey !== null ? ($mutation->idempotencyOwnerId ?? $actor->id) : null,
                    'inbound_idempotency_key' => $mutation->idempotencyKey,
                    'inbound_idempotency_key_id' => is_numeric($claimId) ? (int) $claimId : null,
                    'received_at' => now(),
                    'snapshot_at' => now(),
                    'legacy_dispatch_job_id' => $legacyJob->id,
                    'created_by' => $actor->id,
                    'compatibility_state' => $canonical !== [] ? 'v2_source_command' : 'v2_command',
                    'legacy_snapshot' => [
                        'reference' => $legacyJob->reference,
                        'legacy_status' => (string) $legacyJob->getRawOriginal('status'),
                        'canonical_source_payload' => $sourcePayload,
                    ],
                ]);
            }

            $attemptNumber = ((int) $handoff->attempts()->lockForUpdate()->get()->max('attempt_number')) + 1;

            $attempt = DispatchExecutionAttempt::query()->create([
                'handoff_id' => $handoff->id,
                'workspace_key' => $mutation->workspaceKey,
                'correlation_id' => (string) ($canonical['correlation_id'] ?? $mutation->payload['correlation_id'] ?? Str::uuid()),
                'attempt_number' => $attemptNumber,
                'replaces_attempt_id' => null,
                'replacement_policy' => $handoff->wasRecentlyCreated ? null : ($canonical['replacement_policy'] ?? 'source_replan'),
                'replacement_reason' => $handoff->wasRecentlyCreated ? null : $mutation->reason,
                'legacy_dispatch_job_id' => $legacyJob->id,
                'status' => DispatchAttemptStatus::Draft,
                'legacy_status' => (string) $legacyJob->getRawOriginal('status'),
                'compatibility_state' => 'v2_command',
                'scheduled_start' => $scheduleStart,
                'scheduled_end' => $scheduleEnd,
                'version' => 1,
                'legacy_snapshot' => ['reference' => $legacyJob->reference],
                'created_by' => $actor->id,
            ]);
            $attempt->v2IdempotencyKeyId = is_numeric($claimId) ? (int) $claimId : null;

            $plan = $this->createPlan($attempt, $actor, $snapshot, DispatchPlanVersionStatus::Draft);
            $attempt->setRelation('handoff', $handoff);
            $this->transactions->recordMutation(
                $actor,
                $attempt,
                'dispatch.v2.attempt.created',
                [],
                ['status' => DispatchAttemptStatus::Draft->value, 'version' => 1, 'plan_version' => $plan->version],
                $mutation->reason,
                $plan->id,
            );

            return $attempt->refresh()->setRelation('handoff', $handoff);
        };
        $replay = fn (array $payload): DispatchExecutionAttempt => $this->replayAttempt($payload, $mutation->workspaceKey);
        $result = $withinTransaction
            ? $this->transactions->runForCreateWithinTransaction($actor, $job, $mutation, 'dispatch.v2.attempt.create', $operation, $replay)
            : $this->transactions->runForCreate($actor, $job, $mutation, 'dispatch.v2.attempt.create', $operation, $replay);

        return $this->asAttempt($result);
    }

    public function submitPlan(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        DispatchV2Mutation $mutation,
    ): DispatchPlanVersion {
        $result = $this->transactions->runForAttempt(
            $actor,
            $attempt,
            $mutation,
            'dispatch.v2.plan.submit',
            'submit',
            function (DispatchExecutionAttempt $lockedAttempt) use ($actor, $mutation): DispatchPlanVersion {
                $plan = $lockedAttempt->planVersions()->orderByDesc('version')->orderByDesc('id')->lockForUpdate()->first();
                $snapshot = $this->snapshot(
                    $mutation->payload['snapshot'] ?? ($plan === null ? [] : $plan->snapshot),
                    [
                        'scheduled_start' => $lockedAttempt->scheduled_start?->toIso8601String(),
                        'scheduled_end' => $lockedAttempt->scheduled_end?->toIso8601String(),
                    ],
                );

                $before = ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version];
                [$scheduledStart, $scheduledEnd] = $this->planSchedule($snapshot, $lockedAttempt);

                // Submitting confirms the plan; there is no separate approval step.
                // An unchanged plan that is already sealed is confirmed in place;
                // a superseded plan or a material change starts a new version.
                $confirmableInPlace = $plan instanceof DispatchPlanVersion
                    && in_array($plan->status, [
                        DispatchPlanVersionStatus::Submitted,
                        DispatchPlanVersionStatus::Rejected,
                        DispatchPlanVersionStatus::Approved,
                    ], true)
                    && ! $this->materiality->changed($plan, $snapshot, $scheduledStart, $scheduledEnd);
                if ($confirmableInPlace && $plan->status === DispatchPlanVersionStatus::Approved) {
                    return $plan->refresh();
                }

                if ($plan instanceof DispatchPlanVersion && $plan->status === DispatchPlanVersionStatus::Draft) {
                    $plan->update([
                        'snapshot' => $snapshot,
                        'content_hash' => $this->contentHash($snapshot),
                        'scheduled_start' => $scheduledStart,
                        'scheduled_end' => $scheduledEnd,
                    ]);
                } elseif (! $confirmableInPlace) {
                    if ($plan instanceof DispatchPlanVersion) {
                        $this->supersedePlan($plan);
                    }
                    $plan = $this->createPlan($lockedAttempt, $actor, $snapshot, DispatchPlanVersionStatus::Draft, $scheduledStart, $scheduledEnd);
                }

                /** @var DispatchPlanVersion $plan */
                $plan->update([
                    'status' => DispatchPlanVersionStatus::Approved,
                    'submitted_by' => $actor->id,
                    'submitted_at' => now(),
                    'sealed_at' => $confirmableInPlace ? ($plan->sealed_at ?? now()) : now(),
                ]);
                $lockedAttempt->update(['scheduled_start' => $scheduledStart, 'scheduled_end' => $scheduledEnd]);
                $this->syncRequirementSlots($lockedAttempt, $plan, $actor);
                $this->incrementAttempt($lockedAttempt);
                $lockedAttempt->refresh();
                $this->transactions->recordMutation(
                    $actor,
                    $lockedAttempt,
                    'dispatch.v2.plan.submitted',
                    $before,
                    ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version, 'plan_version' => $plan->version, 'plan_status' => $plan->status->value],
                    $mutation->reason,
                    $plan->id,
                );

                return $plan->refresh();
            },
            fn (array $payload): DispatchPlanVersion => $this->replayPlan($payload, $mutation->workspaceKey),
        );

        return $this->asPlan($result);
    }

    public function dispatch(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        $result = $this->transactions->runForAttempt(
            $actor,
            $attempt,
            $mutation,
            'dispatch.v2.execution.dispatch',
            'dispatch',
            function (DispatchExecutionAttempt $lockedAttempt) use ($actor, $mutation): DispatchExecutionAttempt {
                app(ProjectShiftReadiness::class)->assertAttemptReady($lockedAttempt);
                if ($lockedAttempt->archived_at !== null) {
                    throw $this->archived();
                }
                if ($lockedAttempt->status !== DispatchAttemptStatus::Draft) {
                    throw $this->invalidTransition('Only a draft dispatch can be dispatched.');
                }

                $projection = $this->readiness->evaluate($lockedAttempt, lock: true);
                $override = null;
                if (! $projection->ready) {
                    $currentPlan = $lockedAttempt->planVersions()->orderByDesc('version')->orderByDesc('id')->first();
                    $override = $currentPlan instanceof DispatchPlanVersion
                        ? $this->overrides->usableFor($lockedAttempt, $currentPlan->id, $projection->blockers)
                        : null;
                    $remainingBlockers = array_values(array_filter(
                        $projection->blockers,
                        static fn ($blocker): bool => $override === null || ! in_array($blocker->code->value, $override->scope['blocker_codes'] ?? [], true),
                    ));
                    $hasBlockingRemaining = array_filter($remainingBlockers, static fn ($blocker): bool => $blocker->severity->value === 'blocking') !== [];
                    if (! $hasBlockingRemaining && $override instanceof DispatchEmergencyOverride) {
                        // The explicit override is consumed only after the execution state mutation succeeds.
                    } else {
                        $override = null;
                    }
                }
                if (! $projection->ready && ! $override instanceof DispatchEmergencyOverride) {
                    throw new DispatchV2CommandException(
                        DispatchV2CommandCode::NotReady,
                        'The dispatch is not ready for execution.',
                        ['blockers' => $projection->blockerArrays()],
                    );
                }

                $before = ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version];
                $lockedAttempt->update([
                    'status' => DispatchAttemptStatus::Dispatched,
                    'activated_by' => $actor->id,
                    'version' => $lockedAttempt->version + 1,
                ]);
                if ($override instanceof DispatchEmergencyOverride) {
                    $this->overrides->consume($override);
                }
                $lockedAttempt->refresh();
                $this->transactions->recordMutation(
                    $actor,
                    $lockedAttempt,
                    'dispatch.v2.execution.dispatched',
                    $before,
                    ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version],
                    $mutation->reason,
                    null,
                    null,
                    null,
                    null,
                    $override?->id,
                );

                return $lockedAttempt;
            },
            fn (array $payload): DispatchExecutionAttempt => $this->replayAttempt($payload, $mutation->workspaceKey),
        );

        return $this->asAttempt($result);
    }

    public function progress(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        DispatchAttemptStatus $next,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        $result = $this->transactions->runForAttempt(
            $actor,
            $attempt,
            $mutation,
            'dispatch.v2.execution.progress:'.$next->value,
            'progress',
            function (DispatchExecutionAttempt $lockedAttempt) use ($actor, $next, $mutation): DispatchExecutionAttempt {
                if ($lockedAttempt->archived_at !== null) {
                    throw $this->archived();
                }
                if (in_array($next, [DispatchAttemptStatus::Draft, DispatchAttemptStatus::Dispatched, DispatchAttemptStatus::Cancelled], true)) {
                    throw $this->invalidTransition('That execution step is not a progress transition.');
                }

                if ($lockedAttempt->status->isTerminal()) {
                    throw new DispatchV2CommandException(
                        DispatchV2CommandCode::TerminalRecord,
                        'Terminal dispatch records cannot be progressed.',
                    );
                }

                $expectedNext = $lockedAttempt->status->nextProgressStatus();

                if ($expectedNext !== $next) {
                    throw $this->invalidTransition('That execution step is not available from the current state.');
                }

                $legacyJob = $lockedAttempt->legacy_dispatch_job_id !== null
                    ? DispatchJob::query()->find($lockedAttempt->legacy_dispatch_job_id)
                    : null;

                if ($legacyJob !== null && in_array($next, [DispatchAttemptStatus::EnRoute, DispatchAttemptStatus::Arrived, DispatchAttemptStatus::Working], true)) {
                    $lockedOut = $this->preTripGate->lockedOutAssetCodes($legacyJob);
                    if ($lockedOut !== []) {
                        throw new DispatchV2CommandException(
                            DispatchV2CommandCode::NotReady,
                            'Dispatch cannot continue while assigned asset '.implode(', ', $lockedOut).' is locked out for maintenance or unavailable.',
                        );
                    }

                    if (in_array($next, [DispatchAttemptStatus::EnRoute, DispatchAttemptStatus::Working], true) && $this->preTripGate->requiresActiveAsset($legacyJob)) {
                        throw new DispatchV2CommandException(
                            DispatchV2CommandCode::NotReady,
                            'Assign an active asset before starting the route or work.',
                        );
                    }

                    if ($next === DispatchAttemptStatus::EnRoute) {
                        $missing = $this->preTripGate->missingAssetCodes($legacyJob);
                        if ($missing !== []) {
                            throw new DispatchV2CommandException(
                                DispatchV2CommandCode::NotReady,
                                'Complete a signed, defect-free pre-trip DVIR for '.implode(', ', $missing).' before starting the route or work.',
                            );
                        }
                    }
                }

                $isLead = $this->authorization->isDesignatedLead($actor, $lockedAttempt);
                $operationalOverride = ! $isLead;
                if ($operationalOverride) {
                    if (($mutation->payload['operational_override'] ?? false) !== true) {
                        throw new DispatchV2CommandException(
                            DispatchV2CommandCode::Forbidden,
                            'Global execution may only be progressed by the accepted lead or an explicit operational override.',
                            status: 403,
                        );
                    }
                    $this->requireReason($mutation);
                }

                $before = ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version];
                $lockedAttempt->update(['status' => $next, 'version' => $lockedAttempt->version + 1]);
                $lockedAttempt->refresh();

                if ($next === DispatchAttemptStatus::Completed && $legacyJob !== null) {
                    $userIds = $legacyJob->personnelAssignments()->whereNull('active_until')->orderBy('id')->pluck('user_id')->all();
                    $assetIds = $legacyJob->assetAssignments()->whereNull('active_until')->orderBy('id')->pluck('operational_asset_id')->all();
                    ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchJob(
                        $legacyJob->id,
                        UnitLinkReleaseReason::DispatchCompleted,
                        $userIds,
                        $assetIds,
                    );
                    EquipmentHandover::cancelPendingForJob($legacyJob->id);
                    ApprovalRequest::closePendingForDispatch((int) $legacyJob->id, $actor, 'Dispatch job was completed.');
                }

                $this->transactions->recordMutation(
                    $actor,
                    $lockedAttempt,
                    'dispatch.v2.execution.progressed',
                    $before,
                    ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version, 'operational_override' => $operationalOverride, 'override_actor_id' => $operationalOverride ? $actor->id : null],
                    $mutation->reason,
                );

                return $lockedAttempt;
            },
            fn (array $payload): DispatchExecutionAttempt => $this->replayAttempt($payload, $mutation->workspaceKey),
        );

        return $this->asAttempt($result);
    }

    public function cancel(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        $this->requireReason($mutation);
        $result = $this->transactions->runForAttempt(
            $actor,
            $attempt,
            $mutation,
            'dispatch.v2.execution.cancel',
            'cancel',
            function (DispatchExecutionAttempt $lockedAttempt) use ($actor, $mutation): DispatchExecutionAttempt {
                if ($lockedAttempt->archived_at !== null) {
                    throw $this->archived();
                }
                if (in_array($lockedAttempt->status, [DispatchAttemptStatus::Completed, DispatchAttemptStatus::Cancelled], true)) {
                    throw new DispatchV2CommandException(
                        DispatchV2CommandCode::TerminalRecord,
                        'Terminal dispatch records cannot be cancelled.',
                    );
                }

                $now = now()->toImmutable();
                $reason = trim((string) $mutation->reason);
                $before = ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version];

                $openOffers = $lockedAttempt->offers()
                    ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();
                foreach ($openOffers as $offer) {
                    $offer->release($actor->id, $reason, $now);
                }

                $lockedAttempt->update([
                    'status' => DispatchAttemptStatus::Cancelled,
                    'cancelled_by' => $actor->id,
                    'cancellation_reason' => $reason,
                    'designated_lead_offer_id' => null,
                    'lead_designated_by' => null,
                    'lead_designated_at' => null,
                    'lead_designation_reason' => null,
                    'version' => $lockedAttempt->version + 1,
                ]);
                $lockedAttempt->refresh();

                $this->releaseLegacyResources($lockedAttempt, UnitLinkReleaseReason::DispatchCancelled, $now);
                if ($lockedAttempt->legacy_dispatch_job_id !== null) {
                    ApprovalRequest::closePendingForDispatch((int) $lockedAttempt->legacy_dispatch_job_id, $actor, 'Dispatch job was cancelled.');
                }

                $this->transactions->recordMutation(
                    $actor,
                    $lockedAttempt,
                    'dispatch.v2.execution.cancelled',
                    $before,
                    ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version],
                    $reason,
                );

                return $lockedAttempt;
            },
            fn (array $payload): DispatchExecutionAttempt => $this->replayAttempt($payload, $mutation->workspaceKey),
        );

        return $this->asAttempt($result);
    }

    public function reopen(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        $result = $this->transactions->runForAttempt(
            $actor,
            $attempt,
            $mutation,
            'dispatch.v2.execution.reopen',
            'reopen',
            function (DispatchExecutionAttempt $lockedAttempt) use ($actor, $mutation): DispatchExecutionAttempt {
                if ($lockedAttempt->archived_at !== null) {
                    throw $this->archived();
                }
                if ($lockedAttempt->status !== DispatchAttemptStatus::Cancelled) {
                    throw $this->invalidTransition('Only a cancelled execution can be reopened as a replacement attempt.');
                }

                $replacementPolicy = is_string($mutation->payload['replacement_policy'] ?? null)
                    ? trim((string) $mutation->payload['replacement_policy'])
                    : 'cancelled_replacement';
                if ($replacementPolicy !== 'cancelled_replacement') {
                    throw new DispatchV2CommandException(
                        DispatchV2CommandCode::InvalidCommand,
                        'The replacement policy is not authorized for this execution.',
                    );
                }

                $trimmedReason = $mutation->reason !== null ? trim($mutation->reason) : null;
                $reason = $trimmedReason !== '' ? $trimmedReason : null;

                $handoff = $lockedAttempt->handoff;
                $handoffAttempts = DispatchExecutionAttempt::query()
                    ->where('handoff_id', $handoff->id)
                    ->where('workspace_key', $lockedAttempt->workspace_key)
                    ->lockForUpdate()
                    ->get();
                $nextNumber = ((int) $handoffAttempts->max('attempt_number')) + 1;
                $legacyDispatchJobId = $lockedAttempt->legacy_dispatch_job_id ?? $handoff->legacy_dispatch_job_id;
                if ($lockedAttempt->legacy_dispatch_job_id !== null) {
                    // Preserve the unique legacy_dispatch_job_id link on the new active attempt.
                    $lockedAttempt->update(['legacy_dispatch_job_id' => null]);
                }
                $replacement = DispatchExecutionAttempt::query()->create([
                    'handoff_id' => $handoff->id,
                    'workspace_key' => $lockedAttempt->workspace_key,
                    'correlation_id' => (string) Str::uuid(),
                    'attempt_number' => $nextNumber,
                    'replaces_attempt_id' => $lockedAttempt->id,
                    'replacement_policy' => $replacementPolicy,
                    'replacement_reason' => $reason,
                    'legacy_dispatch_job_id' => $legacyDispatchJobId,
                    'status' => DispatchAttemptStatus::Draft,
                    'compatibility_state' => 'v2_command',
                    'scheduled_start' => $lockedAttempt->scheduled_start,
                    'scheduled_end' => $lockedAttempt->scheduled_end,
                    'version' => 1,
                    'created_by' => $actor->id,
                ]);
                $replacement->v2IdempotencyKeyId = $lockedAttempt->v2IdempotencyKeyId;
                $snapshot = [
                    'reopened_from_attempt_id' => $lockedAttempt->id,
                    'scheduled_start' => $replacement->scheduled_start?->toIso8601String(),
                    'scheduled_end' => $replacement->scheduled_end?->toIso8601String(),
                ];
                $plan = $this->createPlan($replacement, $actor, $snapshot, DispatchPlanVersionStatus::Draft);
                $replacement->setRelation('handoff', $handoff);
                $this->transactions->recordMutation(
                    $actor,
                    $replacement,
                    'dispatch.v2.execution.reopened',
                    ['replaced_attempt_id' => $lockedAttempt->id, 'status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version],
                    ['attempt_id' => $replacement->id, 'status' => $replacement->status->value, 'version' => $replacement->version, 'plan_version' => $plan->version],
                    $reason,
                    $plan->id,
                );

                return $replacement->refresh()->setRelation('handoff', $handoff);
            },
            fn (array $payload): DispatchExecutionAttempt => $this->replayAttempt($payload, $mutation->workspaceKey),
        );

        return $this->asAttempt($result);
    }

    public function archive(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        DispatchV2Mutation $mutation,
    ): DispatchExecutionAttempt {
        $result = $this->transactions->runForAttempt(
            $actor,
            $attempt,
            $mutation,
            'dispatch.v2.execution.archive',
            'archive',
            function (DispatchExecutionAttempt $lockedAttempt) use ($actor, $mutation): DispatchExecutionAttempt {
                if ($lockedAttempt->archived_at !== null) {
                    throw $this->archived();
                }
                if (in_array($lockedAttempt->status, [
                    DispatchAttemptStatus::Dispatched,
                    DispatchAttemptStatus::EnRoute,
                    DispatchAttemptStatus::Arrived,
                    DispatchAttemptStatus::Working,
                ], true)) {
                    throw new DispatchV2CommandException(
                        DispatchV2CommandCode::InvalidTransition,
                        'Active field dispatch records cannot be archived. Cancel or complete the dispatch first.',
                    );
                }

                $now = now()->toImmutable();
                $reason = $mutation->reason !== null && trim($mutation->reason) !== '' ? trim($mutation->reason) : null;
                $before = ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version, 'archived' => false];

                $openOffers = $lockedAttempt->offers()
                    ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();
                foreach ($openOffers as $offer) {
                    $offer->release($actor->id, $reason ?? 'Dispatch archived.', $now);
                }

                $leadUpdates = $openOffers->contains('id', $lockedAttempt->designated_lead_offer_id)
                    ? [
                        'designated_lead_offer_id' => null,
                        'lead_designated_by' => null,
                        'lead_designated_at' => null,
                        'lead_designation_reason' => null,
                    ]
                    : [];

                $lockedAttempt->update([
                    'archived_at' => $now,
                    'archived_by' => $actor->id,
                    'archive_reason' => $reason,
                    ...$leadUpdates,
                    'version' => $lockedAttempt->version + 1,
                ]);
                $lockedAttempt->refresh();

                $this->releaseLegacyResources($lockedAttempt, UnitLinkReleaseReason::DispatchCancelled, $now);
                if ($lockedAttempt->legacy_dispatch_job_id !== null) {
                    ApprovalRequest::closePendingForDispatch((int) $lockedAttempt->legacy_dispatch_job_id, $actor, 'Dispatch job was archived.');
                }

                $this->transactions->recordMutation(
                    $actor,
                    $lockedAttempt,
                    'dispatch.v2.execution.archived',
                    $before,
                    ['status' => $lockedAttempt->status->value, 'version' => $lockedAttempt->version, 'archived' => true],
                    $reason,
                );

                return $lockedAttempt;
            },
            fn (array $payload): DispatchExecutionAttempt => $this->replayAttempt($payload, $mutation->workspaceKey),
        );

        return $this->asAttempt($result);
    }

    public function readiness(
        User $actor,
        DispatchExecutionAttempt|int $attempt,
        string $workspaceKey = 'operations',
        ?int $expectedVersion = null,
    ): DispatchReadinessProjection {
        $attemptId = $attempt instanceof DispatchExecutionAttempt ? (int) $attempt->getKey() : $attempt;
        $scopedAttempt = DispatchExecutionAttempt::query()
            ->whereKey($attemptId)
            ->where('workspace_key', $workspaceKey)
            ->first();

        if (! $scopedAttempt instanceof DispatchExecutionAttempt) {
            throw new DispatchV2CommandException(
                DispatchV2CommandCode::ObjectNotFound,
                'The requested dispatch is not available.',
                status: 404,
            );
        }

        $this->authorization->authorizeRead($actor, $scopedAttempt);

        return $this->readiness->evaluate($scopedAttempt, $expectedVersion);
    }

    /** @param array<string, mixed> $snapshot */
    private function createPlan(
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

    private function supersedePlan(DispatchPlanVersion $plan): void
    {
        $plan->approvals()
            ->whereIn('status', [DispatchPlanApprovalStatus::Pending->value, DispatchPlanApprovalStatus::Approved->value])
            ->lockForUpdate()
            ->get()
            ->each->update(['status' => DispatchPlanApprovalStatus::Superseded]);
        $plan->assignmentOffers()
            ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
            ->lockForUpdate()
            ->get()
            ->each(fn (DispatchAssignmentOffer $offer) => $offer->transitionTo(DispatchAssignmentOfferStatus::Withdrawn, [
                'withdrawn_at' => now(),
                'response_reason' => 'Plan version superseded.',
            ]));
        $plan->update(['status' => DispatchPlanVersionStatus::Superseded, 'superseded_at' => now()]);
    }

    private function syncRequirementSlots(DispatchExecutionAttempt $attempt, DispatchPlanVersion $plan, User $actor): void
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
    private function planSchedule(array $snapshot, DispatchExecutionAttempt $attempt): array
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
    private function snapshot(mixed $snapshot, array $defaults): array
    {
        $snapshot = is_array($snapshot) ? $snapshot : [];
        foreach ($defaults as $key => $value) {
            $snapshot[$key] ??= $value;
        }

        return $snapshot;
    }

    /** @param array<string, mixed> $snapshot */
    private function contentHash(array $snapshot): string
    {
        return hash('sha256', (string) json_encode($snapshot, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    private function canonicalize(mixed $value): mixed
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

    private function releaseLegacyResources(DispatchExecutionAttempt $attempt, UnitLinkReleaseReason $reason, \DateTimeInterface $now): void
    {
        if ($attempt->legacy_dispatch_job_id === null) {
            return;
        }

        $legacyJob = DispatchJob::query()->withTrashed()->whereKey($attempt->legacy_dispatch_job_id)->lockForUpdate()->first();
        if (! $legacyJob instanceof DispatchJob) {
            return;
        }

        $openPersonnel = $legacyJob->personnelAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();
        $openAssets = $legacyJob->assetAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $userIds = $openPersonnel->pluck('user_id')->map(static fn (mixed $id): int => (int) $id)->all();
        $assetIds = $openAssets->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->all();

        if ($openPersonnel->isNotEmpty()) {
            $legacyJob->personnelAssignments()
                ->whereIn('id', $openPersonnel->modelKeys())
                ->update(['active_until' => $now]);
        }

        if ($openAssets->isNotEmpty()) {
            $legacyJob->assetAssignments()
                ->whereIn('id', $openAssets->modelKeys())
                ->update(['active_until' => $now]);
        }

        ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchJob($legacyJob->id, $reason, $userIds, $assetIds);
        EquipmentHandover::cancelPendingForJob($legacyJob->id);
    }

    private function incrementAttempt(DispatchExecutionAttempt $attempt): void
    {
        $attempt->update(['version' => $attempt->version + 1]);
    }

    private function requireReason(DispatchV2Mutation $mutation): void
    {
        if ($mutation->reason === null || trim($mutation->reason) === '') {
            throw new DispatchV2CommandException(
                DispatchV2CommandCode::InvalidReason,
                'A reason is required for this operation.',
                status: 422,
            );
        }
    }

    private function invalidTransition(string $message): DispatchV2CommandException
    {
        return new DispatchV2CommandException(DispatchV2CommandCode::InvalidTransition, $message);
    }

    private function archived(): DispatchV2CommandException
    {
        return new DispatchV2CommandException(
            DispatchV2CommandCode::ArchivedRecord,
            'Archived dispatch records cannot be changed.',
        );
    }

    /** @param array<string, mixed> $payload */
    private function replayAttempt(array $payload, string $workspaceKey): DispatchExecutionAttempt
    {
        $id = $payload['resource_id'] ?? null;
        $result = is_numeric($id)
            ? DispatchExecutionAttempt::query()->whereKey((int) $id)->where('workspace_key', $workspaceKey)->first()
            : null;

        if (! $result instanceof DispatchExecutionAttempt) {
            throw new DispatchV2CommandException(DispatchV2CommandCode::ObjectNotFound, 'The requested dispatch is not available.', status: 404);
        }

        return $result;
    }

    /** @param array<string, mixed> $payload */
    private function replayPlan(array $payload, string $workspaceKey): DispatchPlanVersion
    {
        $id = $payload['resource_id'] ?? null;
        $result = is_numeric($id) ? DispatchPlanVersion::query()->whereKey((int) $id)->where('workspace_key', $workspaceKey)->first() : null;
        if (! $result instanceof DispatchPlanVersion) {
            throw new DispatchV2CommandException(DispatchV2CommandCode::ObjectNotFound, 'The requested plan is not available.', status: 404);
        }

        return $result;
    }

    private function asAttempt(Model $result): DispatchExecutionAttempt
    {
        return $result instanceof DispatchExecutionAttempt ? $result : throw new DispatchV2CommandException(DispatchV2CommandCode::InvalidCommand, 'The command returned an invalid dispatch result.');
    }

    private function asPlan(Model $result): DispatchPlanVersion
    {
        return $result instanceof DispatchPlanVersion ? $result : throw new DispatchV2CommandException(DispatchV2CommandCode::InvalidCommand, 'The command returned an invalid plan result.');
    }
}
