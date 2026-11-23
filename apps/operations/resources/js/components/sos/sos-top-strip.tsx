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
}: SosTopStripProps) {
    const [now, setNow] = useState(() => Date.now());
    const allAcknowledged =
        incidents.length > 0 &&
        incidents.every((incident) => incident.status.value === 'acknowledged');
    const effectiveNow = nowOverride ?? now;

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
                        aria-label={`${summary}. ${incidents.length === 1 ? 'Open incident' : `Open incidents (${incidents.length})`}`}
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
                            <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
                                {incidents.length}
                            </span>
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
                        'fixed inset-x-0 top-0 z-[60] flex items-center justify-between gap-3 border-b border-black/20 px-3 text-xs font-medium text-danger-contrast shadow-xs min-[840px]:px-4',
                        escalation.phase === 'final-30s'
                            ? 'bg-sos-final ring-2 ring-white ring-inset'
                            : 'bg-danger-solid',
                        allAcknowledged
                            ? 'h-11 min-[840px]:h-6'
                            : 'h-11 min-[840px]:h-10',
                    )}
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <Siren
                            className={cn(
                                'size-4 shrink-0',
                                (escalation.phase === 'escalating' ||
                                    escalation.phase === 'final-30s') &&
                                    'sos-escalating-icon',
                            )}
                            aria-hidden="true"
                        />
                        <span className="shrink-0 font-bold tracking-wide uppercase">
                            {allAcknowledged
                                ? 'Acknowledged'
                                : escalation.phase === 'escalated'
                                  ? 'Escalated SOS'
                                  : 'Active SOS'}
                        </span>
                        <span className="truncate font-semibold">
                            {strip.what.replace(/^SOS:\s*/i, '')}
                        </span>
                        {strip.detail && (
                            <span className="hidden truncate opacity-90 sm:inline">
                                · {strip.detail}
                            </span>
                        )}
                        <span className="hidden shrink-0 opacity-90 sm:inline">
                            · {escalation.countdownLabel ?? strip.status}
                        </span>
                        {escalation.escalatedCopy && (
                            <span className="hidden truncate opacity-90 xl:inline">
                                · {escalation.escalatedCopy}
                            </span>
                        )}
                        {strip.more > 0 && (
                            <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-xs font-semibold tabular-nums">
                                +{strip.more} more
                            </span>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={onOpen}
                        title={summary}
                        aria-label={`${summary}. ${incidents.length === 1 ? 'Open incident' : `Open incidents (${incidents.length})`}`}
                        className={cn(
                            'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md bg-white px-2.5 text-xs font-semibold text-[#912018] shadow-xs transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white min-[840px]:min-w-0',
                            allAcknowledged
                                ? 'min-[840px]:min-h-5 min-[840px]:px-2 min-[840px]:py-0 min-[840px]:leading-5'
                                : 'min-[840px]:min-h-7 min-[840px]:px-3 min-[840px]:py-1',
                        )}
                    >
                        Open SOS
                    </button>
                </div>
            )}
        </>
    );
}
