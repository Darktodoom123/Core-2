import { Siren } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';
import { useSosNow } from './sos-clock';
import {
    describeOtherSosRepeat,
    describeSosEscalation,
    describeSosRepeat,
    describeSosStrip,
    sosWhere,
    SOS_ESCALATED_STRIP_SHORT,
} from './sos-helpers';
import { useSosAnnouncement } from './use-sos-announcement';
import { useSosStripOffset } from './use-sos-strip-offset';

interface SosTopStripProps {
    incidents: SosIncidentViewModel[];
    onOpen: () => void;
    compact?: boolean;
    nowOverride?: number;
    /** On the SOS incident page itself the strip shows the timer only, without a link to the same page. */
    onOpenHidden?: boolean;
}

export interface SosStripSegments {
    stateLabel: string;
    urgentCue: string | null;
    /** "Pressed again 16:40", first in the line so it is never cut. */
    repeatContext: string | null;
    primaryContext: string;
    secondaryContext: string | null;
    locationContext: string | null;
    fullMessage: string;
}

function leadIncident(
    incidents: ReadonlyArray<SosIncidentViewModel>,
): SosIncidentViewModel | undefined {
    const urgency: Record<string, number> = {
        escalated: 0,
        active: 1,
        acknowledged: 2,
    };

    return [...incidents].sort(
        (left, right) =>
            (urgency[left.status.value] ?? 9) -
                (urgency[right.status.value] ?? 9) ||
            Date.parse(left.received_at) - Date.parse(right.received_at),
    )[0];
}

