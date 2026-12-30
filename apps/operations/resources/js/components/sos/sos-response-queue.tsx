import { MapPin, RefreshCw, ShieldCheck, Siren } from 'lucide-react';
import { useState } from 'react';
import { Button, StatusBadge } from '@/components/ui';
import {
    ContextBand,
    SectionCard,
    SegmentedTabs,
} from '@/components/ui/surface';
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
    humanizeSosValue,
} from './sos-helpers';
import { SosHistoryPanel } from './sos-history-panel';
import { SosIncidentDetail } from './sos-incident-detail';
import { PressedAgain } from './sos-incident-detail.parts';
import { sosRevision, useSosHistory } from './use-sos-history';
import { useSosPlaceName } from './use-sos-place-name';

type SosQueueTab = 'active' | 'history';

interface SosResponseQueueProps {
    incidents: SosIncidentViewModel[];
    /** Closed incidents sent with the page: holds the one a link asked for. */
    history?: SosIncidentViewModel[];
    escalationContacts?: SosEscalationContactSummary[];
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
    const now = useSosNow({ serverNow: incidents[0]?.server_now });

    const effectiveActiveId =
        selectedActiveId &&
        incidents.some((incident) => incident.id === selectedActiveId)
            ? selectedActiveId
            : (incidents[0]?.id ?? null);
    const selectedActiveIncident =
        incidents.find((incident) => incident.id === effectiveActiveId) ?? null;

    const past = useSosHistory({
        revision: sosRevision(incidents, history),
    });
    const linked = history.find((incident) => incident.id === requestedId);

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
                                    count: past.total,
                                },
                            ]}
                        />
                    </div>
                    {onRefresh && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                onRefresh();
                                past.retry();
                            }}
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
                                {Boolean(past.total) && (
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => setActiveTab('history')}
                                    >
                                        Show resolved ({past.total})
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
                    <SosHistoryPanel history={past} linked={linked ?? null} />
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
