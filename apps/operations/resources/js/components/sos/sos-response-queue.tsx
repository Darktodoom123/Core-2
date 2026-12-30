import {
    History,
    List,
    Map as MapIcon,
    MapPin,
    RefreshCw,
    Search,
    ShieldCheck,
    Siren,
} from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Button, StatusBadge } from '@/components/ui';
import {
    ContextBand,
    SectionCard,
    SegmentedTabs,
} from '@/components/ui/surface';
import { MapErrorBoundary } from '@/components/workspace/fleet/map-error-boundary';
import { cn } from '@/lib/utils';
import type {
    PlaceViewModel,
    SosEscalationContactSummary,
    SosIncidentViewModel,
} from '@/types/workspace';
import { useSosNow } from './sos-clock';
import {
    formatSosAge,
    formatSosReference,
    formatSosTimestamp,
    getMappedSosHistoryIncidents,
    getSosHistoryCoordinateStatus,
    humanizeSosValue,
} from './sos-helpers';
import { SosIncidentDetail } from './sos-incident-detail';
import { PressedAgain } from './sos-incident-detail.parts';
import { useSosPlaceName } from './use-sos-place-name';

const SosHistoryMap = lazy(() =>
    import('./sos-history-map').then((module) => ({
        default: module.SosHistoryMap,
    })),
);

type SosQueueTab = 'active' | 'history';
type SosHistoryFilter = 'all' | 'resolved' | 'cancelled';
type SosHistoryViewMode = 'list' | 'map';

interface SosResponseQueueProps {
    incidents: SosIncidentViewModel[];
    history?: SosIncidentViewModel[];
    escalationContacts?: SosEscalationContactSummary[];
    historyLoading?: boolean;
    initialTab?: SosQueueTab;
    refreshing?: boolean;
    onRefresh?: () => void;
}

/** The incident a notification or link asked for (?sos_incident=), if any. */
function requestedIncidentId(): string | null {
    if (typeof window === 'undefined') {
        return null;
    }

    const value = new URLSearchParams(window.location.search).get(
        'sos_incident',
    );

    return value && value.trim() !== '' ? value.trim() : null;
}

