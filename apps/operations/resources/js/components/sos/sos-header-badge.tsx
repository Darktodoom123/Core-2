import { Siren } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SosIncidentViewModel } from '@/types/workspace';
import { describeSosStrip } from './sos-helpers';
import { useSosAnnouncement } from './use-sos-announcement';

interface SosHeaderBadgeProps {
    incidents: SosIncidentViewModel[];
    onOpen: () => void;
}

/**
 * The compact red SOS badge in the page header while any SOS is unresolved
 * (Design.md, "Web redesign v2"). It replaces the full-width banner: no
 * dismiss, no timeout, and a new or changed incident is still announced.
 */
export function SosHeaderBadge({ incidents, onOpen }: SosHeaderBadgeProps) {
    const [now, setNow] = useState(() => Date.now());
    const announcement = useSosAnnouncement(incidents);

    // Keeps the age in the label current.
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 15_000);

        return () => window.clearInterval(timer);
    }, []);

    if (incidents.length === 0) {
        return (
            <div className="sr-only" role="alert" aria-live="assertive">
                {announcement}
            </div>
        );
    }

    const strip = describeSosStrip(incidents, now);
    const summary = [
        strip.what,
        strip.detail,
        strip.status,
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
                type="button"
                onClick={onOpen}
                title={summary}
                aria-label={`${summary}. ${incidents.length === 1 ? 'Open incident' : `Open incidents (${incidents.length})`}`}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-danger-solid px-3 text-xs font-bold text-danger-contrast ring-2 ring-danger/25 transition-colors hover:bg-danger-strong focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none min-[840px]:min-h-9 min-[840px]:min-w-0"
            >
                <Siren className="size-4" aria-hidden="true" />
                <span>SOS</span>
                {incidents.length > 1 && (
                    <span className="tabular-nums">{incidents.length}</span>
                )}
            </button>
        </>
    );
}
