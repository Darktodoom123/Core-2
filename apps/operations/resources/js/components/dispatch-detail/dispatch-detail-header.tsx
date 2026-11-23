import { Link, router } from '@inertiajs/react';
import { ChevronLeft, Cpu } from 'lucide-react';
import React from 'react';
import type { MouseEvent } from 'react';
import { Button } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DispatchStatusTracker } from '@/components/workspace/dispatch-status-tracker';
import { formatWorkWindow } from '@/lib/formatters';
import type { DispatchDetailPageProps } from '@/types/workspace';

/** Back to the desk, then the job's identity on two short lines. */
export function DispatchDetailHeader({
    job,
    capabilities,
    returnTo,
    onConfirmLeave,
}: {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
    returnTo: string;
    onConfirmLeave: (e: MouseEvent<Element>) => void;
}) {
    const facts = [
        job.client,
        job.site,
        formatWorkWindow(job.scheduled_start, job.scheduled_end),
        job.source?.reference
            ? `${job.source.label} ${job.source.reference}`
            : null,
    ].filter((fact): fact is string => Boolean(fact));

    return (
        <section
            aria-label="Dispatch context"
            className="border-b border-line bg-surface"
        >
            <div className="mx-auto max-w-[1600px] px-4 py-3 sm:px-5 lg:px-7">
                <Link
                    href={returnTo}
                    onClick={onConfirmLeave}
                    className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9"
                >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Dispatch desk
                </Link>
                <div className="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h2 className="text-xl font-semibold text-ink">
                                {job.reference}{' '}
                                <span className="font-normal text-ink-soft">
                                    {job.title}
                                </span>
                            </h2>
                            <CanonicalStatusBadge status={job.status} />
                            <CanonicalStatusBadge status={job.priority} />
                        </div>
                        <p className="mt-0.5 text-[0.8125rem] text-ink-soft">
                            {facts.join(' · ')}
                        </p>
                        <DispatchStatusTracker
                            status={job.status.value}
                            statusLabel={job.status.label}
                            className="mt-2.5 max-w-xl"
                        />
                    </div>
                    {capabilities.request_gpt_assistance && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                router.post('/operations/gpt-recommendations', {
                                    subject_type: 'dispatch_job',
                                    subject_id: job.id,
                                    purpose: 'dispatch_assignment',
                                });
                            }}
                        >
                            <Cpu className="size-4" aria-hidden="true" />
                            Suggest a crew
                        </Button>
                    )}
                </div>
            </div>
        </section>
    );
}
