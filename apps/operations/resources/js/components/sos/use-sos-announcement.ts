import { useEffect, useMemo, useRef, useState } from 'react';
import type { SosIncidentViewModel } from '@/types/workspace';
import { formatSosPressTime } from './sos-helpers';

/**
 * The text for an assertive live region about unresolved SOS incidents. It
 * changes only when the set of incidents or their states change or SOS is pressed
 * again, so a ticking age is not read out again and again.
 */
export function useSosAnnouncement(
    incidents: SosIncidentViewModel[],
    finalWarningLeadId: string | null = null,
): string {
    const [announcement, setAnnouncement] = useState('');
    const incidentSignature = useMemo(
        () =>
            incidents
                .map((incident) =>
                    [
                        incident.id,
                        incident.status.value,
                        incident.last_repeat_at ?? '',
                    ].join(':'),
                )
                .join('|'),
        [incidents],
    );
    const previousSignatureRef = useRef<string | null>(null);
    const announcedFinalRef = useRef<Set<string>>(new Set());
    const announcedRepeatsRef = useRef<Set<string>>(new Set());

    // Announce only when the set of incidents or their states change, when SOS
    // is pressed again, or once when an unacknowledged incident enters the
    // final 30 s window. A reopened incident has a new deadline to warn about.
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
        const repeats = incidents.filter(
            (incident) =>
                incident.last_repeat_at &&
                incident.status.value !== 'acknowledged' &&
                !announcedRepeatsRef.current.has(
                    `${incident.id}:${incident.last_repeat_at}`,
                ),
        );
        const repeatAnnouncement = repeats
            .map(
                (incident) =>
                    `${incident.worker.name} pressed SOS again at ${formatSosPressTime(incident.last_repeat_at!)}. `,
            )
            .join('');
        repeats.forEach((incident) =>
            announcedRepeatsRef.current.add(
                `${incident.id}:${incident.last_repeat_at}`,
            ),
        );
        const baseAnnouncement = `${repeatAnnouncement}${count} unresolved emergency ${count === 1 ? 'incident' : 'incidents'}.${escalated > 0 ? ` ${escalated} escalated.` : ''}`;
        const finalWarningMessage =
            'Emergency escalation in less than 30 seconds. Open SOS to acknowledge.';
        const finalWarningKey =
            finalWarningLeadId === null
                ? null
                : `${finalWarningLeadId}:${incidents.find((incident) => incident.id === finalWarningLeadId)?.escalation_due_at ?? ''}`;
        const shouldAnnounceFinal =
            finalWarningKey !== null &&
            !announcedFinalRef.current.has(finalWarningKey);

        if (shouldAnnounceFinal) {
            announcedFinalRef.current.add(finalWarningKey);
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
