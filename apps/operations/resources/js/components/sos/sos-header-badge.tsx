import { Siren } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SosIncidentViewModel } from '@/types/workspace';
import {
    describeSosEscalation,
    describeSosStrip,
    formatSosMinutes,
} from './sos-helpers';
import { useSosAnnouncement } from './use-sos-announcement';

interface SosHeaderBadgeProps {
    incidents: SosIncidentViewModel[];
    onOpen: () => void;
}

const SOS_URGENCY: Record<string, number> = {
    escalated: 0,
    active: 1,
    acknowledged: 2,
    resolved: 3,
    cancelled: 3,
};

function leadSosIncident(
    incidents: ReadonlyArray<SosIncidentViewModel>,
): SosIncidentViewModel | undefined {
    return [...incidents].sort(
        (left, right) =>
            (SOS_URGENCY[left.status.value] ?? 9) -
                (SOS_URGENCY[right.status.value] ?? 9) ||
            new Date(left.received_at).getTime() -
                new Date(right.received_at).getTime(),
    )[0];
}

function formatPillAge(receivedAt: string, now: number): string {
    const minutesLabel = formatSosMinutes(receivedAt, now);

    return minutesLabel
        .replace(' min', ' m')
        .replace(' h ', 'h ')
        .replace('just now', 'now');
}

/**
 * Penpot Pages 2–4 crimson header SOS pill (`SOS · DEF-CRN-5002 · 2 m`).
 * Replaces the full-width top strip while preserving the `Alt+S` shortcut,
 * `#sos-alert-strip` jump target, live age ticker, and assertive announcements.
 */
export function SosHeaderBadge({ incidents, onOpen }: SosHeaderBadgeProps) {
    const [now, setNow] = useState(() => Date.now());
    const announcement = useSosAnnouncement(incidents);

    // Tick every 1s while an unacknowledged incident is live so escalation age/state stays exact.
    const hasUnacknowledged = incidents.some(
        (incident) => incident.status.value !== 'acknowledged',
    );

    useEffect(() => {
        if (incidents.length === 0) {
            return;
        }

        const intervalMs = hasUnacknowledged ? 1_000 : 15_000;
        const timer = window.setInterval(() => setNow(Date.now()), intervalMs);

        return () => window.clearInterval(timer);
    }, [hasUnacknowledged, incidents.length]);

    // Global Alt+S keyboard shortcut to jump directly to active SOS.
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

    if (incidents.length === 0) {
        return (
            <div className="sr-only" role="alert" aria-live="assertive">
                {announcement}
            </div>
        );
    }

    const lead = leadSosIncident(incidents);
    const strip = describeSosStrip(incidents, now);
    const escalation = describeSosEscalation(incidents, now);
    const identifier =
        lead?.asset?.code ??
        lead?.dispatch?.reference ??
        lead?.worker.name ??
        'Active';
    const pillAge = lead ? formatPillAge(lead.received_at, now) : '';
    const summary = [
        strip.what,
        strip.detail,
        strip.status,
        escalation.countdownLabel,
        strip.more > 0 ? `+${strip.more} more` : '',
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <>
            <div
                className="sr-only"
                role="alert"
                aria-live="assertive"
                aria-atomic="true"
            >
                {announcement}
            </div>
            <button
                id="sos-alert-strip"
                type="button"
                data-sos-pill="true"
                data-sos-phase={escalation.phase}
                onClick={onOpen}
                title={`${summary} (Alt+S)`}
                aria-label={`${summary}. ${incidents.length === 1 ? 'Open SOS incident' : `Open SOS incidents (${incidents.length})`}`}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-danger-solid px-3.5 text-xs font-semibold text-white shadow-(--shadow-control) transition-colors hover:bg-sos-final focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-solid min-[840px]:min-h-[34px]"
            >
                <Siren
                    className={
                        escalation.phase === 'escalating' ||
                        escalation.phase === 'final-30s' ||
                        escalation.phase === 'escalated'
                            ? 'sos-escalating-icon size-3.5 shrink-0'
                            : 'size-3.5 shrink-0'
                    }
                    aria-hidden="true"
                />
                <span className="whitespace-nowrap">SOS</span>
                <span
                    className="hidden max-w-[14rem] truncate sm:inline"
                    aria-hidden="true"
                >
                    · {identifier}
                    {pillAge ? ` · ${pillAge}` : ''}
                </span>
                {incidents.length > 1 && (
                    <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] leading-none font-bold tabular-nums">
                        +{incidents.length - 1}
                    </span>
                )}
            </button>
        </>
    );
}
