<?php

namespace App\Modules\Assignment\Actions;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Initiates a durable hot-seat equipment handover session for a live dispatch.
 * Validates job lifecycle state, actor assignment, asset selection/lockout, and
 * optional designated relief operator eligibility and DOLE-OSHC 10h HoS limit.
 */
final class InitiateEquipmentHandover
{
    /** @var list<DispatchStatus> */
    private const LIVE_STATUSES = [
        DispatchStatus::Dispatched,
        DispatchStatus::Accepted,
        DispatchStatus::EnRoute,
        DispatchStatus::Arrived,
        DispatchStatus::Working,
    ];

    public function __construct(
        private readonly DispatchResourceEligibility $eligibility,
    ) {}

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function handle(User $actor, DispatchJob $dispatchJob, array $input = []): array
    {
        /** @var array{status: 'ok', data: array<string, mixed>}|array{status: 'abort', code: int, message: string} $outcome */
        $outcome = DB::transaction(function () use ($actor, $dispatchJob, $input): array {
            /** @var DispatchJob $job */
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($dispatchJob->id);

            if (! in_array($job->status, self::LIVE_STATUSES, true)) {
                return [
                    'status' => 'abort',
                    'code' => 422,
                    'message' => 'Equipment handovers can only be initiated for active dispatches.',
                ];
            }

            /** @var DispatchPersonnelAssignment|null $activeAssignment */
            $activeAssignment = $job->personnelAssignments()
                ->open()
                ->where('user_id', $actor->id)
                ->where(function ($query): void {
                    $query->whereNull('response_status')
                        ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
                })
                ->orderBy('id')
                ->lockForUpdate()
                ->first();

            if (! $activeAssignment instanceof DispatchPersonnelAssignment) {
                return [
                    'status' => 'abort',
                    'code' => 403,
                    'message' => 'You are not actively assigned to this dispatch job.',
                ];
            }

            $assetAssignments = $job->assetAssignments()
                ->open()
                ->orderBy('id')
                ->lockForUpdate()
                ->with('asset')
                ->get();

            $reliefUserId = isset($input['relief_user_id']) && is_numeric($input['relief_user_id'])
                ? (int) $input['relief_user_id']
                : null;

            $reliefOperator = null;
            if ($reliefUserId !== null) {
                if ($reliefUserId === $actor->id) {
                    return [
                        'status' => 'abort',
                        'code' => 422,
                        'message' => 'Cannot designate yourself as the relief operator.',
                    ];
                }

                /** @var User|null $reliefUser */
                $reliefUser = User::query()
                    ->whereKey($reliefUserId)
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
                    ->first();

                if (! $reliefUser instanceof User) {
                    return [
                        'status' => 'abort',
                        'code' => 422,
                        'message' => 'The selected relief operator was not found.',
                    ];
                }

                $assessment = $this->eligibility->personnel(
                    $reliefUser,
                    $activeAssignment->assignment_type,
                    $job,
                    ignoreCurrentJobAssignment: true,
                    withExpiryDate: false, // the phone reads this sentence
                );
                if (! $assessment['eligible']) {
                    return [
                        'status' => 'abort',
                        'code' => 422,
                        'message' => "{$reliefUser->name} is not eligible for relief handover: ".implode(' ', $assessment['reasons']),
                    ];
                }

                $hosError = $this->checkHosLimit($reliefUser);
                if ($hosError !== null) {
                    return [
                        'status' => 'abort',
                        'code' => 422,
                        'message' => $hosError,
                    ];
                }

                $reliefOperator = [
                    'id' => $reliefUser->id,
                    'name' => $reliefUser->name,
                ];
            }

            $selected = $this->resolveAsset($actor, $job, $assetAssignments, $input);
            if ($selected['status'] === 'abort') {
                return $selected;
            }

            /** @var OperationalAsset|null $asset */
            $asset = OperationalAsset::query()
                ->whereKey($selected['asset_id'])
                ->lockForUpdate()
                ->first();

            if (! $asset instanceof OperationalAsset || $asset->trashed()) {
                return [
                    'status' => 'abort',
                    'code' => 422,
                    'message' => 'The selected unit is no longer available.',
                ];
            }

            if (in_array($asset->status, [AssetStatus::UnderMaintenance, AssetStatus::Unavailable], true)
                || $asset->maintenanceWorkOrders()->where('dispatch_blocking', true)->whereNull('released_at')->exists()) {
                return [
                    'status' => 'abort',
                    'code' => 422,
                    'message' => "{$asset->code} is locked out or has a blocking maintenance work order and cannot be handed over.",
                ];
            }

            $normalizedCode = Str::upper(trim($asset->code));
            EquipmentHandover::cancelPendingForJob($job->id, outgoingUserId: $actor->id, assetCode: $normalizedCode);

            $handoverToken = (string) Str::uuid();
            $pin = sprintf('%04d', random_int(0, 9999));
            $expiresAt = now()->addMinutes(15);

            $payload = [
                'dispatch_job_id' => $job->id,
                'asset_code' => $asset->code,
                'outgoing_user_id' => $actor->id,
                'outgoing_user_name' => $actor->name,
                'relief_operator' => $reliefOperator,
                'handover_token' => $handoverToken,
                'pin' => $pin,
                'expires_at' => $expiresAt->toIso8601String(),
                'remarks' => $input['remarks'] ?? null,
            ];

            $tokenHash = ClaimEquipmentHandover::hashToken($handoverToken);
            $pinHash = ClaimEquipmentHandover::hashPin($pin, $job->id, $tokenHash);

            /** @var array<string, mixed> $storedPayload */
            $storedPayload = Arr::except($payload, ['pin', 'handover_token']);

            EquipmentHandover::query()->create([
                'dispatch_job_id' => $job->id,
                'outgoing_user_id' => $actor->id,
                'relief_user_id' => $reliefUserId,
                'asset_code' => $normalizedCode,
                'handover_token_hash' => $tokenHash,
                'pin_hash' => $pinHash,
                'wrong_pin_attempts' => 0,
                'payload' => $storedPayload,
                'expires_at' => $expiresAt,
            ]);

            return ['status' => 'ok', 'data' => $payload];
        });

        if ($outcome['status'] === 'abort') {
            abort($outcome['code'], $outcome['message']);
        }

        return $outcome['data'];
    }