function capitalise(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The job, then the unit the phone named or else the units on that job. */
function jobAndUnit(incident: SosIncidentViewModel): string | null {
    const units = (incident.dispatch?.units ?? [])
        .map((unit) => unit.code)
        .join(', ');

    return (
        [incident.dispatch?.reference, incident.asset?.code ?? units]
            .filter(Boolean)
            .join(' · ') || null
    );
}

/**
 * Structured countdown-first strip slots: state and countdown/action cue stay
 * whole; person, job and unit wrap on a phone and are never cut there.
 */
export function stripSegments(
    incidents: ReadonlyArray<SosIncidentViewModel>,
    allAcknowledged: boolean,
    countdownLabel: string | null,
    escalatedCopy: string | null,
    now = Date.now(),
): SosStripSegments | null {
    const lead = leadIncident(incidents);

    if (!lead) {
        return null;
    }

    const subject = jobAndUnit(lead);

    if (allAcknowledged) {
        const primaryContext = [
            lead.worker.name,
            subject ?? 'SOS',
            'resolve it in the incident',
        ]
            .filter(Boolean)
            .join(' · ');
        const secondaryContext = lead.acknowledged_by
            ? `acknowledged by ${lead.acknowledged_by.name}`
            : null;

        return {
            stateLabel: 'Acknowledged',
            urgentCue: null,
            repeatContext: null,
            primaryContext,
            secondaryContext,
            locationContext: null,
            fullMessage: [primaryContext, secondaryContext]
                .filter(Boolean)
                .join(' · '),
        };
    }

    const where = sosWhere(lead);
    const repeatContext = describeSosRepeat(lead, now);
    const isEscalated =
        lead.status.value === 'escalated' || Boolean(escalatedCopy);
    const urgentCue = countdownLabel
        ? capitalise(countdownLabel)
        : isEscalated
          ? SOS_ESCALATED_STRIP_SHORT
          : null;
    const primaryContext = [lead.worker.name, subject]
        .filter(Boolean)
        .join(' · ');
    const secondaryContext = lead.category.label || null;
    const fullMessage = [
        urgentCue,
        repeatContext,
        primaryContext,
        secondaryContext,
        where,
        escalatedCopy,
    ]
        .filter(Boolean)
        .join(' · ');

    return {
        stateLabel: isEscalated ? 'Escalated SOS' : 'Active SOS',
        urgentCue,
        repeatContext,
        primaryContext,
        secondaryContext,
        locationContext: where,
        fullMessage,
    };
}

/**
 * Countdown-first plain string summary used for accessible labels, tooltips, and tests.
 */
export function stripMessage(
    incidents: ReadonlyArray<SosIncidentViewModel>,
    allAcknowledged: boolean,
    countdownLabel: string | null,
    escalatedCopy: string | null,
): string {
    return (
        stripSegments(incidents, allAcknowledged, countdownLabel, escalatedCopy)
            ?.fullMessage ?? ''
    );
}

/**
 * Shared CSS offset reserved by the pinned SOS strip across shell, header, and
 * sidebar/drawer layout. Keeping it in one pure helper lets tests assert height
 * transitions without layout measurement.
 */
export function sosStripHeight(
    incidents: ReadonlyArray<SosIncidentViewModel>,
): '0px' | '24px' | '40px' {
    if (incidents.length === 0) {
        return '0px';
    }

    if (
        incidents.every((incident) => incident.status.value === 'acknowledged')
    ) {
        return '24px';
    }

    return '40px';
}

export function SosTopStrip({
    incidents,
    onOpen,
    compact = false,
    nowOverride,
    onOpenHidden = false,
}: SosTopStripProps) {
    const now = useSosNow({
        serverNow: incidents[0]?.server_now,
        ticking: incidents.length > 0 && nowOverride === undefined,
    });
    const allAcknowledged =
        incidents.length > 0 &&
        incidents.every((incident) => incident.status.value === 'acknowledged');
    const effectiveNow = nowOverride ?? now;
    const hasTopStrip = !compact && sosStripHeight(incidents) !== '0px';
    const [stripElement, setStripElement] = useState<HTMLDivElement | null>(
        null,
    );
    useSosStripOffset(stripElement);

    // Mirror active top-strip state onto <html> so mobile CSS overrides
    // (--sos-strip-offset: 44px) and fixed popovers (e.g. DateTimePicker) stay clear of SOS.
    useEffect(() => {
        if (typeof document === 'undefined' || !hasTopStrip) {
            return;
        }

        const root = document.documentElement;
        root.dataset.hasSos = 'true';

        return () => {
            delete root.dataset.hasSos;
        };
    }, [hasTopStrip]);

    // Alt+S jumps straight to SOS without ever being blocked by form guards.
    useEffect(() => {
        if (incidents.length === 0) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (
                event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                event.key.toLowerCase() === 's'
            ) {
                event.preventDefault();
                onOpen();
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [incidents.length, onOpen]);

    const strip =
        incidents.length > 0 ? describeSosStrip(incidents, effectiveNow) : null;
    const escalation =
        incidents.length > 0
            ? describeSosEscalation(incidents, effectiveNow)
            : null;
    const lead = leadIncident(incidents);
    const finalWarningLeadId =
        escalation?.phase === 'final-30s' && lead ? lead.id : null;
    const otherRepeat = lead
        ? describeOtherSosRepeat(incidents, lead.id, effectiveNow)
        : null;
    const announcement = useSosAnnouncement(incidents, finalWarningLeadId);
    const segments =
        strip && escalation
            ? stripSegments(
                  incidents,
                  allAcknowledged,
                  escalation.countdownLabel,
                  escalation.escalatedCopy,
                  effectiveNow,
              )
            : null;

    const summary = strip
        ? [
              strip.what,
              strip.detail,
              // The state is said during the countdown too, not only after it.
              strip.status,
              escalation?.countdownLabel ?? '',
              escalation?.escalatedCopy ?? '',
              strip.more > 0
                  ? [`+${strip.more} more`, otherRepeat]
                        .filter(Boolean)
                        .join(', ')
                  : '',
          ]
              .filter(Boolean)
              .join(' · ')
        : '';

    const regionLabel = allAcknowledged
        ? 'Acknowledged emergency alert'
        : 'Active emergency alert';

    return (
        <>
            <div
                role="alert"
                aria-live="assertive"
                aria-atomic="true"
                className="sr-only"
            >
                {announcement}
            </div>

            {strip && compact && (
                <div
                    id="sos-alert-strip"
                    role="region"
                    aria-label={regionLabel}
                    tabIndex={-1}
                    data-sos-state={allAcknowledged ? 'acknowledged' : 'active'}
                    data-sos-phase="collapsed"
                    className="shrink-0"
                >
                    <button
                        type="button"
                        onClick={onOpen}
                        title={summary}
                        aria-label={`${incidents.length > 1 ? `SOS ${incidents.length} · ` : ''}${summary}. ${incidents.length === 1 ? 'Open SOS incident' : `Open SOS incidents (${incidents.length})`}`}
                        className={cn(
                            'inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white shadow-xs transition hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring min-[840px]:h-8 min-[840px]:min-h-8',
                            escalation?.phase === 'final-30s'
                                ? 'bg-sos-final ring-2 ring-white ring-inset'
                                : 'bg-danger-solid',
                        )}
                    >
                        <Siren
                            className={cn(
                                'size-3.5 shrink-0',
                                (escalation?.phase === 'escalating' ||
                                    escalation?.phase === 'final-30s') &&
                                    'sos-escalating-icon',
                            )}
                            aria-hidden="true"
                        />
                        <span>SOS</span>
                        {incidents.length > 1 && (
                            <>
                                {' '}
                                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
                                    {incidents.length}
                                </span>
                            </>
                        )}
                    </button>
                </div>
            )}

            {strip && !compact && escalation && segments && (
                <div
                    ref={setStripElement}
                    id="sos-alert-strip"
                    role="region"
                    aria-label={regionLabel}
                    tabIndex={-1}
                    data-sos-state={allAcknowledged ? 'acknowledged' : 'active'}
                    data-sos-phase={escalation.phase}
                    className={cn(
                        'fixed inset-x-0 top-0 z-(--z-sos) flex items-center justify-between gap-3 px-4 py-1 text-xs text-white min-[840px]:py-0',
                        escalation.phase === 'final-30s'
                            ? 'bg-sos-final ring-2 ring-white ring-inset'
                            : 'bg-danger-solid',
                        allAcknowledged
                            ? 'min-h-11 min-[840px]:h-6 min-[840px]:min-h-6'
                            : 'min-h-11 min-[840px]:h-10 min-[840px]:min-h-10',
                    )}
                >
                    <div
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 min-[840px]:flex-nowrap min-[840px]:gap-2.5"
                        title={segments.fullMessage}
                    >
                        <span className="inline-flex shrink-0 items-center gap-2 font-bold whitespace-nowrap">
                            <Siren
                                className={cn(
                                    'size-4 shrink-0',
                                    (escalation.phase === 'escalating' ||
                                        escalation.phase === 'final-30s') &&
                                        'sos-escalating-icon',
                                )}
                                aria-hidden="true"
                            />
                            <span>{segments.stateLabel}</span>
                        </span>
                        {segments.urgentCue && (
                            <span
                                data-sos-urgent-cue="true"
                                className="shrink-0 rounded bg-white/15 px-2 py-0.5 font-bold whitespace-nowrap tabular-nums"
                            >
                                {segments.urgentCue}
                            </span>
                        )}
                        <span
                            className={cn(
                                // A phone gives this two lines of its own, under
                                // the state line. The one-line desktop bar cuts at
                                // a whole word.
                                'order-last min-w-0 basis-full leading-4 break-words max-[840px]:line-clamp-2 min-[840px]:order-none min-[840px]:h-4 min-[840px]:flex-1 min-[840px]:basis-0 min-[840px]:overflow-hidden',
                                allAcknowledged
                                    ? 'font-medium'
                                    : 'font-semibold',
                            )}
                        >
                            {segments.repeatContext && (
                                <span>
                                    {segments.repeatContext}
                                    {' · '}
                                </span>
                            )}
                            {segments.primaryContext}
                            {segments.secondaryContext && (
                                <span
                                    className={cn(
                                        // Acknowledged, it is who took it:
                                        // a phone leaves that to the incident.
                                        allAcknowledged &&
                                            'hidden min-[840px]:inline',
                                    )}
                                >
                                    {' · '}
                                    {segments.secondaryContext}
                                </span>
                            )}
                            {segments.locationContext && (
                                <span className="min-[840px]:hidden xl:inline">
                                    {' · '}
                                    {segments.locationContext}
                                </span>
                            )}
                        </span>
                        {strip.more > 0 && (
                            <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 font-semibold whitespace-nowrap tabular-nums">
                                +{strip.more} more
                                {otherRepeat && (
                                    <span className="hidden xl:inline">
                                        , {otherRepeat}
                                    </span>
                                )}
                            </span>
                        )}
                    </div>

                    {!onOpenHidden && (
                        <button
                            type="button"
                            onClick={onOpen}
                            title={summary}
                            aria-label={`${summary}. ${incidents.length === 1 ? 'Open SOS incident' : `Open SOS incidents (${incidents.length})`}`}
                            className={cn(
                                'inline-flex shrink-0 items-center justify-center rounded-lg bg-white text-xs font-semibold text-[#912018] transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
                                'min-h-11 min-w-11 px-3 min-[840px]:min-w-0',
                                allAcknowledged
                                    ? 'min-[840px]:h-5 min-[840px]:min-h-5 min-[840px]:px-2'
                                    : 'min-[840px]:h-7 min-[840px]:min-h-7 min-[840px]:w-[94px]',
                            )}
                        >
                            Open SOS
                        </button>
                    )}
                </div>
            )}
        </>
    );
}
