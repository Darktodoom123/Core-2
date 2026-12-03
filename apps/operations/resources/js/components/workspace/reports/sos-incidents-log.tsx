import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    Search,
    ShieldCheck,
    Siren,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DetailPanel, EmptyState, buttonVariants } from '@/components/ui';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';

type SosLogFilter = 'all' | 'active' | 'resolved' | 'cancelled';

function outcomeState(incident: SosIncidentViewModel): SosLogFilter {
    if (incident.status.value === 'resolved' || incident.resolved_at) {
        return 'resolved';
    }

    if (incident.status.value === 'cancelled' || incident.cancelled_at) {
        return 'cancelled';
    }

    return 'active';
}

function locationLine(incident: SosIncidentViewModel): string {
    if (incident.location?.place?.primary) {
        return incident.location.place.primary;
    }

    if (incident.location?.context) {
        return incident.location.context;
    }

    if (incident.dispatch?.site) {
        return incident.dispatch.site;
    }

    if (incident.location_pruned_at) {
        return 'GPS pruned (30d retention)';
    }

    return 'Location not recorded';
}

/**
 * Read-only SOS incident log inside Reports Hub (Penpot M09s).
 * Operational triage and live response stay in the SOS incidents workspace.
 */
export function SosIncidentsLog({
    activeIncidents = [],
    history = [],
}: {
    activeIncidents?: SosIncidentViewModel[];
    history?: SosIncidentViewModel[];
}) {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<SosLogFilter>('all');
    const [selectedId, setSelectedId] = useState<string | null>(null);

    const allIncidents = useMemo(() => {
        const byId = new Map<string, SosIncidentViewModel>();

        for (const item of [...activeIncidents, ...history]) {
            byId.set(item.id, item);
        }

        return Array.from(byId.values()).sort((a, b) =>
            b.received_at.localeCompare(a.received_at),
        );
    }, [activeIncidents, history]);

    const counts = useMemo(() => {
        let active = 0;
        let resolved = 0;
        let cancelled = 0;

        for (const item of allIncidents) {
            const state = outcomeState(item);

            if (state === 'active') {
                active += 1;
            } else if (state === 'resolved') {
                resolved += 1;
            } else {
                cancelled += 1;
            }
        }

        return { all: allIncidents.length, active, resolved, cancelled };
    }, [allIncidents]);

    const filteredIncidents = useMemo(() => {
        const q = search.trim().toLowerCase();

        return allIncidents.filter((incident) => {
            if (filter !== 'all' && outcomeState(incident) !== filter) {
                return false;
            }

            if (!q) {
                return true;
            }

            const haystack = [
                incident.id,
                incident.worker.name,
                incident.asset?.code,
                incident.asset?.name,
                incident.dispatch?.reference,
                incident.dispatch?.site,
                incident.category.label,
                incident.note,
                incident.resolution_notes,
                incident.cancellation_reason,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            return haystack.includes(q);
        });
    }, [allIncidents, filter, search]);

    const selected =
        filteredIncidents.find((item) => item.id === selectedId) ?? null;

    const filterButtons: Array<{ value: SosLogFilter; label: string }> = [
        { value: 'all', label: `All (${counts.all})` },
        { value: 'active', label: `Active (${counts.active})` },
        { value: 'resolved', label: `Resolved (${counts.resolved})` },
        { value: 'cancelled', label: `False alarms (${counts.cancelled})` },
    ];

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
                <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-2.5 sm:px-5">
                    <label className="relative min-w-48 flex-1 sm:max-w-72">
                        <span className="sr-only">Search SOS incidents</span>
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search operator, unit, site, or note…"
                            className="h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                    </label>
                    <div
                        role="group"
                        aria-label="Filter SOS log by outcome"
                        className="flex flex-wrap items-center gap-1.5"
                    >
                        {filterButtons.map((btn) => {
                            const pressed = filter === btn.value;

                            return (
                                <button
                                    key={btn.value}
                                    type="button"
                                    aria-pressed={pressed}
                                    onClick={() => setFilter(btn.value)}
                                    className={cn(
                                        'inline-flex min-h-9 items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                        pressed
                                            ? 'border-ink bg-ink text-surface'
                                            : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                                    )}
                                >
                                    {btn.label}
                                </button>
                            );
                        })}
                    </div>
                    <Link
                        href="/?view=sos"
                        className={cn(
                            buttonVariants({
                                variant: 'secondary',
                                size: 'sm',
                            }),
                            'sm:ml-auto',
                        )}
                    >
                        Open live SOS
                        <ArrowUpRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </Link>
                </div>

                {filteredIncidents.length === 0 ? (
                    <EmptyState
                        compact
                        icon={Siren}
                        title={
                            allIncidents.length === 0
                                ? 'No SOS incidents recorded'
                                : 'No SOS incidents match these filters'
                        }
                        message={
                            allIncidents.length === 0
                                ? 'Emergency calls triggered in the field appear here for read-only audit review.'
                                : 'Adjust the search or outcome filter to see other incidents.'
                        }
                    />
                ) : (
                    <Table
                        density="compact"
                        stack
                        containerClassName="rounded-none border-0"
                    >
                        <TableHeader>
                            <TableRow hoverable={false}>
                                <TableHead className="pl-4 sm:pl-5">
                                    State
                                </TableHead>
                                <TableHead>Triggered</TableHead>
                                <TableHead>Operator &amp; unit</TableHead>
                                {!selected && (
                                    <TableHead>Category &amp; site</TableHead>
                                )}
                                <TableHead>Outcome</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredIncidents.map((incident) => {
                                const state = outcomeState(incident);
                                const isSelected = incident.id === selected?.id;

                                return (
                                    <TableRow
                                        key={incident.id}
                                        selected={isSelected}
                                        className="cursor-pointer align-top"
                                        onClick={() =>
                                            setSelectedId(incident.id)
                                        }
                                    >
                                        <TableCell
                                            label="State"
                                            className="pl-4 sm:pl-5"
                                        >
                                            {state === 'active' ? (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                                                    <AlertTriangle
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                    />
                                                    {incident.status.label}
                                                </span>
                                            ) : state === 'resolved' ? (
                                                <span className="text-xs font-medium text-ink">
                                                    Resolved
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center rounded-full bg-pill-neutral px-2 py-0.5 text-xs font-medium text-ink-soft">
                                                    False alarm
                                                </span>
                                            )}
                                        </TableCell>
                                        <TableCell
                                            label="Triggered"
                                            className="text-xs whitespace-nowrap text-ink tabular-nums"
                                        >
                                            <button
                                                type="button"
                                                aria-current={
                                                    isSelected
                                                        ? 'true'
                                                        : undefined
                                                }
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedId(incident.id);
                                                }}
                                                className="block min-h-9 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-focus-ring"
                                            >
                                                <span className="block font-medium text-ink">
                                                    {formatDateTime(
                                                        incident.received_at,
                                                        'Time not recorded',
                                                    )}
                                                </span>
                                                <span className="block font-mono text-[11px] text-ink-soft">
                                                    {incident.reference ??
                                                        incident.id.slice(0, 8)}
                                                </span>
                                            </button>
                                        </TableCell>
                                        <TableCell
                                            label="Operator & unit"
                                            className="text-sm"
                                        >
                                            <span className="block font-semibold text-ink">
                                                {incident.worker.name}
                                            </span>
                                            <span className="block text-xs text-ink-soft">
                                                {incident.asset?.code ??
                                                    'No unit linked'}
                                                {incident.dispatch?.reference
                                                    ? ` · ${incident.dispatch.reference}`
                                                    : ''}
                                            </span>
                                        </TableCell>
                                        {!selected && (
                                            <TableCell
                                                label="Category & site"
                                                className="text-xs"
                                            >
                                                <span className="block font-medium text-ink">
                                                    {humanize(
                                                        incident.category.value,
                                                    )}
                                                </span>
                                                <span className="block text-ink-soft">
                                                    {locationLine(incident)}
                                                </span>
                                            </TableCell>
                                        )}
                                        <TableCell
                                            label="Outcome"
                                            className="text-xs text-ink-soft"
                                        >
                                            {state === 'resolved'
                                                ? (incident.resolution_code_label ??
                                                  (incident.resolution_code
                                                      ? humanize(
                                                            incident.resolution_code,
                                                        )
                                                      : 'Resolved'))
                                                : state === 'cancelled'
                                                  ? 'Cancelled'
                                                  : incident.acknowledged_by
                                                    ? `Owned by ${incident.acknowledged_by.name}`
                                                    : 'Awaiting acknowledgement'}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </section>

            {selected && (
                <DetailPanel
                    mode="docked"
                    aria-label="SOS incident record details"
                    referenceId={
                        selected.reference ?? `SOS ${selected.id.slice(0, 8)}`
                    }
                    title={selected.worker.name}
                    closeLabel="Close SOS record details"
                    onClose={() => setSelectedId(null)}
                    className="lg:w-full"
                >
                    <div className="space-y-4 text-sm">
                        <dl className="space-y-2 text-xs">
                            <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                                <dt className="text-ink-soft">Category</dt>
                                <dd className="font-medium text-ink">
                                    {humanize(selected.category.value)}
                                </dd>
                            </div>
                            <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                                <dt className="text-ink-soft">Received</dt>
                                <dd className="text-ink tabular-nums">
                                    {formatDateTime(
                                        selected.received_at,
                                        'Not recorded',
                                    )}
                                </dd>
                            </div>
                            <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                                <dt className="text-ink-soft">Unit</dt>
                                <dd className="text-ink">
                                    {selected.asset
                                        ? `${selected.asset.code} · ${selected.asset.name}`
                                        : 'None linked'}
                                </dd>
                            </div>
                            <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                                <dt className="text-ink-soft">Location</dt>
                                <dd className="text-ink">
                                    {locationLine(selected)}
                                </dd>
                            </div>
                            {selected.acknowledged_by && (
                                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                                    <dt className="text-ink-soft">
                                        Acknowledged
                                    </dt>
                                    <dd className="text-ink">
                                        {selected.acknowledged_by.name}
                                        {selected.acknowledged_at
                                            ? ` · ${formatDateTime(selected.acknowledged_at)}`
                                            : ''}
                                    </dd>
                                </div>
                            )}
                            {selected.resolved_at && (
                                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                                    <dt className="text-ink-soft">Resolved</dt>
                                    <dd className="inline-flex items-center gap-1 text-ink">
                                        <ShieldCheck
                                            className="h-3.5 w-3.5 shrink-0 text-success-strong"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {selected.resolved_by?.name ??
                                                'Responder'}{' '}
                                            ·{' '}
                                            {formatDateTime(
                                                selected.resolved_at,
                                            )}
                                        </span>
                                    </dd>
                                </div>
                            )}
                        </dl>

                        {selected.note && (
                            <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                                <p className="font-semibold text-ink-soft">
                                    Field note
                                </p>
                                <p className="mt-1 whitespace-pre-wrap text-ink">
                                    {selected.note}
                                </p>
                            </div>
                        )}

                        {selected.resolution_notes && (
                            <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                                <p className="font-semibold text-ink-soft">
                                    Closure notes
                                </p>
                                <p className="mt-1 whitespace-pre-wrap text-ink">
                                    {selected.resolution_notes}
                                </p>
                            </div>
                        )}

                        {selected.cancellation_reason && (
                            <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                                <p className="font-semibold text-ink-soft">
                                    False alarm reason
                                </p>
                                <p className="mt-1 whitespace-pre-wrap text-ink">
                                    {selected.cancellation_reason}
                                </p>
                            </div>
                        )}

                        <div className="border-t border-line pt-3">
                            <Link
                                href={`/?view=sos&sos_incident=${encodeURIComponent(selected.id)}`}
                                className={buttonVariants({
                                    variant: 'secondary',
                                    size: 'sm',
                                    className: 'w-full',
                                })}
                            >
                                Open full SOS record
                                <ArrowUpRight
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                            </Link>
                        </div>
                    </div>
                </DetailPanel>
            )}
        </div>
    );
}