    /**
     * @param  Collection<int, DispatchAssetAssignment>  $assetAssignments
     * @param  array<string, mixed>  $input
     * @return array{status: 'ok', asset_id: int}|array{status: 'abort', code: int, message: string}
     */
    private function resolveAsset(User $actor, DispatchJob $job, $assetAssignments, array $input): array
    {
        $explicitAssetId = isset($input['operational_asset_id']) && is_numeric($input['operational_asset_id'])
            ? (int) $input['operational_asset_id']
            : null;
        $explicitAssetCode = isset($input['asset_code']) && is_string($input['asset_code']) && trim($input['asset_code']) !== ''
            ? Str::upper(trim($input['asset_code']))
            : null;

        if ($explicitAssetId !== null || $explicitAssetCode !== null) {
            /** @var DispatchAssetAssignment|null $match */
            $match = $assetAssignments->first(static function (DispatchAssetAssignment $assignment) use ($explicitAssetId, $explicitAssetCode): bool {
                $assignedAsset = $assignment->relationLoaded('asset') ? $assignment->getRelation('asset') : $assignment->asset;
                if (! $assignedAsset instanceof OperationalAsset) {
                    return false;
                }
                if ($explicitAssetId !== null && (int) $assignment->operational_asset_id !== $explicitAssetId) {
                    return false;
                }
                if ($explicitAssetCode !== null && Str::upper(trim($assignedAsset->code)) !== $explicitAssetCode) {
                    return false;
                }

                return true;
            });

            if (! $match instanceof DispatchAssetAssignment) {
                return [
                    'status' => 'abort',
                    'code' => 422,
                    'message' => 'The specified unit is not actively assigned to this dispatch.',
                ];
            }

            return ['status' => 'ok', 'asset_id' => (int) $match->operational_asset_id];
        }

        /** @var UnitLink|null $unitLink */
        $unitLink = UnitLink::query()
            ->open()
            ->where('user_id', $actor->id)
            ->where('dispatch_job_id', $job->id)
            ->orderBy('id')
            ->first();
        if ($unitLink instanceof UnitLink) {
            /** @var DispatchAssetAssignment|null $linked */
            $linked = $assetAssignments->firstWhere('operational_asset_id', $unitLink->operational_asset_id);
            if ($linked instanceof DispatchAssetAssignment) {
                return ['status' => 'ok', 'asset_id' => (int) $linked->operational_asset_id];
            }
        }

        if ($assetAssignments->count() === 1) {
            /** @var DispatchAssetAssignment $only */
            $only = $assetAssignments->first();

            return ['status' => 'ok', 'asset_id' => (int) $only->operational_asset_id];
        }

        if ($assetAssignments->isEmpty()) {
            return [
                'status' => 'abort',
                'code' => 422,
                'message' => 'No active equipment unit is assigned to this dispatch.',
            ];
        }

        return [
            'status' => 'abort',
            'code' => 422,
            'message' => 'Multiple units are assigned to this dispatch. Specify operational_asset_id or asset_code to start a handover.',
        ];
    }

    private function checkHosLimit(User $user): ?string
    {
        $shift = OperatorShift::query()
            ->forUser($user->id)
            ->active()
            ->with('activeDutyLog')
            ->orderBy('id')
            ->first();

        if (! $shift instanceof OperatorShift) {
            return null;
        }

        if ($shift->status === ShiftStatus::LOCKED_OUT || DoleOperatingLimit::isReached($shift, $shift->activeDutyLog, now())) {
            return "{$user->name} has reached the DOLE-OSHC 10-hour operating limit and cannot take over this unit.";
        }

        return null;
    }
}
