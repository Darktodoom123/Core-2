import { useEffect, useMemo, useRef, useState } from 'react';
import type { SosIncidentViewModel } from '@/types/workspace';

/**
 * The text for an assertive live region about unresolved SOS incidents. It
 * changes only when the set of incidents or their states change, so a ticking
 * age is not read out again and again.
 */
export function useSosAnnouncement(
    incidents: SosIncidentViewModel[],
    finalWarningLeadId: string | null = null,
): string {
    const [announcement, setAnnouncement] = useState('');
    const incidentSignature = useMemo(
        () =>
            incidents
                .map((incident) => `${incident.id}:${incident.status.value}`)
                .join('|'),
        [incidents],
    );
    const previousSignatureRef = useRef<string | null>(null);
    const announcedFinalRef = useRef<Set<string>>(new Set());

    // Announce only when the set of incidents or their states change, or once
    // when an unacknowledged incident enters the final 30 s window.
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
        const baseAnnouncement = `${count} unresolved emergency ${count === 1 ? 'incident' : 'incidents'}.${escalated > 0 ? ` ${escalated} escalated.` : ''}`;
        const finalWarningMessage =
            'Emergency escalation in less than 30 seconds. Open SOS to acknowledge.';
        const shouldAnnounceFinal =
            finalWarningLeadId !== null &&
            !announcedFinalRef.current.has(finalWarningLeadId);

        if (shouldAnnounceFinal && finalWarningLeadId !== null) {
            announcedFinalRef.current.add(finalWarningLeadId);
        }

        const signatureChanged =
            previousSignatureRef.current !== incidentSignature;

        if (signatureChanged || shouldAnnounceFinal) {
            const nextAnnouncement =
                signatureChanged && shouldAnnounceFinal
                    ? `${baseAnnouncement} ${finalWarningMessage}`
                    : signatureChanged
                      ? baseAnnouncement
                      : finalWarningMessage;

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
    }, [finalWarningLeadId, incidentSignature, incidents]);

    return announcement;
}
