<?php

namespace App\Modules\Dispatch\Actions;

use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchScheduleChangeNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class RescheduleDispatchJob
{
    public function __construct(private RecordAuditEvent $audit) {}

    public function handle(
        User $actor,
        DispatchJob $job,
        Carbon|string $scheduledStart,
        Carbon|string $scheduledEnd,
        ?string $reason = null,
        int $version = 1,
    ): DispatchJob {
        Gate::forUser($actor)->authorize('update', $job);

        $parsedStart = $scheduledStart instanceof Carbon ? $scheduledStart : Carbon::parse($scheduledStart);
        $parsedEnd = $scheduledEnd instanceof Carbon ? $scheduledEnd : Carbon::parse($scheduledEnd);

        if ($parsedEnd->lessThanOrEqualTo($parsedStart)) {
            throw ValidationException::withMessages([
                'scheduled_end' => 'The scheduled end time must be after the scheduled start time.',
            ]);
        }

        return DB::transaction(function () use ($actor, $job, $parsedStart, $parsedEnd, $reason, $version): DispatchJob {
            // Lock in canonical global order: DispatchHandoff -> DispatchExecutionAttempt -> DispatchJob.
            $handoffId = DispatchHandoff::query()
                ->where('legacy_dispatch_job_id', $job->id)
                ->value('id');
            if ($handoffId !== null) {
                DispatchHandoff::query()->whereKey($handoffId)->lockForUpdate()->first();
            }

            $attemptIds = DispatchExecutionAttempt::query()
                ->where('legacy_dispatch_job_id', $job->id)
                ->when($handoffId !== null, static fn ($query) => $query->orWhere('handoff_id', $handoffId))
                ->orderBy('id')
                ->pluck('id')
                ->all();
            $lockedAttempts = $attemptIds !== []
                ? DispatchExecutionAttempt::query()->whereIn('id', $attemptIds)->orderBy('id')->lockForUpdate()->get()
                : collect();

            /** @var DispatchJob $job */
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);
            Gate::forUser($actor)->authorize('update', $job);

            if (ProjectShift::query()->where('dispatch_job_id', $job->id)->exists()) {
                throw ValidationException::withMessages([
                    'scheduled_start' => 'Project shift schedules must be changed in Resource Coverage.',
                ]);
            }

            if ($job->version !== $version) {
                throw ValidationException::withMessages([
                    'version' => 'This dispatch changed on another device. Refresh and review it again.',
                ]);
            }

            if (in_array($job->status, [DispatchStatus::Completed, DispatchStatus::Cancelled], true)) {
                throw ValidationException::withMessages([
                    'status' => 'Completed or cancelled jobs cannot be rescheduled.',
                ]);
            }

            $before = [
                'scheduled_start' => $job->scheduled_start?->toIso8601String(),
                'scheduled_end' => $job->scheduled_end?->toIso8601String(),
                'version' => $job->version,
            ];

            $job->update([
                'scheduled_start' => $parsedStart,
                'scheduled_end' => $parsedEnd,
                'version' => $job->version + 1,
            ]);

            /** @var DispatchExecutionAttempt|null $attempt */
            $attempt = $lockedAttempts
                ->sortByDesc(static fn (DispatchExecutionAttempt $item): array => [$item->attempt_number, $item->id])
                ->first(static fn (DispatchExecutionAttempt $item): bool => ! $item->status->isTerminal());
            if ($attempt instanceof DispatchExecutionAttempt) {
                $attempt->update([
                    'scheduled_start' => $parsedStart,
                    'scheduled_end' => $parsedEnd,
                    'version' => $attempt->version + 1,
                ]);

                /** @var DispatchPlanVersion|null $planVersion */
                $planVersion = $attempt->planVersions()
                    ->where('status', '!=', DispatchPlanVersionStatus::Superseded->value)
                    ->orderByDesc('version')
                    ->orderByDesc('id')
                    ->lockForUpdate()
                    ->first();
                if ($planVersion instanceof DispatchPlanVersion) {
                    $snapshot = $planVersion->snapshot;
                    $snapshot['scheduled_start'] = $parsedStart->toIso8601String();
                    $snapshot['scheduled_end'] = $parsedEnd->toIso8601String();
                    $planVersion->update([
                        'scheduled_start' => $parsedStart,
                        'scheduled_end' => $parsedEnd,
                        'snapshot' => $snapshot,
                    ]);
                }
            }

            $this->audit->handle(
                $actor,
                $job,
                'dispatch.rescheduled',
                $before,
                $job->only(['scheduled_start', 'scheduled_end', 'version']),
                $reason,
            );

            $assignedPersonnel = $job->personnelAssignments()
                ->whereNull('active_until')
                ->with('user')
                ->get();

            $description = $reason ?? sprintf(
                'Shift moved to %s - %s',
                $parsedStart->format('M d, H:i'),
                $parsedEnd->format('H:i')
            );

            DB::afterCommit(function () use ($job, $assignedPersonnel, $description): void {
                foreach ($assignedPersonnel as $assignment) {
                    $user = $assignment->user;
                    if ($user && $user->is_active) {
                        SendQueuedNotificationJob::dispatch(
                            $user,
                            new DispatchScheduleChangeNotification($job, $description)
                        );
                    }
                }
            });

            return $job->refresh();
        });
    }
}
