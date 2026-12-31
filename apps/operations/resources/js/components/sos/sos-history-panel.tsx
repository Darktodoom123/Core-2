import { History, List, Map as MapIcon, MapPin, Search } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Button, StatusBadge } from '@/components/ui';
import { SectionCard, SegmentedTabs } from '@/components/ui/surface';
import { MapErrorBoundary } from '@/components/workspace/fleet/map-error-boundary';
import { ListPager } from '@/components/workspace/list-pager';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';
import {
    formatSosReference,
    formatSosTimestamp,
    getMappedSosHistoryIncidents,
    getSosHistoryCoordinateStatus,
    humanizeSosValue,
} from './sos-helpers';
import {
    SosHistoryDates,
    SosHistoryFailureNotice,
    SosHistoryLoading,
} from './sos-history-controls';
import { SosIncidentDetail } from './sos-incident-detail';
import type { SosHistory, SosHistoryOutcome } from './use-sos-history';

const SosHistoryMap = lazy(() =>
    import('./sos-history-map').then((module) => ({
        default: module.SosHistoryMap,
    })),
);

type ViewMode = 'list' | 'map';

interface SosHistoryPanelProps {
    history: SosHistory;
    /** The closed incident a link asked for, also when it is not on this page. */
    linked: SosIncidentViewModel | null;
}

export function SosHistoryPanel({ history, linked }: SosHistoryPanelProps) {
    const [selectedId, setSelectedId] = useState<string | null>(
        linked?.id ?? null,
    );
    const [viewMode, setViewMode] = useState<ViewMode>('list');
    const { rows } = history;
    const onPage = rows.find((incident) => incident.id === selectedId);
    const offPage =
        !history.filtered && history.page === 1 && linked?.id === selectedId
            ? linked
            : null;
    const selected = onPage ?? offPage ?? rows[0] ?? null;

    return (
        <>
            <SosHistoryToolbar
                history={history}
                viewMode={viewMode}
                onViewMode={setViewMode}
            />
            {history.loading || history.failure || rows.length === 0 ? (
                <>
                    <SosHistoryState history={history} />
                    {offPage && (history.loading || history.failure) && (
                        <SosIncidentDetail incident={offPage} />
                    )}
                </>
            ) : (
                <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(16rem,0.42fr)_minmax(0,1fr)] lg:items-start">
                    <SosHistoryList
                        history={history}
                        selectedId={selected?.id ?? null}
                        onSelect={setSelectedId}
                    />
                    <div className="min-w-0 space-y-4">
                        {viewMode === 'map' && (
                            <SosHistoryMapCard
                                rows={rows}
                                selectedId={selected?.id ?? null}
                                onSelect={setSelectedId}
                            />
                        )}
                        <SosIncidentDetail
                            incident={selected}
                            hideLocationMap={viewMode === 'map'}
                        />
                    </div>
                </div>
            )}
        </>
    );
}

function SosHistoryToolbar({
    history,
    viewMode,
    onViewMode,
}: {
    history: SosHistory;
    viewMode: ViewMode;
    onViewMode: (mode: ViewMode) => void;
}) {
    const { counts, filters } = history;

    return (
        <search className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <SegmentedTabs<SosHistoryOutcome>
                    label="Filter past SOS incidents by outcome"
                    mode="group"
                    value={filters.outcome}
                    onChange={(outcome) => history.change({ outcome })}
                    options={[
                        { value: 'all', label: 'All', count: counts?.all },
                        {
                            value: 'resolved',
                            label: 'Resolved',
                            count: counts?.resolved,
                        },
                        {
                            value: 'cancelled',
                            label: 'False alarms',
                            count: counts?.cancelled,
                        },
                    ]}
                />
                <SegmentedTabs<ViewMode>
                    label="History view mode"
                    mode="group"
                    value={viewMode}
                    onChange={onViewMode}
                    options={[
                        { value: 'list', label: 'List', icon: List },
                        { value: 'map', label: 'Map', icon: MapIcon },
                    ]}
                />
            </div>
            <div className="flex flex-wrap items-end gap-2">
                <div className="relative w-full sm:w-80">
                    <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        aria-label="Search past SOS incidents"
                        maxLength={100}
                        value={filters.search}
                        onChange={(event) =>
                            history.setSearch(event.target.value)
                        }
                        placeholder="Search reference, operator, job, unit or reason…"
                        className="min-h-11 w-full rounded-lg border border-border-control bg-surface py-1.5 pr-3 pl-9 text-xs text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                    />
                </div>
                <SosHistoryDates history={history} />
            </div>
        </search>
    );
}

/** Loading, failed or empty, in place of the list. */
function SosHistoryState({ history }: { history: SosHistory }) {
    if (history.failure) {
        return (
            <SectionCard>
                <SosHistoryFailureNotice
                    failure={history.failure}
                    onRetry={history.retry}
                />
            </SectionCard>
        );
    }

    if (history.loading) {
        return (
            <SectionCard>
                <SosHistoryLoading />
            </SectionCard>
        );
    }

    return (
        <SectionCard className="flex flex-col items-center justify-center p-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-subtle text-ink-soft">
                <History className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-ink">
                {history.filtered
                    ? 'No SOS matches these filters'
                    : 'No past SOS incidents recorded'}
            </h3>
            {history.filtered ? (
                <Button
                    variant="secondary"
                    size="sm"
                    className="mt-4"
                    onClick={history.reset}
                >
                    Reset filters
                </Button>
            ) : (
                <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-soft">
                    Resolved emergencies and cancelled false alarms appear here
                    for operational and safety review.
                </p>
            )}
        </SectionCard>
    );
}

