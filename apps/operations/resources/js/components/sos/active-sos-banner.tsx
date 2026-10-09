import { Siren } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SosIncidentViewModel } from '@/types/workspace';
import { describeSosStrip } from './sos-helpers';

interface ActiveSosBannerProps {
    incidents: SosIncidentViewModel[];
    onOpenQueue: () => void;
}

/**
 * One red line while any SOS is unresolved: what, who, where, age and state,
 * with Open incident. It has no dismiss and no timeout; on narrow screens it
 * stays pinned under the header.
 */
export function ActiveSosBanner({
    incidents,
    onOpenQueue,
}: ActiveSosBannerProps) {
    const [now, setNow] = useState(() => Date.now());
    const [announcement, setAnnouncement] = useState('');
    const incidentSignature = useMemo(
        () =>
            incidents
                .map((incident) => `${incident.id}:${incident.status.value}`)
                .join('|'),
        [incidents],
    );
    const previousSignatureRef = useRef<string | null>(null);

    // Keeps the age current; the strip itself never hides on a timer.
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 15_000);

        return () => window.clearInterval(timer);
    }, []);

    // Announce only when the set of incidents or their states change, so the
    // ticking age is not read out again and again.
    useEffect(() => {
        let announcementTimer: number | undefined;

        if (!incidentSignature) {
            announcementTimer = window.setTimeout(() => setAnnouncement(''), 0);
            previousSignatureRef.current = null;

            return () => {
                if (announcementTimer !== undefined) {
                    window.clearTimeout(announcementTimer);
                }
            };
        }

        const count = incidents.length;
        const escalated = incidents.filter(
            (incident) => incident.status.value === 'escalated',
        ).length;
        const nextAnnouncement = `${count} unresolved emergency ${count === 1 ? 'incident' : 'incidents'}.${escalated > 0 ? ` ${escalated} escalated.` : ''}`;

        if (previousSignatureRef.current !== incidentSignature) {
            announcementTimer = window.setTimeout(
                () => setAnnouncement(nextAnnouncement),
                0,
            );
        }

        previousSignatureRef.current = incidentSignature;

        return () => {
            if (announcementTimer !== undefined) {
                window.clearTimeout(announcementTimer);
            }
        };
    }, [incidentSignature, incidents]);

    if (incidents.length === 0) {
        return null;
    }

    const strip = describeSosStrip(incidents, now);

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
            <section
                aria-label="Unresolved emergency"
                className="z-20 flex min-h-11 items-center gap-3 bg-danger-solid px-4 py-1.5 text-danger-contrast max-[839px]:sticky max-[839px]:top-[4.5rem] md:px-6"
            >
                <Siren className="size-5 shrink-0" aria-hidden="true" />
                <p className="min-w-0 flex-1 text-sm leading-5">
                    <span className="font-semibold">{strip.what}</span>
                    {strip.detail && (
                        <span className="hidden sm:inline">
                            {' '}
                            · {strip.detail}
                        </span>
                    )}{' '}
                    · {strip.status}
                    {strip.more > 0 && ` · +${strip.more} more`}
                </p>
                <button
                    type="button"
                    onClick={onOpenQueue}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-white px-3 text-sm font-semibold text-danger-strong transition-colors hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-danger-solid focus-visible:outline-none lg:min-h-9 dark:text-danger-solid"
                >
                    {incidents.length === 1
                        ? 'Open incident'
                        : `Open incidents (${incidents.length})`}
                </button>
            </section>
        </>
    );
}
