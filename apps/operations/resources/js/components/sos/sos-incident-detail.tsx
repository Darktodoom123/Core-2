import {
    AlarmClock,
    CheckCircle2,
    Clock3,
    MapPin,
    MoreHorizontal,
    Phone,
    ShieldCheck,
    Siren,
    UserRound,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, InlineNotice, StatusBadge } from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import type {
    PlaceViewModel,
    SosEscalationContactSummary,
    SosIncidentViewModel,
} from '@/types/workspace';
import { SosAcknowledgeControl } from './sos-acknowledge-control';
import {
    escalationSecondsUntilDue,
    formatSosAge,
    formatSosClock,
    formatSosReference,
    formatSosTimestamp,
    humanizeSosValue,
    SOS_ESCALATED_COPY,
} from './sos-helpers';
import { SosLocationSummary } from './sos-location-summary';
import { SosFalseAlarmDialog, SosResolveModal } from './sos-resolution-form';
import { useSosPlaceName } from './use-sos-place-name';

interface SosIncidentDetailProps {
    incident: SosIncidentViewModel | null;
    escalationContacts?: SosEscalationContactSummary[];
    hideLocationMap?: boolean;
}

export function SosIncidentDetail({
    incident,
    escalationContacts = [],
    hideLocationMap = false,
}: SosIncidentDetailProps) {
    const [moreOpen, setMoreOpen] = useState(false);
    const [falseAlarmOpen, setFalseAlarmOpen] = useState(false);
    const [resolveModalOpen, setResolveModalOpen] = useState(false);
    const moreContainerRef = useRef<HTMLDivElement>(null);
    const moreTriggerRef = useRef<HTMLButtonElement>(null);
    const moreMenuId = `sos-more-menu-${useId().replace(/:/g, '')}`;

    useEffect(() => {
        if (!moreOpen) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !moreContainerRef.current?.contains(event.target)
            ) {
                setMoreOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMoreOpen(false);
                moreTriggerRef.current?.focus();
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [moreOpen]);

    if (!incident) {
        return (
            <SectionCard className="flex min-h-80 items-center justify-center p-6">
                <div className="max-w-sm text-center">
                    <Siren
                        className="mx-auto h-8 w-8 text-ink-soft"
                        aria-hidden="true"
                    />
                    <h2 className="mt-3 text-base font-semibold text-ink">
                        Select an emergency
                    </h2>
                    <p className="mt-1 text-sm leading-5 text-ink-soft">
                        Review the incident details and the next safe responder
                        action.
                    </p>
                </div>
            </SectionCard>
        );
    }

    const awaitingAcknowledgement = !incident.acknowledged_at;
    const isResolved = incident.status.value === 'resolved';
    const isCancelled = incident.status.value === 'cancelled';
    const isClosed = isResolved || isCancelled;
    const isEscalated =
        !isClosed &&
        (incident.status.value === 'escalated' ||
            Boolean(incident.escalated_at));
    const isAdminViewOnly =
        !incident.can_acknowledge &&
        !incident.can_resolve &&
        !incident.can_cancel;

    return (
        <div className="min-w-0 space-y-4">
            <SectionCard className="overflow-hidden">
                <div
                    className={cn(
                        'border-b px-4 py-4 md:px-5',
                        !isClosed
                            ? 'border-danger-solid bg-danger-solid text-white'
                            : 'border-line bg-surface',
                    )}
                >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                                        isClosed
                                            ? 'bg-pill-neutral text-ink'
                                            : 'bg-white/20 text-white',
                                    )}
                                >
                                    <Siren
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    SOS
                                </span>
                                {isClosed ? (
                                    <StatusBadge
                                        status={incident.status.label}
                                    />
                                ) : (
                                    <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
                                        {incident.status.label}
                                    </span>
                                )}
                                <span
                                    className={cn(
                                        'text-sm font-medium',
                                        isClosed
                                            ? 'text-ink-soft'
                                            : 'text-white/90',
                                    )}
                                >
                                    {humanizeSosValue(incident.category.value)}
                                </span>
                            </div>
                            <h2
                                className={cn(
                                    'mt-2 text-xl font-semibold',
                                    isClosed ? 'text-ink' : 'text-white',
                                )}
                            >
                                {incident.worker.name}
                            </h2>
                            <HeaderPlace
                                latitude={incident.location?.latitude}
                                longitude={incident.location?.longitude}
                                place={incident.location?.place}
                                fallback={incident.dispatch?.site ?? null}
                                onDark={!isClosed}
                            />
                            <p
                                className={cn(
                                    'mt-1 text-sm',
                                    isClosed
                                        ? 'text-ink-soft'
                                        : 'text-white/85',
                                )}
                            >
                                Emergency {formatSosReference(incident)} ·
                                Received{' '}
                                {formatSosTimestamp(incident.received_at)}
                                {!isClosed && (
                                    <>
                                        {' '}
                                        ·{' '}
                                        <LiveAge value={incident.received_at} />
                                    </>
                                )}
                            </p>
                        </div>
                        {!isClosed && (
                            <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto">
                                {incident.worker.phone ? (
                                    <a
                                        href={`tel:${incident.worker.phone}`}
                                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white px-4 text-sm font-semibold text-ink hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden sm:flex-none lg:min-h-9"
                                    >
                                        <Phone
                                            className="h-4 w-4 text-danger"
                                            aria-hidden="true"
                                        />
                                        Call {firstName(incident.worker.name)}
                                    </a>
                                ) : (
                                    <span className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs text-white/90">
                                        No phone number is held here. Contact
                                        the operator through your usual company
                                        channel.
                                    </span>
                                )}
                                <SosAcknowledgeControl
                                    incident={incident}
                                    className="flex-1 sm:flex-none"
                                />
                                {incident.can_resolve &&
                                    Boolean(incident.acknowledged_at) && (
                                        <Button
                                            type="button"
                                            variant="primary"
                                            onClick={() =>
                                                setResolveModalOpen(true)
                                            }
                                        >
                                            Resolve incident
                                        </Button>
                                    )}
                                {incident.can_cancel && (
                                    <div
                                        ref={moreContainerRef}
                                        className="relative shrink-0"
                                    >
                                        <Button
                                            ref={moreTriggerRef}
                                            type="button"
                                            variant="secondary"
                                            aria-label="More emergency actions"
                                            aria-haspopup="menu"
                                            aria-expanded={moreOpen}
                                            aria-controls={moreMenuId}
                                            onClick={() =>
                                                setMoreOpen((open) => !open)
                                            }
                                        >
                                            <MoreHorizontal
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                            <span>More</span>
                                        </Button>

                                        {moreOpen && (
                                            <div
                                                id={moreMenuId}
                                                role="menu"
                                                aria-label="More emergency actions"
                                                className="elevation-4 absolute top-full right-0 z-30 mt-2 w-56 rounded-lg border border-border-raised bg-surface p-1.5"
                                            >
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={() => {
                                                        setMoreOpen(false);
                                                        setFalseAlarmOpen(true);
                                                    }}
                                                    className="flex min-h-11 w-full items-center rounded-md px-2.5 py-2 text-left text-xs font-semibold text-danger-strong transition-colors hover:bg-danger-soft/50 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                                                >
                                                    Cancel as false alarm…
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {isResolved ? (
                        <p
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-sm font-medium text-ink"
                            role="status"
                        >
                            <ShieldCheck
                                className="h-4 w-4 text-success-strong"
                                aria-hidden="true"
                            />
                            Resolved by{' '}
                            {incident.resolved_by?.name ??
                                'operations responder'}{' '}
                            on {formatSosTimestamp(incident.resolved_at)}
                        </p>
                    ) : isCancelled ? (
                        <p
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-surface-subtle px-3 py-2 text-sm font-medium text-ink-soft"
                            role="status"
                        >
                            Cancelled as false alarm by{' '}
                            {incident.cancelled_by?.name ??
                                'operations responder'}{' '}
                            on {formatSosTimestamp(incident.cancelled_at)}
                        </p>
                    ) : awaitingAcknowledgement ? (
                        <div className="mt-3 space-y-2">
                            <AcknowledgementCountdown
                                dueAt={incident.escalation_due_at}
                                escalatedAt={incident.escalated_at}
                            />
                            {isEscalated && (
                                <InlineNotice tone="warning" title="Escalated">
                                    {SOS_ESCALATED_COPY}
                                </InlineNotice>
                            )}
                        </div>
                    ) : (
                        incident.acknowledged_by && (
                            <p
                                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-sm font-medium text-white"
                                role="status"
                            >
                                <ShieldCheck
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                                Owned by {incident.acknowledged_by.name} since{' '}
                                {formatSosTimestamp(incident.acknowledged_at)}
                            </p>
                        )
                    )}
                </div>

                {!isClosed && !isAdminViewOnly && (
                    <section
                        aria-labelledby="sos-what-to-do-heading"
                        className="border-b border-line bg-surface-subtle/60 px-4 py-3.5 md:px-5"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3
                                id="sos-what-to-do-heading"
                                className="text-sm font-semibold text-ink"
                            >
                                What to do now
                            </h3>
                            {awaitingAcknowledgement && (
                                <span className="text-xs font-medium text-ink-soft">
                                    Resolve after you acknowledge.
                                </span>
                            )}
                        </div>
                        <ol className="mt-2 space-y-1.5 text-sm text-ink">
                            <li className="flex items-start gap-2">
                                {awaitingAcknowledgement ? (
                                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-danger-soft text-xs font-bold text-danger-strong tabular-nums">
                                        1
                                    </span>
                                ) : (
                                    <CheckCircle2
                                        className="mt-0.5 h-5 w-5 shrink-0 text-success-strong"
                                        aria-hidden="true"
                                    />
                                )}
                                <span
                                    className={cn(
                                        awaitingAcknowledgement
                                            ? 'font-semibold text-ink'
                                            : 'text-ink-soft',
                                    )}
                                >
                                    {awaitingAcknowledgement
                                        ? 'Acknowledge first to take ownership and stop escalation.'
                                        : `Acknowledged${incident.acknowledged_by ? ` by ${incident.acknowledged_by.name}` : ''} — escalation stopped.`}
                                </span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pill-neutral text-xs font-semibold text-ink tabular-nums">
                                    2
                                </span>
                                <span>
                                    Contact {incident.worker.name} by phone or
                                    site radio to confirm safety and exact
                                    location.
                                </span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pill-neutral text-xs font-semibold text-ink tabular-nums">
                                    3
                                </span>
                                <span>
                                    No answer? Call company escalation contact
                                    #1
                                    {escalationContacts[0]
                                        ? ` (${escalationContacts[0].name})`
                                        : ''}{' '}
                                    from your company directory.
                                </span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pill-neutral text-xs font-semibold text-ink tabular-nums">
                                    4
                                </span>
                                <span
                                    className={cn(
                                        !awaitingAcknowledgement &&
                                            'font-semibold text-ink',
                                    )}
                                >
                                    {incident.asset
                                        ? `Secure ${incident.asset.code} if hazardous, then close the incident with Resolve incident.`
                                        : 'Secure the site and equipment if hazardous, then close the incident with Resolve incident.'}
                                </span>
                            </li>
                        </ol>
                    </section>
                )}

                {incident.note && (
                    <div className="border-b border-line px-4 py-3 md:px-5">
                        <p className="text-xs font-semibold text-ink-soft">
                            Worker note
                        </p>
                        <p className="mt-1 text-sm leading-6 whitespace-pre-wrap text-ink">
                            {incident.note}
                        </p>
                    </div>
                )}

                <div className="p-4 md:p-5">
                    <SosLocationSummary
                        incident={incident}
                        hideMap={hideLocationMap}
                    />
                </div>
            </SectionCard>

            {isClosed && (
                <SectionCard className="p-4 md:p-5">
                    <h3 className="text-base font-semibold text-ink">
                        {isResolved
                            ? 'Closure record'
                            : 'False alarm cancellation'}
                    </h3>
                    <dl className="mt-2 grid gap-x-6 md:grid-cols-2">
                        {isResolved ? (
                            <>
                                <DetailPair
                                    label="Outcome"
                                    value={
                                        incident.resolution_code_label ??
                                        (incident.resolution_code
                                            ? humanizeSosValue(
                                                  incident.resolution_code,
                                              )
                                            : 'Not recorded')
                                    }
                                />
                                <DetailPair
                                    label="Resolved by"
                                    value={
                                        incident.resolved_by?.name ??
                                        'Not recorded'
                                    }
                                />
                                <DetailPair
                                    label="Resolved at"
                                    value={formatSosTimestamp(
                                        incident.resolved_at,
                                    )}
                                />
                                <DetailPair
                                    className="md:col-span-2"
                                    label="Closure note"
                                    value={
                                        incident.resolution_notes ??
                                        'Not recorded'
                                    }
                                />
                            </>
                        ) : (
                            <>
                                <DetailPair
                                    label="Outcome"
                                    value="False alarm (cancelled)"
                                />
                                <DetailPair
                                    label="Cancelled by"
                                    value={
                                        incident.cancelled_by?.name ??
                                        'Not recorded'
                                    }
                                />
                                <DetailPair
                                    label="Cancelled at"
                                    value={formatSosTimestamp(
                                        incident.cancelled_at,
                                    )}
                                />
                                <DetailPair
                                    className="md:col-span-2"
                                    label="Cancellation reason"
                                    value={
                                        incident.cancellation_reason ??
                                        'Not recorded'
                                    }
                                />
                            </>
                        )}
                    </dl>
                </SectionCard>
            )}

            <SectionCard className="p-4 md:p-5">
                <h3 className="text-base font-semibold text-ink">
                    Incident details
                </h3>
                <dl className="mt-2 grid gap-x-6 md:grid-cols-2">
                    <DetailPair
                        icon={UserRound}
                        label="Worker"
                        value={
                            incident.worker.phone
                                ? `${incident.worker.name} · ${incident.worker.phone}`
                                : incident.worker.name
                        }
                    />
                    <DetailPair
                        label="Category"
                        value={humanizeSosValue(incident.category.value)}
                    />
                    <DetailPair
                        label="Dispatch context"
                        value={
                            incident.dispatch
                                ? `${incident.dispatch.reference} · ${incident.dispatch.title}`
                                : 'No active dispatch attached'
                        }
                    />
                    <DetailPair
                        label="Asset context"
                        value={
                            incident.asset
                                ? `${incident.asset.code} · ${incident.asset.name}`
                                : 'No asset attached'
                        }
                    />
                    <DetailPair
                        icon={Clock3}
                        label="Acknowledgement deadline"
                        value={formatSosTimestamp(incident.escalation_due_at)}
                    />
                    <DetailPair
                        label="Escalated at"
                        value={formatSosTimestamp(incident.escalated_at)}
                    />
                    <DetailPair
                        label="Responder owner"
                        value={
                            incident.acknowledged_by?.name ??
                            'No responder has acknowledged'
                        }
                    />
                    <DetailPair
                        label="Acknowledged at"
                        value={formatSosTimestamp(incident.acknowledged_at)}
                    />
                </dl>
            </SectionCard>

            <SectionCard className="p-4 md:p-5">
                <div>
                    <h3 className="text-base font-semibold text-ink">
                        Delivery evidence
                    </h3>
                    <p className="mt-1 text-sm leading-5 text-ink-soft">
                        These states describe server-recorded attempts. They do
                        not replace acknowledgement.
                    </p>
                </div>
                {incident.delivery_attempts.length > 0 ? (
                    <ul
                        className="mt-4 divide-y divide-line rounded-lg border border-line"
                        aria-label="SOS delivery attempts"
                    >
                        {incident.delivery_attempts.map((attempt, index) => (
                            <li
                                key={`${attempt.channel}-${attempt.target}-${index}`}
                                className="grid gap-2 px-3 py-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center"
                            >
                                <span className="font-medium text-ink">
                                    {humanizeSosValue(attempt.channel)}
                                </span>
                                <span className="text-ink-soft">
                                    {humanizeSosValue(attempt.target)}
                                </span>
                                <StatusBadge
                                    status={humanizeSosValue(attempt.status)}
                                />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p
                        className="mt-4 rounded-lg bg-warning-soft p-3 text-sm text-warning-strong"
                        role="status"
                    >
                        No delivery attempt details are available in this
                        snapshot.
                    </p>
                )}
            </SectionCard>

            {!isClosed && (
                <SectionCard className="p-4 md:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h3 className="text-base font-semibold text-ink">
                                Company emergency contacts
                            </h3>
                            <p className="mt-1 text-xs text-ink-soft">
                                Escalation order 1 → N. Saved phone numbers are
                                encrypted and never displayed in Core 2.
                            </p>
                        </div>
                    </div>
                    {escalationContacts.length > 0 ? (
                        <ol className="mt-3 divide-y divide-line rounded-lg border border-line">
                            {escalationContacts.map((contact) => (
                                <li
                                    key={contact.id}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                                >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pill-neutral text-xs font-semibold text-ink tabular-nums">
                                            #{contact.escalation_order}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-ink">
                                                {contact.name}
                                            </p>
                                            <p className="truncate text-xs text-ink-soft">
                                                {contact.role_label}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="inline-flex shrink-0 items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink-soft ring-1 ring-line">
                                        Number saved
                                    </span>
                                </li>
                            ))}
                        </ol>
                    ) : (
                        <p className="mt-3 rounded-lg bg-warning-soft p-3 text-sm text-warning-strong">
                            No company emergency contacts are configured. Reach
                            your site supervisor or safety director through the
                            company directory.
                        </p>
                    )}
                    <p className="mt-3 text-xs text-ink-soft">
                        Call contacts from your phone or the company directory.
                        Core 2 never contacts public authorities automatically.
                    </p>
                </SectionCard>
            )}

            {!isClosed && isAdminViewOnly && (
                <InlineNotice
                    tone="info"
                    title="View only for System Administrators"
                >
                    System Administrators can monitor SOS telemetry and delivery
                    status. Only Operations Managers can acknowledge, resolve,
                    or cancel active incidents.
                </InlineNotice>
            )}

            {incident.can_resolve && Boolean(incident.acknowledged_at) && (
                <SosResolveModal
                    incident={incident}
                    open={resolveModalOpen}
                    onClose={() => setResolveModalOpen(false)}
                />
            )}

            {incident.can_cancel && (
                <SosFalseAlarmDialog
                    incident={incident}
                    open={falseAlarmOpen}
                    onClose={() => {
                        setFalseAlarmOpen(false);
                        moreTriggerRef.current?.focus();
                    }}
                />
            )}
        </div>
    );
}

function HeaderPlace({
    latitude,
    longitude,
    place: serverPlace,
    fallback,
    onDark = false,
}: {
    latitude: number | null | undefined;
    longitude: number | null | undefined;
    place?: PlaceViewModel | null;
    fallback: string | null;
    onDark?: boolean;
}) {
    const place = useSosPlaceName(latitude, longitude, serverPlace);
    const text =
        place.status === 'ready'
            ? [
                  place.primary,
                  place.secondary?.split(', ').slice(0, 3).join(', '),
              ]
                  .filter(Boolean)
                  .join(' · ')
            : place.status === 'loading'
              ? 'Finding address…'
              : place.status === 'none'
                ? fallback
                    ? `No GPS fix · job site: ${fallback}`
                    : 'No GPS fix'
                : null;

    if (!text) {
        return null;
    }

    return (
        <p
            className={cn(
                'mt-1 inline-flex items-start gap-1.5 text-sm font-medium',
                onDark ? 'text-white' : 'text-ink',
            )}
        >
            <MapPin
                className={cn(
                    'mt-0.5 h-4 w-4 shrink-0',
                    onDark ? 'text-white/90' : 'text-danger',
                )}
                aria-hidden="true"
            />
            <span>{text}</span>
        </p>
    );
}

function firstName(name: string): string {
    return name.trim().split(/\s+/)[0] || 'worker';
}

function useNow(intervalMs = 1000): number {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs);

        return () => clearInterval(timer);
    }, [intervalMs]);

    return now;
}

function LiveAge({ value }: { value: string }) {
    const now = useNow();

    return <span>{formatSosAge(value, now)}</span>;
}

function AcknowledgementCountdown({
    dueAt,
    escalatedAt,
}: {
    dueAt: string | null;
    escalatedAt: string | null;
}) {
    const now = useNow();
    const due = dueAt ? new Date(dueAt).getTime() : Number.NaN;

    if (Number.isNaN(due)) {
        return null;
    }

    const remaining = escalationSecondsUntilDue(due, now);
    const overdue = remaining <= 0;

    return (
        <p
            className={cn(
                'mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold tabular-nums',
                overdue
                    ? 'bg-danger text-danger-contrast'
                    : remaining <= 60
                      ? 'bg-warning-soft text-warning-strong'
                      : 'bg-surface text-ink ring-1 ring-line',
            )}
            role="timer"
            aria-live="off"
        >
            <AlarmClock className="h-4 w-4" aria-hidden="true" />
            {overdue
                ? escalatedAt
                    ? `Escalated · unacknowledged for ${formatSosClock(-remaining)} past deadline`
                    : `Acknowledgement overdue by ${formatSosClock(-remaining)}`
                : `Acknowledge within ${formatSosClock(remaining)}`}
        </p>
    );
}

function DetailPair({
    icon: Icon,
    label,
    value,
    className,
}: {
    icon?: typeof UserRound;
    label: string;
    value: string;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'grid grid-cols-[minmax(8rem,0.75fr)_minmax(0,1.25fr)] gap-3 border-b border-line py-2 text-sm',
                className,
            )}
        >
            <dt className="inline-flex items-center gap-1.5 text-ink-soft">
                {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                {label}
            </dt>
            <dd className="min-w-0 font-medium break-words text-ink">
                {value}
            </dd>
        </div>
    );
}