function SosHistoryList({
    history,
    selectedId,
    onSelect,
}: {
    history: SosHistory;
    selectedId: string | null;
    onSelect: (id: string) => void;
}) {
    return (
        <SectionCard className="min-w-0 lg:sticky lg:top-4">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h3 className="font-semibold text-ink">Past incidents</h3>
                <History className="h-5 w-5 text-ink-soft" aria-hidden="true" />
            </div>
            <ul
                className="[scrollbar-gutter:stable] divide-y divide-line overscroll-contain lg:max-h-[38rem] lg:overflow-y-auto"
                aria-label="Past SOS incidents"
                aria-busy={history.pending || undefined}
            >
                {history.rows.map((incident) => (
                    <SosHistoryRow
                        key={incident.id}
                        incident={incident}
                        selected={incident.id === selectedId}
                        onSelect={onSelect}
                    />
                ))}
            </ul>
            <ListPager
                page={history.meta}
                shown={history.rows.length}
                noun={['incident', 'incidents']}
                label="Past SOS incident pages"
                pending={history.pending}
                onPage={history.setPage}
            />
        </SectionCard>
    );
}

function SosHistoryRow({
    incident,
    selected,
    onSelect,
}: {
    incident: SosIncidentViewModel;
    selected: boolean;
    onSelect: (id: string) => void;
}) {
    const outcome =
        incident.status.value === 'resolved'
            ? (incident.resolution_code_label ??
              (incident.resolution_code
                  ? humanizeSosValue(incident.resolution_code)
                  : 'Resolved'))
            : 'False alarm';
    // Newest closure first, so the row names that time and not the alert's.
    const closedAt = incident.resolved_at ?? incident.cancelled_at;

    return (
        <li>
            <button
                type="button"
                className={cn(
                    'min-h-11 w-full px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset',
                    selected
                        ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                        : 'hover:bg-surface-subtle',
                )}
                onClick={() => onSelect(incident.id)}
                aria-pressed={selected}
            >
                <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold text-ink">
                        {incident.worker.name}
                    </span>
                    <StatusBadge status={incident.status.label} />
                </div>
                <p className="mt-1 truncate text-sm text-ink-soft">
                    {formatSosReference(incident)} ·{' '}
                    {humanizeSosValue(incident.category.value)}
                    {incident.dispatch
                        ? ` · ${incident.dispatch.reference}`
                        : ''}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-soft">
                    <span className="font-medium text-ink">{outcome}</span>
                    <span>
                        {closedAt
                            ? `Closed ${formatSosTimestamp(closedAt)}`
                            : `Received ${formatSosTimestamp(incident.received_at)}`}
                    </span>
                    <CoordinateMark incident={incident} />
                </div>
            </button>
        </li>
    );
}

function CoordinateMark({ incident }: { incident: SosIncidentViewModel }) {
    const status = getSosHistoryCoordinateStatus(incident);

    if (status === 'pinned') {
        return (
            <span className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-soft ring-1 ring-line">
                <MapPin className="h-3 w-3" aria-hidden="true" />
                Pinned
            </span>
        );
    }

    return (
        <span className="inline-flex items-center rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-ink-soft">
            {status === 'pruned' ? 'GPS pruned (30d)' : 'No GPS'}
        </span>
    );
}

/** Pins for the rows of the page on screen, not for the whole history. */
function SosHistoryMapCard({
    rows,
    selectedId,
    onSelect,
}: {
    rows: SosIncidentViewModel[];
    selectedId: string | null;
    onSelect: (id: string) => void;
}) {
    const mapped = getMappedSosHistoryIncidents(rows).length;
    const unmapped = rows.length - mapped;

    return (
        <SectionCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                <div>
                    <h3 className="font-semibold text-ink">
                        SOS trigger locations
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        {mapped} of {rows.length} incidents on this page pinned
                        on map
                    </p>
                </div>
                {unmapped > 0 && (
                    <p className="text-xs text-ink-soft">
                        {unmapped} without GPS or pruned after 30 days
                        (BR-SOS-008)
                    </p>
                )}
            </div>
            <div className="p-3 sm:p-4">
                <MapErrorBoundary
                    compact
                    fallbackTitle="SOS history map unavailable"
                    fallbackMessage="The trigger history map could not be displayed. Closure details and retained coordinates remain accessible below."
                >
                    <Suspense
                        fallback={
                            <div
                                className="flex h-[340px] items-center justify-center rounded-xl border border-line bg-surface-subtle text-sm text-ink-soft md:h-[400px]"
                                role="status"
                            >
                                Loading SOS history map…
                            </div>
                        }
                    >
                        <SosHistoryMap
                            incidents={rows}
                            selectedIncidentId={selectedId}
                            onSelectIncident={onSelect}
                        />
                    </Suspense>
                </MapErrorBoundary>
            </div>
        </SectionCard>
    );
}
