<?php

namespace App\Modules\Dispatch\Actions;

use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Services\ProjectShiftReadiness;
use App\Modules\Dispatch\Services\DispatchResourceRequirements;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class ActivateDispatchJob
{
    public function __construct(
        private RecordAuditEvent $audit,
        private DispatchResourceEligibility $eligibility,
        private OperationalAssetAvailability $availability,
        private DispatchResourceRequirements $resourceRequirements,
        private CraneTypeConfirmations $craneTypes,
    ) {}

    /** @param  list<array{user_id: int, crane_type: string}>  $craneTypeConfirmations */
    public function handle(User $actor, DispatchJob $job, int $version, ?DispatchExecutionAttempt $attempt = null, array $craneTypeConfirmations = []): DispatchJob
    {
        $this->audit->handle(
            $actor,
            $job,
            'dispatch.activation_attempted',
            $job->only(['status', 'version']),
            ['requested_version' => $version],
        );
        Gate::forUser($actor)->authorize('activate', $job);

        return DB::transaction(function () use ($actor, $job, $version, $attempt, $craneTypeConfirmations): DispatchJob {
            $lockedAttempt = null;
            if ($attempt !== null) {
                // Lock in canonical global order before ProjectPlan and DispatchJob.
                DispatchHandoff::query()->whereKey($attempt->handoff_id)->lockForUpdate()->first();
                $lockedAttempt = DispatchExecutionAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
            }

            $projectReadiness = app(ProjectShiftReadiness::class);
            $projectReadiness->lockPlan((int) $job->id);
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);
            $projectReadiness->assertReady($job);

            if ($job->version !== $version) {
                throw ValidationException::withMessages(['version' => 'This dispatch changed on another device. Refresh and review it again.']);
            }

            if (! in_array($job->status, [
                DispatchStatus::Draft,
                DispatchStatus::PendingApproval,
                DispatchStatus::Scheduled,
            ], true)) {
                throw ValidationException::withMessages(['status' => 'Only a draft, pending approval, or scheduled dispatch can be activated.']);
            }

            $personnelAssignments = $job->personnelAssignments()
                ->whereNull('active_until')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            $assetAssignments = $job->assetAssignments()
                ->whereNull('active_until')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
            $assetIds = $assetAssignments
                ->pluck('operational_asset_id')
                ->map(static fn (mixed $assetId): int => (int) $assetId)
                ->all();

            $requirementBlockers = $this->resourceRequirements->blockers($job, $personnelAssignments, $assetAssignments);
            if ($requirementBlockers !== []) {
                throw ValidationException::withMessages(['resource_requirements' => implode(' ', $requirementBlockers)]);
            }

            if ($personnelAssignments->isEmpty()) {
                throw ValidationException::withMessages(['personnel' => 'Assign at least one active field worker before activation.']);
            }

            $personnelAssignments->load([
                'user.roles:id,name',
                'user.personnelProfile',
                'user.personnelCredentials',
                'user.dispatchAssignments' => fn ($query) => $query
                    ->whereNull('active_until')
                    ->with('job'),
                'user.rentalOperatorAssignments' => fn ($query) => $query
                    ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', $job->scheduled_start ?? now()))
                    ->with('reservation:id,reference,status,dispatch_job_id'),
            ]);

            foreach ($personnelAssignments as $assignment) {
                $personnel = $assignment->user;

                if (! $personnel instanceof User) {
                    throw ValidationException::withMessages(['personnel' => 'One or more assigned field workers no longer exist.']);
                }

                $assessment = $this->eligibility->personnel(
                    $personnel,
                    $assignment->assignment_type,
                    $job,
                    true,
                );

                if (! $assessment['eligible']) {
                    throw ValidationException::withMessages([
                        'personnel' => "{$personnel->name} is no longer eligible for this dispatch: ".implode(' ', $assessment['reasons']),
                    ]);
                }
            }

            if ($assetIds === []) {
                throw ValidationException::withMessages(['assets' => 'Assign at least one active asset before activation.']);
            }

            $assets = $this->availability->lockAssetsForUpdate($assetIds);
            Gate::forUser($actor)->authorize('activate', $job);

            foreach ($assetAssignments as $assignment) {
                $assetId = (int) $assignment->operational_asset_id;
                $asset = $assets->get($assetId);

                if (! $asset instanceof OperationalAsset
                    || $asset->trashed()
                ) {
                    $code = $asset instanceof OperationalAsset ? $asset->code : "Asset #{$assetId}";

                    throw ValidationException::withMessages(['assets' => "{$code} is not safe for dispatch."]);
                }

                $assessment = $this->eligibility->asset(
                    $asset,
                    $assignment->assignment_type,
                    $job,
                    [],
                    true,
                );
                if (! $assessment['eligible']) {
                    throw ValidationException::withMessages([
                        'assets' => "{$asset->code} is not currently safe for dispatch: ".implode(' ', $assessment['reasons']),
                    ]);
                }
            }

            $confirmed = $this->craneTypes->assertActivation($job, $this->craneTypes->current($job), $craneTypeConfirmations);

            $before = $job->only(['status', 'version']);
            $job->transitionTo(DispatchStatus::Dispatched, ['activated_by' => $actor->id, 'version' => $job->version + 1]);
            if ($lockedAttempt !== null) {
                $lockedAttempt->update([
                    'status' => DispatchAttemptStatus::Dispatched,
                    'activated_by' => $actor->id,
                    'version' => $lockedAttempt->version + 1,
                ]);
            }
            $this->audit->handle($actor, $job, 'dispatch.activated', $before, $job->only(['status', 'version']));
            $this->craneTypes->recordConfirmed($actor, $job, $confirmed, 'activate');

            return $job->refresh();
        });
    }
}
