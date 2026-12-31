import { Siren } from 'lucide-react';
import { createContext, useContext, useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';

const NO_INCIDENTS: ReadonlyArray<SosIncidentViewModel> = [];

/** The same open incidents the SOS strip shows, provided by the workspace shell. */
export const ActiveSosContext =
    createContext<ReadonlyArray<SosIncidentViewModel>>(NO_INCIDENTS);

interface SosSubject {
    workerId?: number | null;
    assetId?: number | null;
    /** The job a unit is out on: the phone may not name the unit itself. */
    jobId?: number | null;
}

function isPartOf(
    incident: SosIncidentViewModel,
    { workerId, assetId, jobId }: SosSubject,
): boolean {
    if (workerId != null) {
        return incident.worker.id === workerId;
    }

    if (incident.asset) {
        return incident.asset.id === assetId;
    }

    return (
        (jobId != null && incident.dispatch?.id === jobId) ||
        (incident.dispatch?.units ?? []).some((unit) => unit.id === assetId)
    );
}

/** The jobs that have an SOS nobody has resolved yet. */
export function useSosJobIds(): ReadonlySet<number> {
    const incidents = useContext(ActiveSosContext);

    return useMemo(
        () =>
            new Set(
                incidents
                    .map((incident) => incident.dispatch?.id)
                    .filter((id): id is number => id !== undefined),
            ),
        [incidents],
    );
}

const MARK_CLASS =
    'inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong';

/** Marks a job that has an SOS nobody has resolved yet. */
export function JobSosMark({ jobId }: { jobId: number }) {
    if (!useSosJobIds().has(jobId)) {
        return null;
    }

    return (
        <span className={MARK_CLASS}>
            <Siren className="size-3 shrink-0" aria-hidden="true" />
            SOS active
        </span>
    );
}

/** Marks a person or unit that is part of an SOS nobody has resolved yet. */
export function ActiveSosMark({
    className,
    ...subject
}: SosSubject & { className?: string }) {
    const incidents = useContext(ActiveSosContext);
    const incident = incidents.find((item) => isPartOf(item, subject));

    if (!incident) {
        return null;
    }

    // A unit matched through its job is not known to be the cause.
    const throughJob = subject.workerId == null && !incident.asset;

    return (
        <span className={cn(MARK_CLASS, className)}>
            <Siren className="size-3 shrink-0" aria-hidden="true" />
            {throughJob ? 'SOS active on this job' : 'SOS active'}
        </span>
    );
}
