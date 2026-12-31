<?php

namespace App\Modules\Assignment\Actions;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Services\DispatchAggregateLock;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Transfers a unit from the outgoing operator to a relief operator once the
 * handover PIN (or token) checks out. Custody state is persisted durably in
 * `equipment_handovers` so cache evictions cannot drop active handovers or
 * reset wrong-PIN attempt counters. A handover is cancelled after
 * MAX_WRONG_PINS wrong PINs so a four-digit PIN cannot be guessed.
 */
final class ClaimEquipmentHandover
{
    public const MAX_WRONG_PINS = 5;

    private const JOB_NOT_FOUND_MESSAGE = 'Handover session expired or invalid for this equipment.';

    private const UNIT_NOT_FOUND_MESSAGE = 'No handover is waiting for this unit. Ask the outgoing operator to start one.';

    public function __construct(
        private readonly RecordAuditEvent $audit,
        private readonly UnitLinkReleaser $unitLinks,
        private readonly CraneTypeConfirmations $craneTypes,
        private readonly ?DispatchResourceEligibility $eligibility = null,
    ) {}

    /** @param array<string, mixed> $handover */
    public static function remember(array $handover, \DateTimeInterface $expiresAt): void
    {
        $jobId = (int) $handover['dispatch_job_id'];
        $outgoingUserId = (int) $handover['outgoing_user_id'];
        $reliefOperator = is_array($handover['relief_operator'] ?? null) ? $handover['relief_operator'] : null;
        $rawReliefUserId = $handover['relief_user_id'] ?? ($reliefOperator['id'] ?? null);
        $reliefUserId = $rawReliefUserId !== null ? (int) $rawReliefUserId : null;

        $rawAssetCode = trim((string) ($handover['asset_code'] ?? 'UNSPECIFIED'));
        $displayAssetCode = $rawAssetCode !== '' ? $rawAssetCode : 'UNSPECIFIED';
        $normalizedAssetCode = self::normalizeAssetCode($displayAssetCode);

        $handoverToken = (string) $handover['handover_token'];
        $pin = (string) $handover['pin'];
        $tokenHash = self::hashToken($handoverToken);
        $pinHash = self::hashPin($pin, $jobId, $tokenHash);

        /** @var array<string, mixed> $storedPayload */
        $storedPayload = Arr::except($handover, ['pin', 'handover_token']);
        $storedPayload['asset_code'] = $displayAssetCode;

        DB::transaction(static function () use (
            $jobId,
            $outgoingUserId,
            $reliefUserId,
            $normalizedAssetCode,
            $tokenHash,
            $pinHash,
            $storedPayload,
            $expiresAt,
        ): void {
            DispatchJob::query()->whereKey($jobId)->lockForUpdate()->first();

            $pendingIds = EquipmentHandover::query()
                ->where('dispatch_job_id', $jobId)
                ->pending()
                ->orderBy('id')
                ->lockForUpdate()
                ->pluck('id');

            if ($pendingIds->isNotEmpty()) {
                EquipmentHandover::query()
                    ->whereIn('id', $pendingIds)
                    ->update(['cancelled_at' => now()]);
            }

            EquipmentHandover::query()->create([
                'dispatch_job_id' => $jobId,
                'outgoing_user_id' => $outgoingUserId,
                'relief_user_id' => $reliefUserId,
                'asset_code' => $normalizedAssetCode,
                'handover_token_hash' => $tokenHash,
                'pin_hash' => $pinHash,
                'wrong_pin_attempts' => 0,
                'payload' => $storedPayload,
                'expires_at' => Carbon::instance($expiresAt),
            ]);
        });
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    public static function hashPin(string $pin, int $dispatchJobId, string $tokenHash): string
    {
        return hash_hmac('sha256', "{$dispatchJobId}:{$tokenHash}:{$pin}", (string) config('app.key'));
    }

    /** @return array<string, mixed> */
    public function byJob(User $actor, DispatchJob $job, ?string $token, ?string $pin): array
    {
        if ($token !== null) {
            return $this->claimByToken($actor, $job, $token);
        }

        return $this->claimByPinForJob($actor, $job->id, (string) $pin);
    }

    /** @return array<string, mixed> */
    public function byUnit(User $actor, string $assetCode, string $pin): array
    {
        $normalizedCode = self::normalizeAssetCode($assetCode);

        if ($normalizedCode === '' || $normalizedCode === 'UNSPECIFIED') {
            abort(422, self::UNIT_NOT_FOUND_MESSAGE);
        }

        /** @var EquipmentHandover|null $candidate */
        $candidate = EquipmentHandover::query()
            ->where('asset_code', $normalizedCode)
            ->active()
            ->latest('id')
            ->first(['id', 'dispatch_job_id']);

        if ($candidate === null) {
            abort(422, self::UNIT_NOT_FOUND_MESSAGE);
        }

        $targetJobId = $candidate->dispatch_job_id;
        $outcome = ['status' => 'abort', 'code' => 422, 'message' => self::UNIT_NOT_FOUND_MESSAGE];

        for ($attempt = 0; $attempt < 3; $attempt++) {
            /** @var array{status: 'transferred', data: array<string, mixed>}|array{status: 'abort', code: int, message: string}|array{status: 'relock', dispatch_job_id: int} $attemptOutcome */
            $attemptOutcome = DB::transaction(function () use ($actor, $normalizedCode, $targetJobId, $pin): array {
                DispatchAggregateLock::beforeJob($targetJobId);
                DispatchJob::query()->whereKey($targetJobId)->lockForUpdate()->first();

                /** @var EquipmentHandover|null $handover */
                $handover = EquipmentHandover::query()
                    ->where('asset_code', $normalizedCode)
                    ->pending()
                    ->latest('id')
                    ->lockForUpdate()
                    ->first();

                if ($handover === null || $handover->isExpired()) {
                    return ['status' => 'abort', 'code' => 422, 'message' => self::UNIT_NOT_FOUND_MESSAGE];
                }

                // Never acquire a second DispatchJob lock while holding an EquipmentHandover lock;
                // exit the transaction to release locks and relock in canonical DispatchJob -> Handover order.
                if ($handover->dispatch_job_id !== $targetJobId) {
                    return ['status' => 'relock', 'dispatch_job_id' => $handover->dispatch_job_id];
                }

                return $this->verifyPinAndTransferLocked($actor, $handover, $pin);
            });

            if ($attemptOutcome['status'] === 'relock') {
                $targetJobId = $attemptOutcome['dispatch_job_id'];

                continue;
            }

            $outcome = $attemptOutcome;
            break;
        }

        if ($outcome['status'] === 'abort') {
            abort($outcome['code'], $outcome['message']);
        }

        return $outcome['data'];
    }

    /** @return array<string, mixed> */
    private function claimByToken(User $actor, DispatchJob $job, string $token): array
    {
        $tokenHash = self::hashToken($token);

        /** @var array{status: 'transferred', data: array<string, mixed>}|array{status: 'abort', code: int, message: string} $outcome */
        $outcome = DB::transaction(function () use ($actor, $job, $tokenHash): array {
            DispatchAggregateLock::beforeJob($job->id);
            DispatchJob::query()->whereKey($job->id)->lockForUpdate()->firstOrFail();

            /** @var EquipmentHandover|null $handover */
            $handover = EquipmentHandover::query()
                ->where('handover_token_hash', $tokenHash)
                ->lockForUpdate()
                ->first();

            if (
                $handover === null
                || $handover->dispatch_job_id !== $job->id
                || $handover->claimed_at !== null
                || $handover->cancelled_at !== null
                || $handover->isExpired()
                || ! hash_equals($handover->handover_token_hash, $tokenHash)
            ) {
                return ['status' => 'abort', 'code' => 422, 'message' => self::JOB_NOT_FOUND_MESSAGE];
            }

            $eligibilityError = $this->checkEligibility($actor, $handover);
            if ($eligibilityError !== null) {
                return $eligibilityError;
            }

            return $this->transferLocked($actor, $handover);
        });

        if ($outcome['status'] === 'abort') {
            abort($outcome['code'], $outcome['message']);
        }

        return $outcome['data'];
    }

    /** @return array<string, mixed> */
    private function claimByPinForJob(User $actor, int $jobId, string $pin): array
    {
        /** @var array{status: 'transferred', data: array<string, mixed>}|array{status: 'abort', code: int, message: string} $outcome */
        $outcome = DB::transaction(function () use ($actor, $jobId, $pin): array {
            DispatchAggregateLock::beforeJob($jobId);
            DispatchJob::query()->whereKey($jobId)->lockForUpdate()->first();

            /** @var EquipmentHandover|null $handover */
            $handover = EquipmentHandover::query()
                ->where('dispatch_job_id', $jobId)
                ->pending()
                ->latest('id')
                ->lockForUpdate()
                ->first();

            if ($handover === null || $handover->isExpired()) {
                return ['status' => 'abort', 'code' => 422, 'message' => self::JOB_NOT_FOUND_MESSAGE];
            }

            return $this->verifyPinAndTransferLocked($actor, $handover, $pin);
        });

        if ($outcome['status'] === 'abort') {
            abort($outcome['code'], $outcome['message']);
        }

        return $outcome['data'];
    }

    /**
     * Verifies the PIN inside the active row-locked transaction. Returning an
     * abort outcome instead of throwing lets the caller commit durable
     * `wrong_pin_attempts` / `cancelled_at` state before emitting HTTP 422.
     *
     * @return array{status: 'transferred', data: array<string, mixed>}|array{status: 'abort', code: int, message: string}
     */
    private function verifyPinAndTransferLocked(User $actor, EquipmentHandover $handover, string $pin): array
    {
        if ($handover->wrong_pin_attempts >= self::MAX_WRONG_PINS) {
            $handover->update(['cancelled_at' => now()]);

            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'Too many wrong PINs. The handover was cancelled; ask the outgoing operator to start a new one.',
            ];
        }

        $expectedPinHash = self::hashPin($pin, $handover->dispatch_job_id, $handover->handover_token_hash);
        if (! hash_equals($handover->pin_hash, $expectedPinHash)) {
            $attempts = $handover->wrong_pin_attempts + 1;

            if ($attempts >= self::MAX_WRONG_PINS) {
                $handover->update([
                    'wrong_pin_attempts' => $attempts,
                    'cancelled_at' => now(),
                ]);

                return [
                    'status' => 'abort',
                    'code' => 422,
                    'message' => 'Too many wrong PINs. The handover was cancelled; ask the outgoing operator to start a new one.',
                ];
            }

            $handover->update(['wrong_pin_attempts' => $attempts]);

            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'That PIN is not right for this unit.',
            ];
        }