export function SosResponseQueue({
    incidents,
    history = [],
    escalationContacts,
    historyLoading = false,
    initialTab = 'active',
    refreshing = false,
    onRefresh,
}: SosResponseQueueProps) {
    const [requestedId] = useState(requestedIncidentId);
    const requestedIsActive =
        requestedId !== null &&
        incidents.some((incident) => incident.id === requestedId);
    const [activeTab, setActiveTab] = useState<SosQueueTab>(
        requestedId !== null && !requestedIsActive ? 'history' : initialTab,
    );
    const [selectedActiveId, setSelectedActiveId] = useState<string | null>(
        requestedIsActive ? requestedId : (incidents[0]?.id ?? null),
    );
    const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(
        requestedId !== null && !requestedIsActive
            ? requestedId
            : (history[0]?.id ?? null),
    );
    const [historyFilter, setHistoryFilter] = useState<SosHistoryFilter>('all');
    const [historyQuery, setHistoryQuery] = useState('');
    const [historyViewMode, setHistoryViewMode] =
        useState<SosHistoryViewMode>('list');

    const now = useSosNow({ serverNow: incidents[0]?.server_now });

    const effectiveActiveId =
        selectedActiveId &&
        incidents.some((incident) => incident.id === selectedActiveId)
            ? selectedActiveId
            : (incidents[0]?.id ?? null);
    const selectedActiveIncident =
        incidents.find((incident) => incident.id === effectiveActiveId) ?? null;

    const filteredHistory = useMemo(() => {
        const query = historyQuery.trim().toLowerCase();

        return history.filter((incident) => {
            if (
                historyFilter !== 'all' &&
                incident.status.value !== historyFilter
            ) {
                return false;
            }

            if (query === '') {
                return true;
            }

            const searchable = [
                incident.id,
                incident.reference,
                incident.worker.name,
                incident.category.label,
                humanizeSosValue(incident.category.value),
                incident.dispatch?.reference,
                incident.dispatch?.title,
                incident.dispatch?.site,
                incident.asset?.code,
                incident.asset?.name,
                incident.resolution_code_label,
                incident.resolution_notes,
                incident.cancellation_reason,
                incident.resolved_by?.name,
                incident.cancelled_by?.name,
                incident.note,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            return searchable.includes(query);
        });
    }, [history, historyFilter, historyQuery]);

    const effectiveHistoryId =
        selectedHistoryId &&
        filteredHistory.some((incident) => incident.id === selectedHistoryId)
            ? selectedHistoryId
            : (filteredHistory[0]?.id ?? null);
    const selectedHistoryIncident =
        filteredHistory.find(
            (incident) => incident.id === effectiveHistoryId,
        ) ?? null;

    const mappedHistoryIncidents = useMemo(
        () => getMappedSosHistoryIncidents(filteredHistory),
        [filteredHistory],
    );
    const unmappedHistoryCount =
        filteredHistory.length - mappedHistoryIncidents.length;

    return (
        <section
            className="min-w-0"
            aria-label="Safety and emergency response queue"
        >
            <ContextBand
                label="Emergency response queue"
                className="px-4 py-3 sm:px-5 lg:px-7"
            >
                <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4">
                        <h2 className="sr-only">Emergency response queue</h2>
                        <SegmentedTabs<SosQueueTab>
                            label="SOS incident views"
                            idPrefix="sos"
                            value={activeTab}
                            onChange={setActiveTab}
                            options={[
                                {
                                    value: 'active',
                                    label: 'Active',
                                    count: incidents.length,
                                },
                                {
                                    value: 'history',
                                    label: 'History',
                                    // Not known yet is not none.
                                    count: historyLoading
                                        ? undefined
                                        : history.length,
                                },
                            ]}
                        />
                    </div>
                    {onRefresh && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onRefresh}
                            disabled={refreshing}
                        >
                            <RefreshCw
                                className={
                                    refreshing
                                        ? 'h-4 w-4 animate-spin'
                                        : 'h-4 w-4'
                                }
                                aria-hidden="true"
                            />
                            {refreshing ? 'Refreshing…' : 'Refresh queue'}
                        </Button>
                    )}
                </div>
            </ContextBand>

            <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-5 lg:p-7">
                <div
                    id="sos-panel-active"
                    role="tabpanel"
                    aria-labelledby="sos-tab-active"
                    hidden={activeTab !== 'active'}
                >
                    {incidents.length === 0 ? (
                        <SectionCard className="flex flex-col items-center justify-center p-12 text-center">
                            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-line bg-surface-subtle text-success-strong">
                                <ShieldCheck
                                    className="h-7 w-7"
                                    aria-hidden="true"
                                />
                            </div>
                            <h3 className="text-base font-semibold text-ink">
                                No open SOS incidents
                            </h3>
                            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">
                                An SOS raised in the field appears here as soon
                                as it reaches the server.
                            </p>
                            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                                {history.length > 0 && (
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => setActiveTab('history')}
                                    >
                                        Show resolved ({history.length})
                                    </Button>
                                )}
                            </div>
                        </SectionCard>
                    ) : (
                        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(16rem,0.42fr)_minmax(0,1fr)] lg:items-start">
                            <SectionCard className="min-w-0 lg:sticky lg:top-4">
                                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                                    <div>
                                        <h3 className="font-semibold text-ink">
                                            Active incidents
                                        </h3>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            {incidents.length} unresolved
                                        </p>
                                    </div>
                                    <Siren
                                        className="h-5 w-5 text-danger"
                                        aria-hidden="true"
                                    />
                                </div>
                                <ul
                                    className="divide-y divide-line"
                                    aria-label="Active SOS incidents"
                                >
                                    {incidents.map((incident) => {
                                        const selected =
                                            incident.id === effectiveActiveId;

                                        const awaitingAck =
                                            !incident.acknowledged_at;
                                        const hasFix =
                                            incident.location?.latitude !=
                                                null &&
                                            incident.location?.longitude !=
                                                null;

                                        return (
                                            <li key={incident.id}>
                                                <button
                                                    type="button"
                                                    className={cn(
                                                        'min-h-11 w-full px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset',
                                                        selected
                                                            ? awaitingAck
                                                                ? 'bg-danger-row shadow-[inset_0_0_0_1px_var(--color-danger)]'
                                                                : 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                            : awaitingAck
                                                              ? 'bg-danger-soft/20 hover:bg-danger-soft/35'
                                                              : 'hover:bg-surface-subtle/60',
                                                    )}
                                                    onClick={() =>
                                                        setSelectedActiveId(
                                                            incident.id,
                                                        )
                                                    }
                                                    aria-pressed={selected}
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <span className="min-w-0 truncate font-semibold text-ink">
                                                            {
                                                                incident.worker
                                                                    .name
                                                            }
                                                        </span>
                                                        <StatusBadge
                                                            status={
                                                                incident.status
                                                                    .label
                                                            }
                                                        />
                                                    </div>
                                                    <p className="mt-1 truncate text-sm text-ink-soft">
                                                        {formatSosReference(
                                                            incident,
                                                        )}{' '}
                                                        ·{' '}
                                                        {humanizeSosValue(
                                                            incident.category
                                                                .value,
                                                        )}
                                                        {incident.dispatch
                                                            ? ` · ${incident.dispatch.reference}`
                                                            : ''}
                                                    </p>
                                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                                        <span
                                                            className={
                                                                awaitingAck
                                                                    ? 'font-semibold text-danger-strong'
                                                                    : 'font-medium text-success-strong'
                                                            }
                                                        >
                                                            {awaitingAck
                                                                ? 'Awaiting acknowledgement'
                                                                : 'Acknowledged'}
                                                        </span>
                                                        <span className="inline-flex items-center gap-1 text-ink-soft">
                                                            <MapPin
                                                                className="h-3 w-3"
                                                                aria-hidden="true"
                                                            />
                                                            {hasFix ? (
                                                                <QueuePlace
                                                                    latitude={
                                                                        incident
                                                                            .location
                                                                            ?.latitude
                                                                    }
                                                                    longitude={
                                                                        incident
                                                                            .location
                                                                            ?.longitude
                                                                    }
                                                                    place={
                                                                        incident
                                                                            .location
                                                                            ?.place
                                                                    }
                                                                />
                                                            ) : (
                                                                'No GPS fix'
                                                            )}
                                                        </span>
                                                        <span className="text-ink-soft">
                                                            {formatSosAge(
                                                                incident.received_at,
                                                                now,
                                                            )}
                                                        </span>
                                                        <PressedAgain
                                                            incident={incident}
                                                            className="font-semibold text-danger-strong"
                                                        />
                                                    </div>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </SectionCard>
                            <SosIncidentDetail
                                key={effectiveActiveId}
                                incident={selectedActiveIncident}
                                escalationContacts={escalationContacts}
                            />
                        </div>
                    )}
                </div>

                <div
                    id="sos-panel-history"
                    role="tabpanel"
                    aria-labelledby="sos-tab-history"
                    hidden={activeTab !== 'history'}
                    className="space-y-4"
                >
                    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 lg:flex-row lg:items-center lg:justify-between">
                        <SegmentedTabs<SosHistoryFilter>
                            label="Filter past SOS incidents by outcome"
                            mode="group"
                            value={historyFilter}
                            onChange={setHistoryFilter}
                            options={[
                                { value: 'all', label: 'All' },
                                { value: 'resolved', label: 'Resolved' },
                                { value: 'cancelled', label: 'False alarms' },
                            ]}
                        />
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                            <div className="relative w-full sm:w-72">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    aria-label="Search past SOS incidents"
                                    value={historyQuery}
                                    onChange={(event) =>
                                        setHistoryQuery(event.target.value)
                                    }
                                    placeholder="Search worker, dispatch, asset, or closure note…"
                                    className="min-h-9 w-full rounded-lg border border-border-control bg-surface py-1.5 pr-3 pl-9 text-xs text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                            </div>
                            <SegmentedTabs<SosHistoryViewMode>
                                label="History view mode"
                                mode="group"
                                value={historyViewMode}
                                onChange={setHistoryViewMode}
                                options={[
                                    {
                                        value: 'list',
                                        label: 'List',
                                        icon: List,
                                    },
                                    {
                                        value: 'map',
                                        label: 'Map',
                                        icon: MapIcon,
                                    },
                                ]}
                            />
                        </div>
                    </div>

                    {historyLoading ? (
                        <SectionCard
                            className="space-y-3 p-6"
                            aria-busy="true"
                            aria-label="Loading SOS history"
                        >
                            <div className="h-5 w-48 animate-pulse rounded bg-surface-subtle" />
                            <div className="h-16 w-full animate-pulse rounded-lg bg-surface-subtle" />
                            <div className="h-16 w-full animate-pulse rounded-lg bg-surface-subtle" />
                        </SectionCard>
                    ) : filteredHistory.length === 0 ? (
                        <SectionCard className="flex flex-col items-center justify-center p-10 text-center">
                            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-subtle text-ink-soft">
                                <History
                                    className="h-6 w-6"
                                    aria-hidden="true"
                                />
                            </div>
                            <h3 className="text-base font-semibold text-ink">
                                {history.length === 0
                                    ? 'No past SOS incidents recorded'
                                    : 'No past SOS incidents match your filter'}
                            </h3>
                            <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-soft">
                                {history.length === 0
                                    ? 'Resolved emergencies and cancelled false alarms appear here for operational and safety review.'
                                    : 'Try clearing the search query or switching the outcome filter.'}
                            </p>
                            {history.length > 0 && (
                                <div className="mt-4">
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => {
                                            setHistoryFilter('all');
                                            setHistoryQuery('');
                                        }}
                                    >
                                        Reset filters
                                    </Button>
                                </div>
                            )}
                        </SectionCard>
                    ) : (
                        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(16rem,0.42fr)_minmax(0,1fr)] lg:items-start">
                            <SectionCard className="min-w-0 lg:sticky lg:top-4">
                                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                                    <div>
                                        <h3 className="font-semibold text-ink">
                                            Past incidents
                                        </h3>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            {filteredHistory.length} closed
                                        </p>
                                    </div>
                                    <History
                                        className="h-5 w-5 text-ink-soft"
                                        aria-hidden="true"
                                    />
                                </div>
                                <ul
                                    className="[scrollbar-gutter:stable] divide-y divide-line overscroll-contain lg:max-h-[38rem] lg:overflow-y-auto"
                                    aria-label="Past SOS incidents"
                                >
                                    {filteredHistory.map((incident) => {
                                        const selected =
                                            incident.id === effectiveHistoryId;
                                        const isResolved =
                                            incident.status.value ===
                                            'resolved';
                                        const outcomeSummary = isResolved
                                            ? (incident.resolution_code_label ??
                                              (incident.resolution_code
                                                  ? humanizeSosValue(
                                                        incident.resolution_code,
                                                    )
                                                  : 'Resolved'))
                                            : 'False alarm';
                                        const closedAt =
                                            incident.resolved_at ??
                                            incident.cancelled_at ??
                                            incident.received_at;
                                        const coordinateStatus =
                                            getSosHistoryCoordinateStatus(
                                                incident,
                                            );

                                        return (
                                            <li key={incident.id}>
                                                <button
                                                    type="button"
                                                    className={cn(
                                                        'min-h-11 w-full px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset',
                                                        selected
                                                            ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                            : 'hover:bg-surface-subtle',
                                                    )}
                                                    onClick={() =>
                                                        setSelectedHistoryId(
                                                            incident.id,
                                                        )
                                                    }
                                                    aria-pressed={selected}
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <span className="min-w-0 truncate font-semibold text-ink">
                                                            {
                                                                incident.worker
                                                                    .name
                                                            }
                                                        </span>
                                                        <StatusBadge
                                                            status={
                                                                incident.status
                                                                    .label
                                                            }
                                                        />
                                                    </div>
                                                    <p className="mt-1 truncate text-sm text-ink-soft">
                                                        {formatSosReference(
                                                            incident,
                                                        )}{' '}
                                                        ·{' '}
                                                        {humanizeSosValue(
                                                            incident.category
                                                                .value,
                                                        )}
                                                        {incident.dispatch
                                                            ? ` · ${incident.dispatch.reference}`
                                                            : ''}
                                                    </p>
                                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-soft">
                                                        <span className="font-medium text-ink">
                                                            {outcomeSummary}
                                                        </span>
                                                        <span>
                                                            {formatSosTimestamp(
                                                                closedAt,
                                                            )}
                                                        </span>
                                                        {coordinateStatus ===
                                                        'pinned' ? (
                                                            <span className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">
                                                                <MapPin
                                                                    className="h-3 w-3"
                                                                    aria-hidden="true"
                                                                />
                                                                Pinned
                                                            </span>
                                                        ) : coordinateStatus ===
                                                          'pruned' ? (
                                                            <span className="inline-flex items-center rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] text-ink-soft">
                                                                GPS pruned (30d)
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] text-ink-soft">
                                                                No GPS
                                                            </span>
                                                        )}
                                                    </div>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </SectionCard>
                            <div className="min-w-0 space-y-4">
                                {historyViewMode === 'map' && (
                                    <SectionCard className="overflow-hidden">
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                                            <div>
                                                <h3 className="font-semibold text-ink">
                                                    SOS trigger locations
                                                </h3>
                                                <p className="mt-0.5 text-xs text-ink-soft">
                                                    {
                                                        mappedHistoryIncidents.length
                                                    }{' '}
                                                    of {filteredHistory.length}{' '}
                                                    matching past incidents
                                                    pinned on map
                                                </p>
                                            </div>
                                            {unmappedHistoryCount > 0 && (
                                                <p className="text-xs text-ink-soft">
                                                    {unmappedHistoryCount}{' '}
                                                    without GPS or pruned after
                                                    30 days (BR-SOS-008)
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
                                                            Loading SOS history
                                                            map…
                                                        </div>
                                                    }
                                                >
                                                    <SosHistoryMap
                                                        incidents={
                                                            filteredHistory
                                                        }
                                                        selectedIncidentId={
                                                            effectiveHistoryId
                                                        }
                                                        onSelectIncident={
                                                            setSelectedHistoryId
                                                        }
                                                    />
                                                </Suspense>
                                            </MapErrorBoundary>
                                        </div>
                                    </SectionCard>
                                )}
                                <SosIncidentDetail
                                    incident={selectedHistoryIncident}
                                    hideLocationMap={historyViewMode === 'map'}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

function QueuePlace({
    latitude,
    longitude,
    place: serverPlace,
}: {
    latitude: number | null | undefined;
    longitude: number | null | undefined;
    place?: PlaceViewModel | null;
}) {
    const place = useSosPlaceName(latitude, longitude, serverPlace);

    return (
        <span className="max-w-48 truncate">
            {place.status === 'ready' ? place.primary : 'GPS fix'}
        </span>
    );
}
