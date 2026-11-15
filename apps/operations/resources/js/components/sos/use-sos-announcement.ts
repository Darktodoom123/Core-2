import { useEffect, useMemo, useRef, useState } from 'react';
import type { SosIncidentViewModel } from '@/types/workspace';

/**
 * The text for an assertive live region about unresolved SOS incidents. It
 * changes only when the set of incidents or their states change, so a ticking
 * age is not read out again and again.
 */
export function useSosAnnouncement(incidents: SosIncidentViewModel[]): string {
    const [announcement, setAnnouncement] = useState('');
    const incidentSignature = useMemo(
        () =>
            incidents
                .map((incident) => `${incident.id}:${incident.status.value}`)
                .join('|'),
        [incidents],
    );
    const previousSignatureRef = useRef<string | null>(null);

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

    return announcement;
}
