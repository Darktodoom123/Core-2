import { Siren } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';
import { describeSosEscalation, describeSosStrip } from './sos-helpers';
import { useSosAnnouncement } from './use-sos-announcement';

interface SosTopStripProps {
    incidents: SosIncidentViewModel[];
    onOpen: () => void;
    compact?: boolean;
    nowOverride?: number;
    /** On the SOS incident page itself the strip shows the timer only, without a link to the same page. */
    onOpenHidden?: boolean;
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

/**
 * v3 strip line: "Critical asset malfunction · DEF-CRN-5002 · Alex Reyes · Warehouse 3 · Escalates in 1:35",
 * or, once acknowledged: "SOS acknowledged by Elena Morales · DEF-CRN-5002 · resolve it in the incident".
 */
export function stripMessage(
    incidents: ReadonlyArray<SosIncidentViewModel>,
    allAcknowledged: boolean,
    countdownLabel: string | null,
    escalatedCopy: string | null,
): string {
    const lead = leadIncident(incidents);

    if (!lead) {
        return '';
    }

    const subject = lead.asset?.code ?? lead.dispatch?.reference ?? null;

    if (allAcknowledged) {
        return [
            lead.acknowledged_by
                ? `SOS acknowledged by ${lead.acknowledged_by.name}`
                : 'SOS acknowledged',
            subject,
            'resolve it in the incident',
        ]
            .filter(Boolean)
            .join(' · ');
    }

    const where =
        lead.dispatch?.site ??
        lead.location?.place?.primary ??
        lead.location?.context ??
        null;

    return [
        lead.category.label,
        subject,
        lead.worker.name,
        where,
        countdownLabel ? capitalise(countdownLabel) : escalatedCopy,
    ]
        .filter(Boolean)
        .join(' · ');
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
    const [now, setNow] = useState(() => Date.now());
    const allAcknowledged =
        incidents.length > 0 &&
        incidents.every((incident) => incident.status.value === 'acknowledged');
    const effectiveNow = nowOverride ?? now;
    const hasTopStrip = !compact && sosStripHeight(incidents) !== '0px';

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

    // Tick every second while counting down escalation, or every 15s once acknowledged.
    useEffect(() => {
        if (incidents.length === 0 || nowOverride !== undefined) {
            return;
        }

        const intervalMs = allAcknowledged ? 15_000 : 1_000;
        const timer = window.setInterval(() => setNow(Date.now()), intervalMs);

        return () => window.clearInterval(timer);
    }, [allAcknowledged, incidents.length, nowOverride]);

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
    const finalWarningLeadId =
        escalation?.phase === 'final-30s' && incidents[0]
            ? incidents[0].id
            : null;
    const announcement = useSosAnnouncement(incidents, finalWarningLeadId);

    const summary = strip
        ? [
              strip.what,
              strip.detail,
              escalation?.countdownLabel ?? strip.status,
              escalation?.escalatedCopy ?? '',
              strip.more > 0 ? `+${strip.more} more` : '',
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

            {strip && !compact && escalation && (
                <div
                    id="sos-alert-strip"
                    role="region"
                    aria-label={regionLabel}
                    tabIndex={-1}
                    data-sos-state={allAcknowledged ? 'acknowledged' : 'active'}
                    data-sos-phase={escalation.phase}
                    className={cn(
                        'fixed inset-x-0 top-0 z-(--z-sos) flex items-center justify-between gap-3 pr-4 pl-4 text-xs text-white',
                        escalation.phase === 'final-30s'
                            ? 'bg-sos-final ring-2 ring-white ring-inset'
                            : 'bg-danger-solid',
                        allAcknowledged
                            ? 'h-11 min-[840px]:h-6'
                            : 'h-11 min-[840px]:h-10',
                    )}
                >
                    <div className="flex min-w-0 items-center">
                        <Siren
                            className={cn(
                                'size-4 shrink-0',
                                (escalation.phase === 'escalating' ||
                                    escalation.phase === 'final-30s') &&
                                    'sos-escalating-icon',
                            )}
                            aria-hidden="true"
                        />
                        <span className="ml-2 shrink-0 font-bold">
                            {allAcknowledged
                                ? 'Acknowledged'
                                : escalation.phase === 'escalated'
                                  ? 'Escalated SOS'
                                  : 'Active SOS'}
                        </span>
                        <span
                            className={cn(
                                'truncate',
                                allAcknowledged
                                    ? 'ml-[25px] font-medium'
                                    : 'ml-5 font-semibold',
                            )}
                        >
                            {stripMessage(
                                incidents,
                                allAcknowledged,
                                escalation.countdownLabel,
                                escalation.escalatedCopy,
                            )}
                        </span>
                        {strip.more > 0 && (
                            <span className="ml-2 shrink-0 rounded bg-white/20 px-1.5 py-0.5 font-semibold tabular-nums">
                                +{strip.more} more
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
