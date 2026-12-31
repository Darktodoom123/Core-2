<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Enums\FuelNoReceiptReason;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelAuthorizationResolver;
use App\Modules\Fuel\Services\FuelPoNumberGenerator;
use App\Platform\Attachments\Actions\UploadAttachmentAction;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class TransitionFuelRequest
{
    public function __construct(
        private RecordAuditEvent $audit,
        private UploadAttachmentAction $uploadAttachment,
        private CalculateFuelVarianceAndBurnRate $calculateVariance,
        private FuelNotifier $notifier,
        private FuelAuthorizationResolver $authResolver,
        private FuelPoNumberGenerator $poNumberGenerator,
    ) {}

    /**
     * @param  array<string, mixed>  $logDetails
     */
    public function handle(User $actor, FuelRequest $fuel, FuelRequestStatus $next, ?string $reason = null, array $logDetails = []): FuelRequest
    {
        $permission = match ($next) {
            FuelRequestStatus::Forwarded => PermissionName::FuelForward,
            FuelRequestStatus::Approved, FuelRequestStatus::Rejected => PermissionName::FuelApprove,
            FuelRequestStatus::Verified => PermissionName::FuelVerify,
            FuelRequestStatus::Logged => PermissionName::FuelRecord,
            FuelRequestStatus::Submitted, FuelRequestStatus::Withdrawn, FuelRequestStatus::Cancelled => throw ValidationException::withMessages(['status' => 'Unsupported fuel transition.']),
        };

        if (! $actor->can($permission->value)) {
            throw new AuthorizationException;
        }

        // BR-FUL-014: requesters and submitters cannot approve, reject, or verify their own fuel requests.
        if (in_array($next, [FuelRequestStatus::Approved, FuelRequestStatus::Rejected, FuelRequestStatus::Verified], true)
            && $fuel->isSelfActor($actor)) {
            throw new AuthorizationException;
        }

        // Close cross-operator logging IDOR: only the requester or a user with FuelViewAll can log.
        if ($next === FuelRequestStatus::Logged
            && (int) $fuel->requester_id !== (int) $actor->id
            && ! $actor->can(PermissionName::FuelViewAll->value)) {
            throw new AuthorizationException;
        }

        $reason = $reason !== null && trim($reason) !== '' ? trim($reason) : null;

        if ($next === FuelRequestStatus::Rejected && $reason === null) {
            throw ValidationException::withMessages(['reason' => 'Give the requester a reason for declining.']);
        }

        if ($next === FuelRequestStatus::Logged) {
            return $this->executeFuelLogging($actor, $fuel, $reason, $logDetails);
        }

        if (array_key_exists('receipt_path', $logDetails)) {
            throw ValidationException::withMessages(['receipt' => 'Receipt paths must be generated from an uploaded file.']);
        }

        return $this->authResolver->runWithExternalPoConflictGuard(fn (): FuelRequest => DB::transaction(function () use ($actor, $fuel, $next, $reason, $logDetails): FuelRequest {
            /** @var FuelRequest $fuel */
            $fuel = FuelRequest::query()->with('asset')->lockForUpdate()->findOrFail($fuel->id);

            if (! $fuel->status->canTransitionTo($next)) {
                throw ValidationException::withMessages(['status' => 'The fuel request is not at the required stage.']);
            }

            $before = ['status' => $fuel->status->value];
            $now = now();

            $updateData = ['status' => $next];
            if ($reason !== null) {
                $updateData['decision_reason'] = $reason;
            }
            if ($next === FuelRequestStatus::Forwarded) {
                $updateData['reviewed_by'] = $actor->id;
                $updateData['reviewed_at'] = $now;
            } elseif ($next === FuelRequestStatus::Approved || $next === FuelRequestStatus::Rejected) {
                $updateData['approved_by'] = $actor->id;
                $updateData['approved_at'] = $now;

                if ($next === FuelRequestStatus::Approved && ($this->hasExplicitFuelSource($logDetails) || $fuel->fuel_source === null)) {
                    $resolved = $this->authResolver->resolve(
                        payload: $logDetails,
                        asset: $fuel->asset,
                        reason: $reason ?? $fuel->decision_reason,
                        ignoreRequestId: $fuel->id,
                    );
                    $updateData['fuel_source'] = $resolved['fuel_source'];
                    $updateData['authorized_station_code'] = $resolved['authorized_station_code'];
                    $updateData['authorized_station_name'] = $resolved['authorized_station_name'];
                    $updateData['external_po_number'] = $resolved['external_po_number'];
                    $updateData['po_validity_hours'] = $resolved['fuel_source'] === FuelSource::PetronPartner
                        ? $resolved['po_validity_hours']
                        : null;
                }
            } elseif ($next === FuelRequestStatus::Verified) {
                $updateData['verified_by'] = $actor->id;
                $updateData['verified_at'] = $now;

                $validityHours = null;
                $effectiveSource = $fuel->fuel_source;

                if ($this->hasExplicitFuelSource($logDetails)) {
                    $resolved = $this->authResolver->resolve(
                        payload: $logDetails,
                        asset: $fuel->asset,
                        reason: $reason ?? $fuel->decision_reason,
                        ignoreRequestId: $fuel->id,
                    );
                    $effectiveSource = $resolved['fuel_source'];
                    $validityHours = $resolved['po_validity_hours'];
                    $updateData['fuel_source'] = $resolved['fuel_source'];
                    $updateData['authorized_station_code'] = $resolved['authorized_station_code'];
                    $updateData['authorized_station_name'] = $resolved['authorized_station_name'];
                    $updateData['external_po_number'] = $resolved['external_po_number'];
                    $updateData['po_validity_hours'] = $effectiveSource === FuelSource::PetronPartner
                        ? $validityHours
                        : null;
                } elseif (array_key_exists('external_po_number', $logDetails) && $logDetails['external_po_number'] !== null) {
                    $updateData['external_po_number'] = $this->authResolver->normalizeAndAssertExternalPo(
                        $logDetails['external_po_number'],
                        $fuel->id,
                    );
                }

                if ($effectiveSource === FuelSource::PetronPartner && $fuel->po_number === null) {
                    $validityHours ??= $this->authResolver->resolveValidityHours($logDetails['po_validity_hours'] ?? $fuel->po_validity_hours);
                    $updateData['po_number'] = $this->poNumberGenerator->generate();
                    $updateData['po_issued_at'] = $now;
                    $updateData['po_issued_by'] = $actor->id;
                    $updateData['po_expires_at'] = $now->copy()->addHours($validityHours);
                    $updateData['po_validity_hours'] = $validityHours;
                }
            }

            $fuel->update($updateData);

            $after = ['status' => $next->value];
            if ($fuel->po_number !== null) {
                $after['po_number'] = $fuel->po_number;
            }
            if ($fuel->fuel_source !== null) {
                $after['fuel_source'] = $fuel->fuel_source->value;
            }

            $this->audit->handle($actor, $fuel, 'fuel.status_updated', $before, $after, $reason);
            $this->notifier->statusChanged($fuel);

            return $fuel->refresh();
        }));
    }

    /**
     * Shared atomic fuel-logging pipeline used by both field logging
     * (`handle` -> `Logged`) and controlled office proxy logging (`RecordProxyFuelLog`).
     * Callers MUST enforce RBAC and ownership/BR-FUL-014 authorization beforehand.
     *
     * @param  array<string, mixed>  $logDetails
     */
    public function executeFuelLogging(
        User $actor,
        FuelRequest $fuel,
        ?string $reason,
        array $logDetails,
        bool $isProxyRecorded = false,
        ?string $proxyReason = null,
    ): FuelRequest {
        if (array_key_exists('receipt_path', $logDetails)) {
            throw ValidationException::withMessages(['receipt' => 'Receipt paths must be generated from an uploaded file.']);
        }

        $reason = $reason !== null && trim($reason) !== '' ? trim($reason) : null;
        $normalizedProxyReason = $isProxyRecorded && $proxyReason !== null && trim($proxyReason) !== ''
            ? trim($proxyReason)
            : null;

        if ($isProxyRecorded && $normalizedProxyReason === null) {
            throw ValidationException::withMessages([
                'proxy_reason' => 'Give a reason for recording this refuel by office proxy.',
            ]);
        }

        if (($logDetails['receipt'] ?? null) instanceof UploadedFile) {
            return $this->handleLoggedWithReceipt(
                $actor,
                $fuel,
                $reason,
                $logDetails,
                $isProxyRecorded,
                $normalizedProxyReason,
            );
        }

        return DB::transaction(function () use ($actor, $fuel, $reason, $logDetails, $isProxyRecorded, $normalizedProxyReason): FuelRequest {
            /** @var FuelRequest $lockedFuel */
            $lockedFuel = FuelRequest::query()->with('asset')->lockForUpdate()->findOrFail($fuel->id);

            if (! $lockedFuel->status->canTransitionTo(FuelRequestStatus::Logged)) {
                throw ValidationException::withMessages(['status' => 'The fuel request is not at the required stage.']);
            }

            if ($this->hasFinalizedLog($lockedFuel)) {
                throw ValidationException::withMessages(['status' => 'The fuel request has already been logged.']);
            }

            $this->purgeOrphanedLogs($lockedFuel);

            $before = ['status' => $lockedFuel->status->value];
            $updateData = ['status' => FuelRequestStatus::Logged];
            if ($reason !== null) {
                $updateData['decision_reason'] = $reason;
            }

            $lockedFuel->update($updateData);
            $this->createFuelLog($actor, $lockedFuel, $logDetails, $isProxyRecorded, $normalizedProxyReason);
            $this->updateAssetMeter($lockedFuel, $logDetails, assetAlreadyLocked: true);

            $this->recordLogAuditEvent($actor, $lockedFuel, $before, $reason, $isProxyRecorded, $normalizedProxyReason);
            $this->notifier->statusChanged($lockedFuel);

            return $lockedFuel->refresh();
        });
    }

    /** @param array<string, mixed> $payload */
    private function hasExplicitFuelSource(array $payload): bool
    {
        return array_key_exists('fuel_source', $payload)
            && $payload['fuel_source'] !== null
            && trim((string) $payload['fuel_source']) !== '';
    }

    /**
     * A log needs the receipt itself or an explicit, reviewable reason for its absence.
     *
     * @param  array<string, mixed>  $logDetails
     */
    private function assertReceiptOrException(array $logDetails): void
    {
        $reason = FuelNoReceiptReason::tryFrom(is_string($logDetails['no_receipt_reason'] ?? null) ? $logDetails['no_receipt_reason'] : '');

        if ($reason === null) {
            throw ValidationException::withMessages(['receipt' => 'Attach the fuel receipt, or choose why there is no receipt.']);
        }

        $note = is_string($logDetails['no_receipt_note'] ?? null) ? trim($logDetails['no_receipt_note']) : '';

        if ($reason === FuelNoReceiptReason::Other && $note === '') {
            throw ValidationException::withMessages(['no_receipt_note' => 'Explain why there is no receipt.']);
        }
    }

    /**
     * Pre-check eligibility and upload the receipt strictly outside any database
     * transaction, then persist the FuelLog, Attachment, FuelRequest status,
     * meter update, and audit events in a single atomic transaction. If database
     * persistence fails, delete the staged object so no orphaned log or file remains.
     *
     * @param  array<string, mixed>  $logDetails
     */
    private function handleLoggedWithReceipt(
        User $actor,
        FuelRequest $fuel,
        ?string $reason,
        array $logDetails,
        bool $isProxyRecorded = false,
        ?string $proxyReason = null,
    ): FuelRequest {
        /** @var UploadedFile $receipt */
        $receipt = $logDetails['receipt'];

        // Fast pre-checks before performing external storage I/O.
        /** @var FuelRequest $precheckFuel */
        $precheckFuel = FuelRequest::query()->findOrFail($fuel->id);

        if (! $precheckFuel->status->canTransitionTo(FuelRequestStatus::Logged)) {
            throw ValidationException::withMessages(['status' => 'The fuel request is not at the required stage.']);
        }

        if ($this->hasFinalizedLog($precheckFuel)) {
            throw ValidationException::withMessages(['status' => 'The fuel request has already been logged.']);
        }

        $quantityLitres = isset($logDetails['quantity_litres'])
            ? (float) $logDetails['quantity_litres']
            : (float) $precheckFuel->quantity_litres;
        if ($quantityLitres <= 0) {
            throw ValidationException::withMessages(['quantity_litres' => 'Fuel quantity must be greater than zero.']);
        }

        $probeLog = new FuelLog(['fuel_request_id' => $precheckFuel->id]);
        $probeLog->setRelation('request', $precheckFuel);
        Gate::forUser($actor)->authorize('uploadTo', [Attachment::class, $probeLog]);

        // Upload receipt strictly outside any database transaction.
        $staged = $this->uploadAttachment->stageFile($receipt);

        try {
            return DB::transaction(function () use ($actor, $fuel, $staged, $reason, $logDetails, $isProxyRecorded, $proxyReason): FuelRequest {
                /** @var FuelRequest $lockedFuel */
                $lockedFuel = FuelRequest::query()->with('asset')->lockForUpdate()->findOrFail($fuel->id);

                if (! $lockedFuel->status->canTransitionTo(FuelRequestStatus::Logged)) {
                    throw ValidationException::withMessages(['status' => 'The fuel request is not at the required stage.']);
                }

                if ($this->hasFinalizedLog($lockedFuel)) {
                    throw ValidationException::withMessages(['status' => 'The fuel request has already been logged.']);
                }

                $this->purgeOrphanedLogs($lockedFuel);

                $before = ['status' => $lockedFuel->status->value];

                $fuelLog = $this->createFuelLog(
                    actor: $actor,
                    fuel: $lockedFuel,
                    logDetails: $logDetails,
                    isProxyRecorded: $isProxyRecorded,
                    proxyReason: $proxyReason,
                    receiptPath: $staged->path,
                );
                $fuelLog->setRelation('request', $lockedFuel);

                $this->uploadAttachment->persistStaged($actor, $fuelLog, $staged, 'fuel_receipt');

                $fuelUpdateData = ['status' => FuelRequestStatus::Logged];
                if ($reason !== null) {
                    $fuelUpdateData['decision_reason'] = $reason;
                }
                $lockedFuel->update($fuelUpdateData);

                $this->updateAssetMeter($lockedFuel, $logDetails, assetAlreadyLocked: true);
                $this->recordLogAuditEvent($actor, $lockedFuel, $before, $reason, $isProxyRecorded, $proxyReason);
                $this->notifier->statusChanged($lockedFuel);

                return $lockedFuel->refresh();
            });
        } catch (\Throwable $exception) {
            $this->uploadAttachment->cleanupStaged($staged);

            throw $exception;
        }
    }

    private function hasFinalizedLog(FuelRequest $fuel): bool
    {
        return $fuel->logs()
            ->where(static fn ($query) => $query->whereNotNull('receipt_path')->orWhereNotNull('no_receipt_reason'))
            ->exists();
    }

    private function purgeOrphanedLogs(FuelRequest $fuel): void
    {
        $fuel->logs()
            ->whereNull('receipt_path')
            ->whereNull('no_receipt_reason')
            ->delete();
    }

    /** @param array<string, mixed> $before */
    private function recordLogAuditEvent(
        User $actor,
        FuelRequest $fuel,
        array $before,
        ?string $reason,
        bool $isProxyRecorded,
        ?string $proxyReason,
    ): void {
        if ($isProxyRecorded) {
            $this->audit->handle(
                $actor,
                $fuel,
                'fuel.proxy_logged',
                $before,
                [
                    'status' => FuelRequestStatus::Logged->value,
                    'reference' => $fuel->reference,
                    'is_proxy_recorded' => true,
                    'proxy_reason' => $proxyReason,
                    'requester_id' => $fuel->requester_id,
                    'recorded_by' => $actor->id,
                    'fuel_source' => $fuel->fuel_source?->value,
                    'po_number' => $fuel->po_number,
                ],
                $proxyReason,
            );

            return;
        }

        $after = ['status' => FuelRequestStatus::Logged->value];
        if ($fuel->po_number !== null) {
            $after['po_number'] = $fuel->po_number;
        }
        if ($fuel->fuel_source !== null) {
            $after['fuel_source'] = $fuel->fuel_source->value;
        }

        $this->audit->handle($actor, $fuel, 'fuel.status_updated', $before, $after, $reason);
    }

    /** @param array<string, mixed> $logDetails */
    private function createFuelLog(
        User $actor,
        FuelRequest $fuel,
        array $logDetails,
        bool $isProxyRecorded = false,
        ?string $proxyReason = null,
        ?string $receiptPath = null,
    ): FuelLog {
        $quantityLitres = isset($logDetails['quantity_litres']) ? (float) $logDetails['quantity_litres'] : (float) $fuel->quantity_litres;
        if ($quantityLitres <= 0) {
            throw ValidationException::withMessages(['quantity_litres' => 'Fuel quantity must be greater than zero.']);
        }

        $odometerKm = isset($logDetails['odometer_km']) && $logDetails['odometer_km'] !== '' ? (int) $logDetails['odometer_km'] : null;
        $hourMeter = isset($logDetails['hour_meter']) && $logDetails['hour_meter'] !== '' ? (float) $logDetails['hour_meter'] : null;
        $pricePerLitre = isset($logDetails['price_per_litre']) && $logDetails['price_per_litre'] !== '' ? (float) $logDetails['price_per_litre'] : null;
        $totalCost = isset($logDetails['total_cost']) && $logDetails['total_cost'] !== '' ? (float) $logDetails['total_cost'] : ($pricePerLitre !== null ? round($pricePerLitre * $quantityLitres, 2) : null);
        if ($pricePerLitre === null && $totalCost !== null && $quantityLitres > 0) {
            $pricePerLitre = round($totalCost / $quantityLitres, 2);
        }

        $hasUploadedReceipt = ($logDetails['receipt'] ?? null) instanceof UploadedFile || $receiptPath !== null;
        $rawNoReceiptReason = is_string($logDetails['no_receipt_reason'] ?? null) ? trim($logDetails['no_receipt_reason']) : '';
        if (! $hasUploadedReceipt && $rawNoReceiptReason === '' && $fuel->fuel_source === FuelSource::OnSiteBowser) {
            $logDetails['no_receipt_reason'] = FuelNoReceiptReason::OnSiteBowser->value;
            $rawNoReceiptReason = FuelNoReceiptReason::OnSiteBowser->value;
        }

        if (! $hasUploadedReceipt) {
            $this->assertReceiptOrException($logDetails);
        }

        $resolvedNoReceiptReason = $hasUploadedReceipt
            ? null
            : FuelNoReceiptReason::tryFrom($rawNoReceiptReason)?->value;
        $resolvedNoReceiptNote = $hasUploadedReceipt
            ? null
            : (isset($logDetails['no_receipt_note']) && is_string($logDetails['no_receipt_note']) && trim($logDetails['no_receipt_note']) !== ''
                ? trim($logDetails['no_receipt_note'])
                : null);

        $rawStation = isset($logDetails['fuel_station']) && is_string($logDetails['fuel_station'])
            ? trim($logDetails['fuel_station'])
            : '';
        $fuelStation = $rawStation !== ''
            ? $rawStation
            : ($fuel->authorized_station_name ?? ($fuel->fuel_source === FuelSource::OnSiteBowser ? 'On-Site Bowser' : null));

        $receiptNumber = isset($logDetails['receipt_number']) && is_string($logDetails['receipt_number']) && trim($logDetails['receipt_number']) !== ''
            ? trim($logDetails['receipt_number'])
            : null;

        // Lock the asset row before variance and meter-rollback checks so concurrent logs never evaluate stale meter values.
        $lockedAsset = $fuel->operational_asset_id !== null
            ? OperationalAsset::query()->lockForUpdate()->find($fuel->operational_asset_id)
            : null;
        $fuel->setRelation('asset', $lockedAsset);

        $varianceResult = $this->calculateVariance->execute($fuel, $quantityLitres, $odometerKm, $hourMeter);
        $anomalyReasons = $varianceResult->anomalyReason !== null
            ? explode(' | ', $varianceResult->anomalyReason)
            : [];

        $asset = $lockedAsset;
        if ($asset !== null) {
            $isOdometer = in_array($asset->meter_type, ['odometer', 'odometer_km'], true);
            $isHourMeter = in_array($asset->meter_type, ['hour_meter', 'engine_hours'], true);

            if ($isOdometer && $odometerKm !== null && $asset->meter_value !== null && $odometerKm < (float) $asset->meter_value) {
                $anomalyReasons[] = sprintf(
                    'Meter reading (%d km) is below current asset meter (%s km)',
                    $odometerKm,
                    number_format((float) $asset->meter_value, 2, '.', ''),
                );
            }

            if ($isHourMeter && $hourMeter !== null && $asset->meter_value !== null && $hourMeter < (float) $asset->meter_value) {
                $anomalyReasons[] = sprintf(
                    'Meter reading (%s hrs) is below current asset meter (%s hrs)',
                    number_format($hourMeter, 2, '.', ''),
                    number_format((float) $asset->meter_value, 2, '.', ''),
                );
            }
        }

        // Soft Anomaly 1: PO expired at logging (with clock-skew & >24h backdate guard on offline dispensed_at).
        $serverNow = now();
        $dispensedAt = $this->parseDispensedAt($logDetails['dispensed_at'] ?? null);
        $effectiveLogTime = $this->resolveEffectiveLogTimestamp($fuel, $dispensedAt, $serverNow);
        if ($fuel->fuel_source === FuelSource::PetronPartner && $fuel->po_expires_at !== null) {
            if ($effectiveLogTime->gt($fuel->po_expires_at)) {
                $anomalyReasons[] = sprintf(
                    'PO expired at logging (%s expired %s)',
                    $fuel->po_number ?? $fuel->reference,
                    $fuel->po_expires_at->copy()->setTimezone('Asia/Manila')->format('M j, Y g:i A'),
                );
            }

            if (
                $dispensedAt !== null
                && $serverNow->gt($fuel->po_expires_at->copy()->addHours(24))
                && $dispensedAt->lte($fuel->po_expires_at)
            ) {
                $anomalyReasons[] = 'Backdated offline timestamp: synced more than 24 hours after PO expiry';
            }
        }

        // Soft Anomaly 2: Station mismatch on Petron partner PO.
        if ($fuel->fuel_source === FuelSource::PetronPartner && $fuelStation !== null && trim($fuelStation) !== '') {
            $normalizedLogged = FuelLog::normalizeStation($fuelStation);
            $normalizedAuthorized = $fuel->authorized_station_name !== null
                ? FuelLog::normalizeStation($fuel->authorized_station_name)
                : '';
            $matchesAuthorized = $normalizedAuthorized !== '' && $normalizedLogged === $normalizedAuthorized;
            $mentionsPetron = str_contains($normalizedLogged, 'petron');

            if (! $mentionsPetron || ($normalizedAuthorized !== '' && ! $matchesAuthorized)) {
                $anomalyReasons[] = sprintf(
                    'Station mismatch: logged "%s" instead of authorized "%s"',
                    $fuelStation,
                    $fuel->authorized_station_name ?? 'Petron partner station',
                );
            }
        }

        // Soft Anomaly 3: Source mismatch (non-bowser request claiming on-site bowser with no receipt).
        if (
            in_array($fuel->fuel_source, [FuelSource::PetronPartner, FuelSource::OtherRetail], true)
            && $resolvedNoReceiptReason === FuelNoReceiptReason::OnSiteBowser->value
        ) {
            $anomalyReasons[] = sprintf(
                'Source mismatch: request was authorized for %s, but log claimed on-site bowser without a receipt',
                $fuel->fuel_source->label(),
            );
        }

        // Soft Anomaly 4: Missing retail cost on Other retail fills.
        if ($fuel->fuel_source === FuelSource::OtherRetail && $totalCost === null) {
            $anomalyReasons[] = 'Missing retail cost: total cost was not recorded for an other-retail fill';
        }

        // Soft Anomaly 5: Duplicate receipt number at the same station.
        if ($receiptNumber !== null && $this->hasDuplicateReceipt($fuel->id, $fuelStation, $receiptNumber)) {
            $anomalyReasons[] = sprintf(
                'Duplicate receipt: receipt %s was already logged at %s',
                $receiptNumber,
                $fuelStation ?? 'this station',
            );
        }

        $isAnomaly = count($anomalyReasons) > 0;
        $anomalyReason = $isAnomaly ? implode(' | ', $anomalyReasons) : null;

        return FuelLog::query()->create([
            'fuel_request_id' => $fuel->id,
            'recorded_by' => $actor->id,
            'is_proxy_recorded' => $isProxyRecorded,
            'proxy_reason' => $isProxyRecorded ? $proxyReason : null,
            'quantity_litres' => $quantityLitres,
            'odometer_km' => $odometerKm,
            'hour_meter' => $hourMeter,
            'price_per_litre' => $pricePerLitre,
            'total_cost' => $totalCost,
            'fuel_station' => $fuelStation,
            'remarks' => isset($logDetails['remarks']) && is_string($logDetails['remarks']) ? $logDetails['remarks'] : null,
            'variance_litres' => $varianceResult->varianceLitres,
            'variance_percentage' => $varianceResult->variancePercentage,
            'effective_burn_rate' => $varianceResult->effectiveBurnRate,
            'burn_rate_unit' => $varianceResult->burnRateUnit,
            'is_anomaly' => $isAnomaly,
            'anomaly_reason' => $anomalyReason,
            'receipt_path' => $receiptPath,
            'receipt_number' => $receiptNumber,
            'no_receipt_reason' => $resolvedNoReceiptReason,
            'no_receipt_note' => $resolvedNoReceiptNote,
            'recorded_at' => $serverNow,
            'dispensed_at' => $dispensedAt,
        ]);
    }

    private function parseDispensedAt(mixed $dispensedAtInput): ?Carbon
    {
        if (! is_string($dispensedAtInput) || trim($dispensedAtInput) === '') {
            return null;
        }

        try {
            // The column holds UTC wall time, so an offset must be applied before saving.
            return Carbon::parse($dispensedAtInput)->utc();
        } catch (\Throwable) {
            return null;
        }
    }

    private function resolveEffectiveLogTimestamp(FuelRequest $fuel, ?Carbon $dispensedAt, CarbonInterface $serverNow): CarbonInterface
    {
        if ($dispensedAt === null || $fuel->po_issued_at === null) {
            return $serverNow;
        }

        if (
            $dispensedAt->gte($fuel->po_issued_at->copy()->subMinutes(5))
            && $dispensedAt->lte($serverNow->copy()->addMinutes(5))
        ) {
            return $dispensedAt;
        }

        return $serverNow;
    }

    private function hasDuplicateReceipt(int $currentFuelRequestId, ?string $fuelStation, string $receiptNumber): bool
    {
        $normalizedReceipt = FuelLog::normalizeReceiptNumber($receiptNumber);
        if ($normalizedReceipt === null) {
            return false;
        }

        $normalizedStation = FuelLog::normalizeStation($fuelStation);

        return FuelLog::query()
            ->where('fuel_request_id', '!=', $currentFuelRequestId)
            ->where('normalized_fuel_station', $normalizedStation)
            ->where('normalized_receipt_number', $normalizedReceipt)
            ->exists();
    }

    /** @param array<string, mixed> $logDetails */
    private function updateAssetMeter(FuelRequest $fuel, array $logDetails, bool $assetAlreadyLocked = false): void
    {
        if ($fuel->operational_asset_id === null) {
            return;
        }

        /** @var OperationalAsset|null $asset */
        $asset = $assetAlreadyLocked && $fuel->relationLoaded('asset')
            ? $fuel->asset
            : OperationalAsset::query()->lockForUpdate()->find($fuel->operational_asset_id);
        if ($asset === null) {
            return;
        }

        $odometerKm = isset($logDetails['odometer_km']) && $logDetails['odometer_km'] !== '' ? (int) $logDetails['odometer_km'] : null;
        $hourMeter = isset($logDetails['hour_meter']) && $logDetails['hour_meter'] !== '' ? (float) $logDetails['hour_meter'] : null;
        $isOdometer = in_array($asset->meter_type, ['odometer', 'odometer_km'], true);
        $isHourMeter = in_array($asset->meter_type, ['hour_meter', 'engine_hours'], true);

        if ($isOdometer && $odometerKm !== null && ($asset->meter_value === null || $odometerKm > (float) $asset->meter_value)) {
            $asset->update(['meter_value' => $odometerKm]);
        } elseif ($isHourMeter && $hourMeter !== null && ($asset->meter_value === null || $hourMeter > (float) $asset->meter_value)) {
            $asset->update(['meter_value' => $hourMeter]);
        }
    }
}
