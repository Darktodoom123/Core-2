import { Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { Button, buttonVariants, Modal } from '@/components/ui';
import { formatWorkWindow } from '@/lib/formatters';
import type { OperatorOpenJobsViewModel } from '@/types/workspace-dispatch';

type OpenJob = OperatorOpenJobsViewModel['data'][number];

type Load =
    | { status: 'loading' | 'failed' | 'denied' }
    | { status: 'ready'; jobs: OperatorOpenJobsViewModel };

/** Jobs that still need this person. Picking one opens its picker; nothing is saved here. */
export function OpenJobsDialog({
    operator,
    returnTo,
    returnFocusTo,
    onClose,
}: {
    operator: { id: number; name: string };
    returnTo: string;
    returnFocusTo: HTMLElement | null;
    onClose: () => void;
}) {
    const [load, setLoad] = useState<Load>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        const request = async () => {
            try {
                const response = await fetch(
                    `/operations/dispatch-resources/operators/${operator.id}/open-jobs`,
                    {
                        signal: controller.signal,
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                    },
                );

                if (!response.ok) {
                    setLoad({
                        status: response.status === 403 ? 'denied' : 'failed',
                    });

                    return;
                }

                const jobs =
                    (await response.json()) as OperatorOpenJobsViewModel;

                if (!controller.signal.aborted) {
                    setLoad({ status: 'ready', jobs });
                }
            } catch {
                if (!controller.signal.aborted) {
                    setLoad({ status: 'failed' });
                }
            }
        };

        void request();

        return () => controller.abort();
    }, [attempt, operator.id]);

    return (
        <Modal
            open
            onClose={onClose}
            size="lg"
            title={`Assign ${operator.name} to a job`}
            description="Jobs that still need crew, soonest first."
            returnFocusTo={returnFocusTo}
            contentClassName="max-h-[60vh] space-y-3 overflow-y-auto"
            footer={
                <div className="flex w-full justify-end">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Close
                    </Button>
                </div>
            }
        >
            {load.status === 'loading' && (
                <p role="status" className="text-sm text-ink-soft">
                    Loading open jobs…
                </p>
            )}
            {load.status === 'denied' && (
                <p role="alert" className="text-sm text-ink">
                    You do not have permission to assign people to jobs.
                </p>
            )}
            {load.status === 'failed' && (
                <div role="alert" className="space-y-2 text-sm text-ink">
                    <p>Open jobs could not be loaded.</p>
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            setLoad({ status: 'loading' });
                            setAttempt((current) => current + 1);
                        }}
                    >
                        Try again
                    </Button>
                </div>
            )}
            {load.status === 'ready' && (
                <OpenJobList
                    jobs={load.jobs}
                    userId={operator.id}
                    returnTo={returnTo}
                />
            )}
        </Modal>
    );
}

function OpenJobList({
    jobs,
    userId,
    returnTo,
}: {
    jobs: OperatorOpenJobsViewModel;
    userId: number;
    returnTo: string;
}) {
    if (jobs.data.length === 0) {
        return (
            <div className="space-y-3">
                <p className="text-sm text-ink">
                    No open job needs this person
                </p>
                <Link
                    href="/?view=dispatch"
                    className={buttonVariants({
                        variant: 'secondary',
                        size: 'sm',
                    })}
                >
                    Go to Dispatch
                </Link>
            </div>
        );
    }

    const pickerHref = (job: OpenJob) =>
        `/operations/dispatch-jobs/${job.id}?${new URLSearchParams({
            assign: '1',
            personnel: String(userId),
            assignment_type: job.assignment_type,
            return_to: returnTo,
        })}#crew-candidates`;

    return (
        <>
            {jobs.total > jobs.data.length && (
                <p className="text-xs text-ink-soft">
                    {jobs.data.length} of {jobs.total} open jobs shown
                </p>
            )}
            <ul className="space-y-2">
                {jobs.data.map((job) => (
                    <li key={job.id}>
                        {job.eligible ? (
                            <Link
                                href={pickerHref(job)}
                                className="block rounded-lg border border-border-control bg-surface px-3 py-2.5 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <JobFacts job={job} />
                            </Link>
                        ) : (
                            <div
                                role="group"
                                aria-disabled="true"
                                className="rounded-lg border border-line bg-surface-subtle px-3 py-2.5"
                            >
                                <JobFacts job={job} />
                                <p className="mt-1 text-xs font-medium text-danger-strong">
                                    {job.reason ?? 'Cannot be assigned'}
                                </p>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </>
    );
}

function JobFacts({ job }: { job: OpenJob }) {
    return (
        <span className="block min-w-0 space-y-0.5 break-words">
            <span className="block text-sm font-semibold text-ink">
                {job.reference} · {job.title}
            </span>
            <span className="block text-xs text-ink-soft">
                {[job.client, job.site].filter(Boolean).join(' · ')}
            </span>
            <span className="block text-xs text-ink-soft tabular-nums">
                {formatWorkWindow(job.starts_at, job.ends_at)}
            </span>
            <span className="block text-xs text-ink">Needs {job.needs}</span>
        </span>
    );
}