        $eligibilityError = $this->checkEligibility($actor, $handover);
        if ($eligibilityError !== null) {
            return $eligibilityError;
        }

        return $this->transferLocked($actor, $handover);
    }

    /** @return array{status: 'abort', code: int, message: string}|null */
    private function checkEligibility(User $actor, EquipmentHandover $handover): ?array
    {
        if ($handover->outgoing_user_id === $actor->id) {
            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'Cannot claim handover from yourself. Another relief operator must claim the unit.',
            ];
        }

        $designatedReliefUserId = $handover->relief_user_id;
        if ($designatedReliefUserId !== null && $designatedReliefUserId !== $actor->id) {
            return [
                'status' => 'abort',
                'code' => 403,
                'message' => 'This equipment handover is designated for another relief operator.',
            ];
        }

        return null;
    }

    /**
     * Executes custody transfer inside the caller's open transaction with
     * DispatchJob and EquipmentHandover rows already locked.
     *
     * @return array{status: 'transferred', data: array<string, mixed>}|array{status: 'abort', code: int, message: string}
     */
    private function transferLocked(User $actor, EquipmentHandover $handover): array
    {
        /** @var DispatchJob $job */
        $job = DispatchJob::query()->lockForUpdate()->findOrFail($handover->dispatch_job_id);

        if (! in_array($job->status, [
            DispatchStatus::Dispatched,
            DispatchStatus::Accepted,
            DispatchStatus::EnRoute,
            DispatchStatus::Arrived,
            DispatchStatus::Working,
        ], true)) {
            $handover->update(['cancelled_at' => now()]);

            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'This dispatch is no longer active; the pending handover was cancelled.',
            ];
        }

        /** @var DispatchPersonnelAssignment|null $outgoingAssignment */
        $outgoingAssignment = $job->personnelAssignments()
            ->open()
            ->where('user_id', $handover->outgoing_user_id)
            ->where(function ($query): void {
                $query->whereNull('response_status')
                    ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
            })
            ->orderBy('id')
            ->lockForUpdate()
            ->first();

        if (! $outgoingAssignment instanceof DispatchPersonnelAssignment) {
            $handover->update(['cancelled_at' => now()]);

            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'The outgoing operator is no longer actively assigned to this dispatch; the handover was cancelled.',
            ];
        }

        $payloadAssetCode = $handover->payload['asset_code'] ?? null;
        $assetCode = is_string($payloadAssetCode) && $payloadAssetCode !== ''
            ? $payloadAssetCode
            : $handover->asset_code;
        $normalizedAssetCode = self::normalizeAssetCode($assetCode);

        /** @var User $lockedActor */
        $lockedActor = User::query()
            ->whereKey($actor->id)
            ->with([
                'roles:id,name',
                'personnelProfile',
                'personnelCredentials',
                'dispatchAssignments' => fn ($query) => $query->whereNull('active_until')->with('job'),
                'rentalOperatorAssignments' => fn ($query) => $query
                    ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', $job->scheduled_start ?? now()))
                    ->with('reservation:id,reference,status,dispatch_job_id'),
            ])
            ->lockForUpdate()
            ->firstOrFail();

        $assetAssignment = $job->assetAssignments()
            ->open()
            ->whereHas('asset', fn ($query) => $query->whereRaw('UPPER(code) = ?', [$normalizedAssetCode]))
            ->orderBy('id')
            ->lockForUpdate()
            ->first();

        /** @var OperationalAsset|null $asset */
        $asset = $assetAssignment !== null
            ? OperationalAsset::query()->whereKey($assetAssignment->operational_asset_id)->lockForUpdate()->first()
            : null;

        if (! $asset instanceof OperationalAsset
            || $asset->trashed()
            || in_array($asset->status, [AssetStatus::UnderMaintenance, AssetStatus::Unavailable], true)
            || $asset->maintenanceWorkOrders()->where('dispatch_blocking', true)->whereNull('released_at')->exists()) {
            $handover->update(['cancelled_at' => now()]);

            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'This unit is locked out or no longer assigned to the dispatch; the handover was cancelled.',
            ];
        }

        $assignmentType = $outgoingAssignment->assignment_type;
        $assessment = ($this->eligibility ?? app(DispatchResourceEligibility::class))->personnel(
            $lockedActor,
            $assignmentType,
            $job,
            ignoreCurrentJobAssignment: true,
            withExpiryDate: false, // the phone reads this sentence
        );
        if (! $assessment['eligible']) {
            return [
                'status' => 'abort',
                'code' => 422,
                'message' => "{$lockedActor->name} is not eligible to take over this unit: ".implode(' ', $assessment['reasons']),
            ];
        }

        $activeShift = OperatorShift::query()
            ->forUser($lockedActor->id)
            ->active()
            ->with('activeDutyLog')
            ->orderBy('id')
            ->lockForUpdate()
            ->first();
        if ($activeShift instanceof OperatorShift
            && ($activeShift->status === ShiftStatus::LOCKED_OUT || DoleOperatingLimit::isReached($activeShift, $activeShift->activeDutyLog, now()))) {
            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'DOLE-OSHC 10-hour operating limit reached; you cannot take over this unit.',
            ];
        }

        $now = now();
        $handover->update([
            'claimed_at' => $now,
            'claimed_by' => $lockedActor->id,
        ]);

        $outgoingAssignment->update([
            'active_until' => $now,
            'notes' => 'Transferred equipment to relief operator ID '.$lockedActor->id,
        ]);

        $reliefAssignment = DispatchPersonnelAssignment::query()->create([
            'dispatch_job_id' => $job->id,
            'user_id' => $lockedActor->id,
            'assignment_type' => $assignmentType,
            'assigned_by' => $lockedActor->id,
            'response_status' => AssignmentResponse::Accepted,
            'responded_at' => $now,
            'created_at' => $now,
        ]);

        $this->syncV2Offer($lockedActor, $job, $handover->outgoing_user_id, $assignmentType, $reliefAssignment->id);

        $job->increment('version');

        $this->transferUnitLink($lockedActor, $job, $asset);

        $this->audit->handle(
            $lockedActor,
            $job,
            'dispatch.equipment_handover',
            ['previous_operator_id' => $handover->outgoing_user_id],
            ['active_operator_id' => $lockedActor->id],
            'Equipment hot-seat handover completed with zero telemetry drop.'
        );
        // The phone cannot ask, so the managers see it on the dispatch page.
        if (CraneTypeCheck::operatesCrane($assignmentType)) {
            $this->craneTypes->recordUnconfirmedUnit($lockedActor, $job, $asset, 'handover');
        }

        return [
            'status' => 'transferred',
            'data' => [
                'dispatch_job_id' => $job->id,
                'asset_code' => $assetCode,
                'status' => 'transferred',
                'previous_operator_id' => $handover->outgoing_user_id,
                'active_operator_id' => $lockedActor->id,
                'active_operator_name' => $lockedActor->name,
            ],
        ];
    }

    /** The relief operator takes over the unit's binding with no gap. */
    private function transferUnitLink(User $actor, DispatchJob $job, OperationalAsset $asset): void
    {
        $this->unitLinks->forAssetOrUser($asset->id, $actor->id, UnitLinkReleaseReason::Handover);

        UnitLink::query()->create([
            'operational_asset_id' => $asset->id,
            'user_id' => $actor->id,
            'dispatch_job_id' => $job->id,
            'linked_at' => now(),
        ]);
    }

    private function syncV2Offer(User $actor, DispatchJob $job, int $outgoingUserId, string $assignmentType, int $legacyAssignmentId): void
    {
        /** @var DispatchExecutionAttempt|null $attempt */
        $attempt = $job->attempts()->latest('attempt_number')->latest('id')->lockForUpdate()->first();
        if (! $attempt instanceof DispatchExecutionAttempt) {
            return;
        }

        /** @var DispatchPlanVersion|null $plan */
        $plan = $attempt->planVersions()->latest('version')->latest('id')->lockForUpdate()->first();
        if (! $plan instanceof DispatchPlanVersion) {
            return;
        }

        $now = now();
        $outgoingOffers = $attempt->offers()
            ->where('plan_version_id', $plan->id)
            ->where('user_id', $outgoingUserId)
            ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
            ->lockForUpdate()
            ->get();
        foreach ($outgoingOffers as $outgoing) {
            $outgoing->release($actor->id, 'Transferred equipment to relief operator.', $now);
        }

        $relief = DispatchAssignmentOffer::query()->create([
            'attempt_id' => $attempt->id,
            'plan_version_id' => $plan->id,
            'workspace_key' => $attempt->workspace_key,
            'user_id' => $actor->id,
            'legacy_assignment_id' => $legacyAssignmentId,
            'assignment_type' => $assignmentType,
            'is_mandatory' => true,
            'status' => DispatchAssignmentOfferStatus::Accepted,
            'offered_at' => $now,
            'responded_at' => $now,
            'accepted_at' => $now,
            'created_by' => $actor->id,
        ]);

        // The relief operator takes over as lead when the outgoing operator held it.
        if ($outgoingOffers->contains('id', $attempt->designated_lead_offer_id)) {
            $attempt->update([
                'designated_lead_offer_id' => $relief->id,
                'lead_designated_by' => $actor->id,
                'lead_designated_at' => $now,
                'lead_designation_reason' => 'Equipment handover to relief operator.',
            ]);
        }
    }

    private static function normalizeAssetCode(string $assetCode): string
    {
        return Str::upper(trim($assetCode));
    }
}
