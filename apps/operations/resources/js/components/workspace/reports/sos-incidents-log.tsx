import { Link } from '@inertiajs/react';
import { ArrowUpRight, Search, Siren } from 'lucide-react';
import { useState } from 'react';
import {
    SosHistoryDates,
    SosHistoryFailureNotice,
    SosHistoryLoading,
} from '@/components/sos/sos-history-controls';
import { sosRevision, useSosHistory } from '@/components/sos/use-sos-history';
import type {
    SosHistory,
    SosHistoryOutcome,
} from '@/components/sos/use-sos-history';
import { EmptyState, buttonVariants } from '@/components/ui';
import { ListPager } from '@/components/workspace/list-pager';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';
import { SosLogDetail, SosLogTable } from './sos-incidents-log.parts';

const OUTCOMES: ReadonlyArray<[SosHistoryOutcome, string]> = [
    ['all', 'All'],
    ['active', 'Active'],
    ['resolved', 'Resolved'],
    ['cancelled', 'False alarms'],
];

/**
 * Read-only SOS incident log inside Reports Hub (Penpot M09s).
 * Operational triage and live response stay in the SOS incidents workspace.
 */
export function SosIncidentsLog({
    activeIncidents = [],
    history = [],
}: {
    /** Both only tell the log when to ask the server again. */
    activeIncidents?: SosIncidentViewModel[];
    history?: SosIncidentViewModel[];
}) {
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const log = useSosHistory({
        includeOpen: true,
        revision: sosRevision(activeIncidents, history),
    });
    const selected = log.rows.find((item) => item.id === selectedId) ?? null;

    return (
        <div
            className={cn(
                'grid min-w-0 items-start gap-4',
                selected && 'lg:grid-cols-[minmax(0,1fr)_25rem]',
            )}
        >
            <section
                aria-label="SOS incident log"
                data-surface-card="true"
                className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
            >
                <SosLogToolbar log={log} />
                <SosLogBody
                    log={log}
                    selected={selected}
                    onSelect={setSelectedId}
                />
            </section>

            {selected && (
                <SosLogDetail
                    selected={selected}
                    onClose={() => setSelectedId(null)}
                />
            )}
        </div>
    );
}

function SosLogToolbar({ log }: { log: SosHistory }) {
    const { counts, filters } = log;

    return (
        <search className="flex flex-wrap items-end gap-2 border-b border-line bg-surface-subtle px-4 py-2.5 sm:px-5">
            <label className="relative w-full min-w-48 sm:w-80">
                <span className="sr-only">Search SOS incidents</span>
                <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                    aria-hidden="true"
                />
                <input
                    type="search"
                    maxLength={100}
                    value={filters.search}
                    onChange={(event) => log.setSearch(event.target.value)}
                    placeholder="Search reference, operator, job, unit or reason…"
                    className="min-h-11 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9"
                />
            </label>
            <SosHistoryDates history={log} />
            <div
                role="group"
                aria-label="Filter SOS log by outcome"
                className="flex flex-wrap items-center gap-1.5"
            >
                {OUTCOMES.map(([value, label]) => {
                    const pressed = filters.outcome === value;

                    return (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={pressed}
                            onClick={() => log.change({ outcome: value })}
                            className={cn(
                                'inline-flex min-h-11 items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9',
                                pressed
                                    ? 'border-ink bg-ink text-surface'
                                    : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                            )}
                        >
                            {counts ? `${label} (${counts[value]})` : label}
                        </button>
                    );
                })}
            </div>
            <Link
                href="/?view=sos"
                className={cn(
                    buttonVariants({ variant: 'secondary', size: 'sm' }),
                    'sm:ml-auto',
                )}
            >
                Open live SOS
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
        </search>
    );
}

function SosLogBody({
    log,
    selected,
    onSelect,
}: {
    log: SosHistory;
    selected: SosIncidentViewModel | null;
    onSelect: (id: string) => void;
}) {
    if (log.failure) {
        return (
            <SosHistoryFailureNotice
                failure={log.failure}
                onRetry={log.retry}
            />
        );
    }

    if (log.loading) {
        return <SosHistoryLoading />;
    }

    if (log.rows.length === 0) {
        return (
            <EmptyState
                compact
                icon={Siren}
                title={
                    log.filtered
                        ? 'No SOS matches these filters'
                        : 'No SOS incidents recorded'
                }
                message={
                    log.filtered
                        ? 'Adjust the search, days or outcome to see other incidents.'
                        : 'Emergency calls triggered in the field appear here for read-only audit review.'
                }
            />
        );
    }

    return (
        <>
            <SosLogTable
                incidents={log.rows}
                selected={selected}
                busy={log.pending}
                onSelect={onSelect}
            />
            <ListPager
                page={log.meta}
                shown={log.rows.length}
                noun={['incident', 'incidents']}
                label="SOS log pages"
                pending={log.pending}
                onPage={log.setPage}
            />
        </>
    );
}
