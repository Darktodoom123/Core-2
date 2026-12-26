<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;

final class DispatchAggregateLock
{
    /**
     * Locks a job's handoffs and attempts. Call it inside a transaction, before
     * locking the project plan or the job: every writer that touches both follows
     * the order handoff, attempt, plan, shift, job, so they cannot deadlock.
     */
    public static function beforeJob(int $jobId): void
    {
        $handoffIds = DispatchHandoff::query()
            ->where('legacy_dispatch_job_id', $jobId)
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id')
            ->all();

        DispatchExecutionAttempt::query()
            ->where(static function ($query) use ($jobId, $handoffIds): void {
                $query->where('legacy_dispatch_job_id', $jobId)->orWhereIn('handoff_id', $handoffIds);
            })
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id');
    }
}
