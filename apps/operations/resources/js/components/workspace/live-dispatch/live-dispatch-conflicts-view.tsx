import { cn } from '@/lib/utils';
import { ConflictReviewList } from './conflict-review';
import {
    ATTENTION_FILTERS,
    conflictFilterLabels,
} from './live-dispatch-helpers';
import type { LiveDispatchWorkspaceState } from './use-live-dispatch-workspace';

export function LiveDispatchConflictsView({
    state,
}: {
    state: LiveDispatchWorkspaceState;
}) {
    const {
        returnTo,
        setSelectedJobId,
        viewMode,
        setViewMode,
        conflictFilter,
        setConflictFilter,
        conflictTabRefs,
        derivedConflicts,
        conflictCounts,
    } = state;

    return (
        <>
            {/* VIEW MODE: CONFLICTS */}
            {viewMode === 'conflicts' && (
                <section
                    className="min-w-0 p-4 md:p-6"
                    aria-label="Operational attention section"
                >
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-lg font-semibold tracking-[-0.02em]">
                                    Operational attention
                                </h2>
                                <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold tracking-normal text-ink normal-case">
                                    {derivedConflicts.length}{' '}
                                    {derivedConflicts.length === 1
                                        ? 'active item'
                                        : 'active items'}
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                A prioritized queue of blockers, approvals,
                                rejected responses, and assignment gaps.
                            </p>
                        </div>

                        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-soft">
                            <span
                                className={cn(
                                    'h-2 w-2 rounded-full',
                                    derivedConflicts.some(
                                        (conflict) =>
                                            conflict.severity === 'danger',
                                    )
                                        ? 'bg-danger'
                                        : derivedConflicts.some(
                                                (conflict) =>
                                                    conflict.severity ===
                                                    'warning',
                                            )
                                          ? 'bg-warning'
                                          : 'bg-info',
                                )}
                                aria-hidden="true"
                            />
                            <span>
                                {derivedConflicts.some(
                                    (conflict) =>
                                        conflict.severity === 'danger',
                                )
                                    ? 'Resolve blocking items before activation'
                                    : derivedConflicts.length > 0
                                      ? 'Review the next operational decision'
                                      : 'No action required'}
                            </span>
                        </div>
                    </div>

                    <div
                        className="mb-5 flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
                        role="tablist"
                        aria-label="Operational attention filters"
                    >
                        {ATTENTION_FILTERS.map((filter) => (
                            <button
                                key={filter}
                                type="button"
                                id={`conflict-tab-${filter}`}
                                role="tab"
                                aria-selected={conflictFilter === filter}
                                tabIndex={conflictFilter === filter ? 0 : -1}
                                aria-controls="conflict-results"
                                ref={(element) => {
                                    conflictTabRefs.current[filter] =
                                        element ?? undefined;
                                }}
                                onKeyDown={(event) => {
                                    if (
                                        ![
                                            'ArrowRight',
                                            'ArrowDown',
                                            'ArrowLeft',
                                            'ArrowUp',
                                            'Home',
                                            'End',
                                        ].includes(event.key)
                                    ) {
                                        return;
                                    }

                                    event.preventDefault();
                                    const filters = ATTENTION_FILTERS;
                                    const currentIndex =
                                        filters.indexOf(filter);
                                    const nextIndex =
                                        event.key === 'Home'
                                            ? 0
                                            : event.key === 'End'
                                              ? filters.length - 1
                                              : (currentIndex +
                                                    (event.key ===
                                                        'ArrowLeft' ||
                                                    event.key === 'ArrowUp'
                                                        ? -1
                                                        : 1) +
                                                    filters.length) %
                                                filters.length;
                                    const next = filters[nextIndex];
                                    setConflictFilter(next);
                                    requestAnimationFrame(() =>
                                        conflictTabRefs.current[next]?.focus(),
                                    );
                                }}
                                onClick={() => setConflictFilter(filter)}
                                className={cn(
                                    'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-3 py-1 text-xs font-medium transition-colors',
                                    conflictFilter === filter
                                        ? 'bg-brand-soft font-semibold text-brand-strong'
                                        : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                <span>{conflictFilterLabels[filter]}</span>
                                <span
                                    className={cn(
                                        'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold',
                                        conflictFilter === filter
                                            ? 'bg-brand text-brand-contrast'
                                            : 'bg-surface-subtle text-ink-soft',
                                    )}
                                >
                                    {conflictCounts[filter]}
                                </span>
                            </button>
                        ))}
                    </div>

                    <div
                        className="sr-only"
                        aria-live="polite"
                        aria-atomic="true"
                        aria-label="Operational attention status"
                    >
                        {conflictCounts.all} operational attention{' '}
                        {conflictCounts.all === 1 ? 'item' : 'items'};{' '}
                        {conflictCounts[conflictFilter]} shown.
                    </div>

                    <ConflictReviewList
                        conflicts={derivedConflicts}
                        filter={conflictFilter}
                        returnTo={returnTo}
                        onOpenDispatch={(jobId) => {
                            setSelectedJobId(jobId);
                            setViewMode('list');
                        }}
                    />
                </section>
            )}
        </>
    );
}
