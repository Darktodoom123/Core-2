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
            data-open-canvas-header="true"
            className="mx-auto max-w-[1600px] px-4 pt-3 sm:px-5 lg:px-7"
        >
            <div
                data-surface-card=""
                data-elevation="1"
                className="elevation-1 rounded-xl border border-border-raised bg-surface px-4 py-3.5 sm:px-5"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                        href={returnTo}
                        onClick={onConfirmLeave}
                        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9"
                    >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                        Dispatch desk
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-border-raised bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                            {job.reference}
                        </span>
                        <CanonicalStatusBadge status={job.status} />
                        <CanonicalStatusBadge status={job.priority} />
                        {capabilities.request_gpt_assistance && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    router.post(
                                        '/operations/gpt-recommendations',
                                        {
                                            subject_type: 'dispatch_job',
                                            subject_id: job.id,
                                            purpose: 'dispatch_assignment',
                                        },
                                    );
                                }}
                            >
                                <Cpu className="size-4" aria-hidden="true" />
                                Suggest a crew
                            </Button>
                        )}
                    </div>
                </div>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0">
                        <h2 className="text-[22px] leading-[1.25] font-bold tracking-[-0.02em] text-ink">
                            <span className="sr-only">{job.reference} </span>
                            {job.title}
                        </h2>
                        <p className="mt-1 text-[0.8125rem] text-ink-soft">
                            {facts.join(' · ')}
                        </p>
                    </div>
                    <DispatchStatusTracker
                        status={job.status.value}
                        statusLabel={job.status.label}
                        className="w-full max-w-xl lg:w-auto lg:min-w-[24rem]"
                    />
                </div>
            </div>
        </section>
    );
}
