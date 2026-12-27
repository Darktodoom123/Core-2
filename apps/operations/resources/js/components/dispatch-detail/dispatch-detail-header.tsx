import { AlertTriangle } from 'lucide-react';
import { JobSosMark } from '@/components/sos/active-sos';
import { Button } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDateTime, formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { DispatchDetailPageProps } from '@/types/workspace';

/**
 * v3 M14 identity card: status (and what is missing or blocked), priority,
 * title, one line of facts, and inline status banner for cancelled jobs (M14x).
 * Back and the reference live in the page header above it.
 */
export function DispatchDetailHeader({
    job,
    activationBlocked = false,
    onReopen,
}: {
    job: DispatchDetailPageProps['job'];
    activationBlocked?: boolean;
    onReopen?: () => void;
}) {
    const facts = [
        job.client,
        job.site,
        formatWorkWindow(job.scheduled_start, job.scheduled_end),
    ].filter((fact): fact is string => Boolean(fact));
    const preparing = ['draft', 'pending_approval', 'scheduled'].includes(
        job.status.value,
    );
    const missing = !preparing
        ? null
        : job.personnel_assignments.length === 0
          ? 'Needs crew'
          : job.asset_assignments.length === 0
            ? 'Needs equipment'
            : null;
    const isCancelled = job.status.value === 'cancelled';

    return (
        <section
            aria-label="Dispatch context"
            className="rounded-xl border border-line bg-surface px-6 pt-[18px] pb-6 shadow-(--shadow-card)"
        >
            <div className="flex flex-wrap items-center gap-1.5">
                <CanonicalStatusBadge status={job.status} />
                <JobSosMark jobId={job.id} />
                {activationBlocked && (
                    <span className="inline-flex h-[22px] items-center rounded-full bg-danger-soft px-2.5 text-xs font-semibold text-danger">
                        Activation blocked
                    </span>
                )}
                {missing && !activationBlocked && (
                    <span className="inline-flex h-[22px] items-center rounded-full bg-warning-soft px-2 text-xs font-semibold text-warning">
                        {missing}
                    </span>
                )}
                {job.priority.value !== 'routine' && (
                    <span
                        className={cn(
                            'ml-1 text-xs font-semibold',
                            job.priority.value === 'emergency'
                                ? 'text-danger'
                                : 'text-warning-strong',
                        )}
                    >
                        {job.priority.label}
                    </span>
                )}
            </div>
            <h2 className="mt-2 text-[22px] leading-[27px] font-bold text-ink">
                {job.title}
            </h2>
            <p className="mt-[5px] text-[13px] leading-4 text-ink-soft">
                {facts.join(' · ')}
            </p>
            {isCancelled && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-fg/40 bg-pill-neutral px-3.5 py-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-neutral-fg"
                            aria-hidden="true"
                        />
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-ink">
                                Cancelled
                                {job.cancelled_at
                                    ? ` · ${formatDateTime(job.cancelled_at)}`
                                    : ''}
                                {job.cancellation_reason
                                    ? ` · ${job.cancellation_reason}`
                                    : ''}
                            </p>
                            <p className="mt-0.5 text-xs text-ink">
                                All crew and equipment assignments ended. A
                                manager can reopen it as a Draft.
                            </p>
                        </div>
                    </div>
                    {onReopen && (
                        <Button
                            variant="secondary"
                            size="md"
                            onClick={onReopen}
                        >
                            Reopen as Draft
                        </Button>
                    )}
                </div>
            )}
        </section>
    );
}
