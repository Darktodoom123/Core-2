import { Link } from '@inertiajs/react';
import { AlertTriangle, ArrowUpRight, X } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui';
import { formatWorkWindow } from '@/lib/formatters';
import { formatDeskDate } from '../dispatch-desk-helpers';
import type { DispatchResourcesState } from './use-dispatch-resources';

export function ResourceInspector({
    state,
}: {
    state: DispatchResourcesState;
}) {
    const { returnTo, setInspectorDismissed, date, selectedRow } = state;

    return (
        <>
            {/* Right Penpot M15 400px docked inspector card */}
            {selectedRow && (
                <aside
                    aria-label={`${selectedRow.name} unit details`}
                    data-surface-card="true"
                    className="elevation-2 min-w-0 space-y-4 rounded-xl border border-line bg-surface p-5 xl:sticky xl:top-4"
                >
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-xs font-bold text-ink-soft">
                                {selectedRow.detail}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                                {selectedRow.hasOverlap ||
                                selectedRow.warning ? (
                                    <span className="inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                                        {selectedRow.hasOverlap
                                            ? 'Overlap'
                                            : 'Blocked'}
                                    </span>
                                ) : (
                                    <span className="text-success-strong">
                                        Ready to assign
                                    </span>
                                )}
                            </div>
                            <h3 className="mt-1.5 text-xl leading-6 font-bold text-ink">
                                {selectedRow.name}
                            </h3>
                            <p className="mt-1 text-[13px] text-ink-soft">
                                {selectedRow.status}
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="quiet"
                            size="iconSm"
                            aria-label="Close details"
                            onClick={() => setInspectorDismissed(true)}
                            className="shrink-0 text-ink-soft"
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-b border-divider pb-4">
                        <Link
                            href={`/?view=assets&asset_search=${encodeURIComponent(selectedRow.asset?.code ?? '')}`}
                            className={buttonVariants({
                                variant: 'secondary',
                                size: 'md',
                                className: 'w-full',
                            })}
                        >
                            Open in Fleet
                            <ArrowUpRight
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>

                    {selectedRow.asset && (
                        <div className="space-y-2 border-t border-divider pt-4">
                            <h4 className="text-xs font-bold text-ink-soft">
                                Dispatch readiness
                            </h4>
                            {selectedRow.asset.dispatchability?.blockers
                                ?.length ? (
                                <ul className="space-y-1.5">
                                    {selectedRow.asset.dispatchability.blockers.map(
                                        (blocker) => (
                                            <li
                                                key={blocker.code}
                                                className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning-strong"
                                            >
                                                <AlertTriangle
                                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>
                                                    <strong className="font-semibold">
                                                        {blocker.label}:
                                                    </strong>{' '}
                                                    {blocker.detail}
                                                </span>
                                            </li>
                                        ),
                                    )}
                                </ul>
                            ) : (
                                <p className="text-xs text-success-strong">
                                    Cleared for dispatch — no open maintenance,
                                    inspection, or permit blocks.
                                </p>
                            )}
                        </div>
                    )}

                    {/* Commitments on chosen date */}
                    <div className="space-y-2 border-t border-divider pt-4">
                        <h4 className="text-xs font-bold text-ink-soft">
                            Commitments on {formatDeskDate(date)}
                        </h4>
                        {selectedRow.commitments.length === 0 ? (
                            <p className="text-xs text-ink-soft">
                                No dispatches assigned on this date.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {selectedRow.commitments.map((job) => (
                                    <li
                                        key={job.id}
                                        className="rounded-lg border border-line bg-surface-subtle/50 px-3 py-2 text-xs"
                                    >
                                        <Link
                                            className="font-semibold text-ink hover:underline"
                                            href={`/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: returnTo })}`}
                                        >
                                            {job.reference} · {job.site}
                                        </Link>
                                        <p className="mt-0.5 text-ink-soft">
                                            {job.scheduled_start &&
                                            job.scheduled_end
                                                ? formatWorkWindow(
                                                      job.scheduled_start,
                                                      job.scheduled_end,
                                                  )
                                                : 'Schedule incomplete'}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </aside>
            )}
        </>
    );
}
