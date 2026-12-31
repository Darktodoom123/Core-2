import { router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { OperatorRosterViewModel } from '@/types/workspace-dispatch';
import { OpenJobsDialog } from './open-jobs-dialog';
import { OperatorPanel, useOperatorPanelMode } from './operator-panel';
import { openPersonHref, readOpenPerson } from './roster-query';
import { RosterTable } from './roster-table';
import { RosterToolbar } from './roster-toolbar';
import { useOperatorRoster } from './use-operator-roster';
import type { OperatorRosterState } from './use-operator-roster';

/** Assign › Operators: the server's roster for one day, with a person's details. */
export function OperatorRoster({
    operators,
    canViewReports,
}: {
    /** Undefined while loading, null without permission. */
    operators: OperatorRosterViewModel | null | undefined;
    canViewReports: boolean;
}) {
    const returnTo = usePage().url;
    const state = useOperatorRoster(operators);
    const mode = useOperatorPanelMode();
    const [selectedId, setSelectedId] = useState(() =>
        readOpenPerson(returnTo),
    );
    const [isDismissed, setIsDismissed] = useState(false);
    const [opener, setOpener] = useState<HTMLElement | null>(null);
    const [assigning, setAssigning] = useState<{
        id: number;
        name: string;
        opener: HTMLElement;
    } | null>(null);
    // Otherwise the rest of the list stands between the person and their details.
    const [focusPanel, setFocusPanel] = useState(false);
    const layoutRef = useRef<HTMLDivElement>(null);
    /** This page added the step that Back would undo. */
    const hasPushed = useRef(false);

    useEffect(() => {
        if (focusPanel && selectedId !== null) {
            layoutRef.current
                ?.querySelector<HTMLElement>('[data-detail-mode="docked"] h2')
                ?.focus();
        }
    }, [focusPanel, selectedId]);

    const { roster } = state;

    if (operators === null) {
        return (
            <p className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-soft">
                You do not have permission to view the operator list.
            </p>
        );
    }

    const rows = roster?.data ?? [];
    const picked = rows.find((row) => row.id === selectedId) ?? null;
    // Beside the list the first person shows at once; over it, only a chosen one.
    const selected =
        picked ??
        (mode === 'docked' && !isDismissed ? (rows[0] ?? null) : null);

    return (
        <section
            id="dispatch-resources"
            aria-labelledby="dispatch-resources-heading"
            aria-busy={state.pending}
            className="space-y-4"
        >
            <h2 id="dispatch-resources-heading" className="sr-only">
                Operators
            </h2>
            <div
                ref={layoutRef}
                className={cn(
                    'grid min-w-0 items-start gap-4',
                    selected &&
                        mode === 'docked' &&
                        'xl:grid-cols-[minmax(0,1fr)_400px]',
                )}
            >
                <div
                    data-surface-card="true"
                    className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
                >
                    <RosterToolbar state={state} />
                    {state.failed && (
                        <div className="p-3">
                            <InlineNotice
                                tone="warning"
                                role="alert"
                                title="The operator list could not be updated"
                                action={
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={state.retry}
                                    >
                                        Try again
                                    </Button>
                                }
                            >
                                {roster
                                    ? 'The last list is still shown.'
                                    : 'Check the connection and try again.'}
                            </InlineNotice>
                        </div>
                    )}
                    {!roster ? (
                        !state.failed && (
                            <p
                                role="status"
                                className="p-6 text-sm text-ink-soft"
                            >
                                Loading operators…
                            </p>
                        )
                    ) : (
                        <>
                            {rows.length === 0 ? (
                                <EmptyRoster state={state} />
                            ) : (
                                <RosterTable
                                    roster={roster}
                                    selectedId={selected?.id ?? null}
                                    returnTo={returnTo}
                                    onSelect={(id, element, byKeyboard) => {
                                        setFocusPanel(
                                            byKeyboard && mode === 'docked',
                                        );
                                        setOpener(element);
                                        setSelectedId(id);
                                        setIsDismissed(false);

                                        // Over the list it is a page of its own to Back.
                                        if (mode !== 'docked') {
                                            hasPushed.current = true;
                                            router.push({
                                                url: openPersonHref(
                                                    id,
                                                    window.location.href,
                                                ),
                                                preserveState: true,
                                                preserveScroll: true,
                                            });
                                        }
                                    }}
                                />
                            )}
                            <RosterFooter state={state} />
                        </>
                    )}
                </div>

                {selected && roster && (
                    <OperatorPanel
                        key={selected.id}
                        operator={selected}
                        mode={mode}
                        date={roster.meta.date}
                        isToday={roster.meta.is_today}
                        returnTo={returnTo}
                        canViewReports={canViewReports}
                        returnFocusTo={opener}
                        onClose={() => {
                            setSelectedId(null);
                            setIsDismissed(true);

                            if (readOpenPerson(returnTo) === null) {
                                return;
                            }

                            if (hasPushed.current) {
                                hasPushed.current = false;
                                window.history.back();
                            } else {
                                router.replace({
                                    url: openPersonHref(
                                        null,
                                        window.location.href,
                                    ),
                                    preserveState: true,
                                    preserveScroll: true,
                                });
                            }
                        }}
                        onAssign={(element) =>
                            setAssigning({
                                id: selected.id,
                                name: selected.name,
                                opener: element,
                            })
                        }
                    />
                )}
            </div>

            {assigning && (
                <OpenJobsDialog
                    operator={assigning}
                    returnTo={returnTo}
                    returnFocusTo={assigning.opener}
                    onClose={() => setAssigning(null)}
                />
            )}
        </section>
    );
}

function EmptyRoster({ state }: { state: OperatorRosterState }) {
    if (state.roster?.meta.roster_total === 0) {
        return (
            <p className="p-6 text-sm text-ink-soft">
                No operators yet. A System Administrator adds operator accounts.
            </p>
        );
    }

    return (
        <div className="space-y-2 p-6">
            <p className="text-sm text-ink-soft">
                No operator matches this search or filter.
            </p>
            <Button size="sm" variant="secondary" onClick={state.clear}>
                Clear filters
            </Button>
        </div>
    );
}

function countLine({ meta }: OperatorRosterViewModel): string {
    const isFiltered = meta.search !== null || meta.state !== null;
    const noun = meta.roster_total === 1 ? 'operator' : 'operators';

    if (meta.last_page > 1) {
        const range = `${meta.from}–${meta.to} of ${meta.total}`;

        return isFiltered
            ? `${range} matching · ${meta.roster_total} ${noun} in all`
            : `${range} ${noun}`;
    }

    return isFiltered
        ? `${meta.total} of ${meta.roster_total} ${noun}`
        : `${meta.roster_total} ${noun}`;
}

function RosterFooter({ state }: { state: OperatorRosterState }) {
    const roster = state.roster as OperatorRosterViewModel;
    const { current_page: page, last_page: last } = roster.meta;
    // Not `disabled` while loading: that would throw keyboard focus off the button.
    const turnTo = (next: number) => {
        if (!state.pending) {
            state.setPage(next);
        }
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider px-4 py-3 text-xs text-ink-soft">
            <p role="status" className="tabular-nums">
                <span>{countLine(roster)}</span>
                {state.pending && <span> · Refreshing…</span>}
            </p>
            {last > 1 && (
                <nav
                    aria-label="Operator pages"
                    className="flex items-center gap-2"
                >
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={page <= 1}
                        aria-disabled={state.pending}
                        onClick={() => turnTo(page - 1)}
                    >
                        Previous page
                    </Button>
                    <span className="tabular-nums">
                        Page {page} of {last}
                    </span>
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={page >= last}
                        aria-disabled={state.pending}
                        onClick={() => turnTo(page + 1)}
                    >
                        Next page
                    </Button>
                </nav>
            )}
            <p className="w-full">
                Credentials and availability are updated by a System
                Administrator.
            </p>
        </div>
    );
}
