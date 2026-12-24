<?php

namespace App\Modules\Dvir\Actions;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Enums\DvirCheckStatus;
use App\Modules\Dvir\Enums\DvirInspectionType;
use App\Modules\Dvir\Http\Requests\Api\V1\CreateDvirInspectionRequest;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Models\DvirInspectionCheck;
use App\Modules\Dvir\Models\DvirInspectionPhoto;
use App\Modules\Dvir\Policies\DvirInspectionPolicy;
use App\Modules\Dvir\Support\DvirPhotoValidator;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Actions\NotifyOffice;
use App\Platform\Notifications\OfficeAlertNotification;
use App\Platform\Storage\Contracts\StorageFallbackServiceInterface;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use App\Shared\Assets\Services\OperationalAssetStatusGuard;
use App\Shared\Assets\Services\UnitLinkReleaser;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class CreateDvirInspectionAction
{
    public function __construct(
        private readonly ?StorageFallbackServiceInterface $storageFallback = null,
        private readonly ?OperationalAssetStatusGuard $statusGuard = null,
        private readonly ?RecordAuditEvent $audit = null,
        private readonly ?UnitLinkReleaser $unitLinks = null,
    ) {}

    /**
     * Persist a completed DVIR with its checks and photos in a single transaction.
     *
     * @return array{inspection: DvirInspection, checks: list<DvirInspectionCheck>, photos: list<DvirInspectionPhoto>}
     *
     * @throws Throwable
     */
    public function execute(
        CreateDvirInspectionRequest $request,
        User $user,
    ): array {
        $validated = $request->validated();
        $asset = $this->resolveTargetAsset($validated);

        $this->authorizeInspectionTarget($validated, $asset, $user);

        if ($asset === null) {
            throw ValidationException::withMessages([
                'asset_code' => 'The specified asset code does not match an active operational asset.',
            ]);
        }

        $checksPayload = $request->checksPayload();
        $photosPayload = $request->photosPayload();

        $this->validateDispatchPreTrip($validated, $asset, $user, $checksPayload);

        $decodedPhotos = [];
        foreach ($photosPayload as $index => $photoItem) {
            $decodedPhotos[] = [
                'angle' => (string) $photoItem['angle'],
                'decoded' => DvirPhotoValidator::decodeAndValidate($photoItem, $index),
            ];
        }

        $inspectionData = $this->buildInspectionAttributes($validated, $asset, $user, $checksPayload);

        $batchFolder = (string) Str::uuid();
        $uploadedPhotos = [];
        $preparedPhotos = [];

        try {
            foreach ($decodedPhotos as $photoEntry) {
                $angle = $photoEntry['angle'];
                $decoded = $photoEntry['decoded'];
                $stored = $this->storePhotoFile($batchFolder, $angle, $decoded);

                if ($stored['uploaded_to_disk']) {
                    $uploadedPhotos[] = [
                        'storage_disk' => $stored['storage_disk'],
                        'file_path' => $stored['file_path'],
                    ];
                }

                $preparedPhotos[] = [
                    'angle' => $angle,
                    'storage_disk' => $stored['storage_disk'],
                    'file_path' => $stored['file_path'],
                    'file_name' => $decoded['file_name'],
                    'file_size_bytes' => $stored['file_size_bytes'],
                    'mime_type' => $stored['mime_type'],
                    'sha256_checksum' => $stored['sha256_checksum'],
                ];
            }

            [$inspection, $checks, $photos] = DB::transaction(function () use ($inspectionData, $checksPayload, $preparedPhotos, $user): array {
                $inspection = DvirInspection::query()->create($inspectionData);

                $checks = [];
                foreach ($checksPayload as $index => $check) {
                    $checks[] = $inspection->checks()->create([
                        'external_id' => $check['id'] ?? null,
                        'category' => $check['category'],
                        'label' => $check['label'],
                        'status' => DvirCheckStatus::from($check['status']),
                        'status_label' => $check['status_label'] ?? null,
                        'notes' => $check['notes'] ?? null,
                        'sort_order' => $check['sort_order'] ?? $index,
                    ]);
                }

                $photos = [];
                foreach ($preparedPhotos as $photoData) {
                    $photos[] = $inspection->photos()->create($photoData);
                }

                $defectChecks = array_values(array_filter(
                    $checksPayload,
                    fn (array $c): bool => in_array($c['status'] ?? '', [DvirCheckStatus::CRITICAL->value, DvirCheckStatus::ATTENTION->value, 'critical', 'attention'], true),
                ));
                // Any reported defect, or the operator declaring the unit unsafe, takes it out of service.
                $isLockoutRequired = $inspection->has_defects
                    || ($inspection->critical_defects_count > 0)
                    || ! empty($defectChecks);

                if ($isLockoutRequired && $inspection->operational_asset_id !== null) {
                    $this->applySafetyLockout((int) $inspection->operational_asset_id, $inspection, $defectChecks, $user);
                }

                return [$inspection, $checks, $photos];
            });
        } catch (Throwable $e) {
            foreach ($uploadedPhotos as $uploaded) {
                try {
                    Storage::disk($uploaded['storage_disk'])->delete($uploaded['file_path']);
                } catch (Throwable) {
                    // Suppress compensation deletion errors to preserve original exception
                }
            }

            throw $e;
        }

        return [
            'inspection' => $inspection->load(['checks', 'photos']),
            'checks' => $checks,
            'photos' => $photos,
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  list<array<string, mixed>>  $checksPayload
     * @return array<string, mixed>
     */
    private function buildInspectionAttributes(array $validated, ?OperationalAsset $asset, User $user, array $checksPayload): array
    {
        $statuses = collect($checksPayload)->pluck('status');
        $criticalDefectsCount = $statuses->filter(
            fn (string $status): bool => $status === DvirCheckStatus::CRITICAL->value,
        )->count();
        // The defect flag is derived server-side so it can never contradict the submitted checks.
        $hasDefects = (bool) $validated['has_defects']
            || $statuses->contains(fn (string $status): bool => DvirCheckStatus::from($status)->isDefect());

        $operationalAssetId = $asset !== null ? $asset->getKey() : null;
        // Snapshot asset identifiers so historical records survive asset renames or deletions.
        $assetCode = $asset !== null ? $asset->code : ($validated['asset_code'] ?? null);
        $assetName = $asset !== null ? $asset->name : ($validated['asset_name'] ?? null);

        return [
            'user_id' => $user->id,
            'operational_asset_id' => $operationalAssetId,
            'dispatch_job_id' => $validated['dispatch_job_id'] ?? null,
            'inspection_type' => $validated['inspection_type'],
            'asset_code' => $assetCode,
            'asset_name' => $assetName,
            'inspector_name' => $validated['inspector_name'] ?? $user->name,
            'starting_odometer_km' => $validated['starting_odometer_km'] ?? null,
            'ending_odometer_km' => $validated['ending_odometer_km'] ?? null,
            'engine_hours' => $validated['engine_hours'] ?? null,
            'has_defects' => $hasDefects,
            'critical_defects_count' => $criticalDefectsCount,
            'signature_captured' => (bool) $validated['signature_captured'],
            'remarks' => $validated['remarks'] ?? null,
            'completed_at' => $validated['completed_at'] ?? now(),
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     */
    private function resolveTargetAsset(array $validated): ?OperationalAsset
    {
        if (isset($validated['operational_asset_id'])) {
            return OperationalAsset::query()->whereKey((int) $validated['operational_asset_id'])->first();
        }

        if (! empty($validated['asset_code']) && is_string($validated['asset_code'])) {
            return OperationalAsset::query()->where('code', $validated['asset_code'])->first();
        }

        return null;
    }

    /**
     * Enforce permission and active asset assignment before any storage or safety lockout runs.
     *
     * @param  array<string, mixed>  $validated
     *
     * @throws AuthorizationException
     */
    private function authorizeInspectionTarget(array $validated, ?OperationalAsset $asset, User $user): void
    {
        Gate::forUser($user)->authorize('create', DvirInspection::class);

        if ((new DvirInspectionPolicy)->hasInspectorAuthority($user)) {
            return;
        }

        if ($asset === null) {
            throw new AuthorizationException('You are not actively assigned to inspect this asset.');
        }

        if ($this->isActivelyAssignedToAsset($asset, $user)) {
            return;
        }

        // Allow an operator assigned to a non-activated dispatch's pre-trip DVIR to reach
        // validateDispatchPreTrip(), which returns a 422 prompt to activate the dispatch first.
        if (
            ($validated['inspection_type'] ?? null) === DvirInspectionType::PRE_TRIP->value
            && isset($validated['dispatch_job_id'])
            && $this->isAttachedToPendingDispatchJob((int) $validated['dispatch_job_id'], $asset, $user)
        ) {
            return;
        }

        throw new AuthorizationException('You are not actively assigned to inspect this operational asset.');
    }

    private function isActivelyAssignedToAsset(OperationalAsset $asset, User $user): bool
    {
        if (UnitLink::query()->open()->where('user_id', $user->id)->where('operational_asset_id', $asset->id)->exists()) {
            return true;
        }

        if (OperatorShift::query()->active()->where('user_id', $user->id)->where('operational_asset_id', $asset->id)->exists()) {
            return true;
        }

        return DispatchAssetAssignment::query()
            ->open()
            ->where('operational_asset_id', $asset->id)
            ->whereHas('job', function (Builder $jobQuery) use ($user): void {
                $jobQuery
                    ->whereNotIn('status', [
                        DispatchStatus::Draft->value,
                        DispatchStatus::PendingApproval->value,
                        DispatchStatus::Completed->value,
                        DispatchStatus::Cancelled->value,
                    ])
                    ->whereHas('personnelAssignments', function (Builder $personnelQuery) use ($user): void {
                        $this->constrainOpenPersonnelAssignment($personnelQuery, $user);
                    });
            })
            ->exists();
    }

    private function isAttachedToPendingDispatchJob(int $dispatchJobId, OperationalAsset $asset, User $user): bool
    {
        return DispatchJob::query()
            ->whereKey($dispatchJobId)
            ->whereIn('status', [DispatchStatus::Draft->value, DispatchStatus::PendingApproval->value])
            ->whereHas('assetAssignments', function (Builder $query) use ($asset): void {
                $this->constrainOpenRange($query);
                $query->where('operational_asset_id', $asset->id);
            })
            ->whereHas('personnelAssignments', function (Builder $query) use ($user): void {
                $this->constrainOpenPersonnelAssignment($query, $user);
            })
            ->exists();
    }

    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     */
    private function constrainOpenPersonnelAssignment(Builder $query, User $user): void
    {
        $this->constrainOpenRange($query);
        $query->where('user_id', $user->id)
            ->where(function (Builder $responseQuery): void {
                $responseQuery
                    ->whereNull('response_status')
                    ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
            });
    }

    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     */
    private function constrainOpenRange(Builder $query): void
    {
        $query->where(function (Builder $openQuery): void {
            $openQuery->whereNull('active_until')->orWhere('active_until', '>', now());
        });
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  list<array<string, mixed>>  $checksPayload
     */
    private function validateDispatchPreTrip(array $validated, ?OperationalAsset $asset, User $user, array $checksPayload = []): void
    {
        if (($validated['inspection_type'] ?? null) !== DvirInspectionType::PRE_TRIP->value || ! isset($validated['dispatch_job_id'])) {
            return;
        }

        $job = DispatchJob::query()->findOrFail((int) $validated['dispatch_job_id']);
        if (! in_array($job->status, [DispatchStatus::Dispatched, DispatchStatus::Accepted, DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working], true)) {
            throw ValidationException::withMessages(['dispatch_job_id' => 'Activate the dispatch before submitting its pre-trip DVIR.']);
        }
        if ($job->activated_at !== null && isset($validated['completed_at'])
            && CarbonImmutable::parse((string) $validated['completed_at'])->lessThan($job->activated_at)) {
            throw ValidationException::withMessages(['completed_at' => 'The pre-trip DVIR must be completed after dispatch activation.']);
        }

        $assetId = $asset !== null ? (int) $asset->id : (int) ($validated['operational_asset_id'] ?? 0);
        if ($assetId < 1 || ! $job->assetAssignments()->whereNull('active_until')->where('operational_asset_id', $assetId)->exists()) {
            throw ValidationException::withMessages(['operational_asset_id' => 'The inspected asset must be actively assigned to this dispatch.']);
        }
        if (! $job->personnelAssignments()->whereNull('active_until')->where('user_id', $user->id)->exists()) {
            throw ValidationException::withMessages(['dispatch_job_id' => 'Only an assigned field worker may submit this dispatch’s pre-trip DVIR.']);
        }
    }

    /**
     * @param  array{binary: string, mime_type: string, extension: string, file_size_bytes: int, file_name: string}  $decoded
     * @return array{file_path: string, storage_disk: string, file_size_bytes: int, mime_type: string, sha256_checksum: string, uploaded_to_disk: bool}
     */
    private function storePhotoFile(string $folder, string $angle, array $decoded): array
    {
        $storageService = $this->storageFallback ?? app(StorageFallbackServiceInterface::class);
        $desiredDisk = (string) config('filesystems.protected_disk', 'r2-private');
        $fallbackDisk = 'private';
        $actualDisk = $storageService->resolveProtectedDisk($desiredDisk, $fallbackDisk);

        $binary = $decoded['binary'];
        $mimeType = $decoded['mime_type'];
        $extension = $decoded['extension'];
        $checksum = hash('sha256', $binary);
        $randomSuffix = bin2hex(random_bytes(4));
        $path = "dvir_photos/{$folder}/{$angle}_{$randomSuffix}.{$extension}";

        try {
            Storage::disk($actualDisk)->put($path, $binary, ['visibility' => 'private']);
        } catch (Throwable $e) {
            if ($actualDisk !== $fallbackDisk) {
                $actualDisk = $fallbackDisk;
                Storage::disk($actualDisk)->put($path, $binary, ['visibility' => 'private']);
            } else {
                throw $e;
            }
        }

        return [
            'file_path' => $path,
            'storage_disk' => $actualDisk,
            'file_size_bytes' => $decoded['file_size_bytes'],
            'mime_type' => $mimeType,
            'sha256_checksum' => $checksum,
            'uploaded_to_disk' => true,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $defectChecks
     */
    private function applySafetyLockout(
        int $operationalAssetId,
        DvirInspection $inspection,
        array $defectChecks,
        User $user,
    ): MaintenanceWorkOrder {
        $asset = OperationalAsset::query()->lockForUpdate()->findOrFail($operationalAssetId);
        $previousStatus = $asset->status;

        $statusGuard = $this->statusGuard ?? app(OperationalAssetStatusGuard::class);
        $statusGuard->transition($asset, AssetStatus::UnderMaintenance, new AssetUsageRequest(
            assetId: (int) $asset->id,
            usageType: AssetUsageType::AssetStatusChange,
            targetStatus: AssetStatus::UnderMaintenance,
        ));

        // A locked-out unit has no operator bound to it (lifecycle v1.1, 4.4).
        ($this->unitLinks ?? app(UnitLinkReleaser::class))
            ->forAsset((int) $asset->id, UnitLinkReleaseReason::SafetyLockout);
        EquipmentHandover::cancelPendingForAsset($asset->code);

        $defectLines = collect($defectChecks)->map(function (array $check): string {
            $category = $check['category'] ?? 'General';
            $label = $check['label'] ?? 'Unknown Item';
            $status = strtoupper((string) ($check['status'] ?? 'DEFECT'));
            $notes = ! empty($check['notes']) ? ": {$check['notes']}" : '';

            return "• [{$status}] {$label} ({$category}){$notes}";
        })->implode("\n");

        $defectDescription = "Critical DVIR Defect Flagged ({$inspection->reference}):\n"
            .($defectLines ?: '• Operator declared the unit unsafe to operate; no specific defect was picked.');

        if (! empty($inspection->remarks)) {
            $defectDescription .= "\nRemarks: {$inspection->remarks}";
        }

        $existingWorkOrder = $asset->maintenanceWorkOrders()
            ->where('dispatch_blocking', true)
            ->whereNull('released_at')
            ->orderBy('id')
            ->lockForUpdate()
            ->first();

        $auditService = $this->audit ?? app(RecordAuditEvent::class);

        if ($existingWorkOrder !== null) {
            $before = [
                'defect' => $existingWorkOrder->defect,
                'remarks' => $existingWorkOrder->remarks,
            ];
            $updatedDefect = trim($existingWorkOrder->defect."\n\n".$defectDescription);
            $additionNote = "Additional defect reported by DVIR inspection #{$inspection->reference}";
            $updatedRemarks = $existingWorkOrder->remarks !== null && trim($existingWorkOrder->remarks) !== ''
                ? trim($existingWorkOrder->remarks."\n".$additionNote)
                : $additionNote;

            $existingWorkOrder->update([
                'defect' => $updatedDefect,
                'remarks' => $updatedRemarks,
            ]);

            $workOrder = $existingWorkOrder;

            $auditService->handle(
                actor: $user,
                subject: $workOrder,
                action: 'maintenance.updated',
                before: $before,
                after: [
                    'defect' => $workOrder->defect,
                    'remarks' => $workOrder->remarks,
                    'dvir_id' => $inspection->id,
                    'dvir_reference' => $inspection->reference,
                ],
                reason: "Appended defects from DVIR inspection #{$inspection->reference}",
            );
        } else {
            $workOrder = $asset->maintenanceWorkOrders()->create([
                'technician_id' => $user->id,
                'status' => 'pending',
                'defect' => $defectDescription,
                'dispatch_blocking' => true,
                'scheduled_at' => now(),
                'remarks' => "Automatic lockout triggered by DVIR inspection #{$inspection->reference}",
            ]);

            $auditService->handle(
                actor: $user,
                subject: $workOrder,
                action: 'maintenance.opened',
                before: null,
                after: $workOrder->toArray(),
                reason: "Automatic dispatch-blocking work order generated from DVIR #{$inspection->reference}",
            );
        }

        $auditService->handle(
            actor: $user,
            subject: $asset,
            action: 'asset.safety_lockout_dvir',
            before: ['status' => $previousStatus->value],
            after: [
                'status' => AssetStatus::UnderMaintenance->value,
                'dvir_id' => $inspection->id,
                'dvir_reference' => $inspection->reference,
                'maintenance_work_order_id' => $workOrder->id,
                'critical_defects_count' => $inspection->critical_defects_count,
            ],
            reason: "Critical DVIR defect flagged during inspection #{$inspection->reference}",
        );

        $isFleet = in_array($asset->kind, OperationalAsset::FLEET_KINDS, true);
        app(NotifyOffice::class)->afterCommit(
            [$isFleet ? PermissionName::FleetMaintain : PermissionName::EquipmentMaintain],
            new OfficeAlertNotification(
                event: 'inspection.dvir_lockout',
                message: "{$asset->code} was locked out: {$user->name} flagged a critical defect on DVIR {$inspection->reference}. A blocking work order is open.",
                context: [
                    'asset_code' => $asset->code,
                    'operational_asset_id' => (int) $asset->id,
                    'maintenance_work_order_id' => (int) $workOrder->id,
                    'dvir_reference' => $inspection->reference,
                ],
            ),
            "inspection.dvir_lockout:{$inspection->id}",
            exceptUserId: (int) $user->id,
        );

        return $workOrder;
    }
}
