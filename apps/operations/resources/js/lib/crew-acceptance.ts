import type { DispatchJobViewModel } from '@/types/workspace';

type AcceptanceSource = Pick<
    DispatchJobViewModel,
    'personnel_assignments' | 'declined_assignments'
>;

export interface CrewAcceptance {
    names: string[];
    /** When the last of them answered. */
    at: string | null;
}

/**
 * The crew accept on their own assignments while the job stays "dispatched"
 * until the trip starts. Null while anyone has not answered or a decline has
 * no replacement.
 */
export function crewAcceptance(job: AcceptanceSource): CrewAcceptance | null {
    const crew = job.personnel_assignments;

    if (
        crew.length === 0 ||
        (job.declined_assignments?.length ?? 0) > 0 ||
        crew.some((person) => person.response_status.value !== 'accepted')
    ) {
        return null;
    }

    const answered = crew
        .map((person) => person.responded_at)
        .filter((value): value is string => Boolean(value))
        .sort((left, right) => Date.parse(left) - Date.parse(right));

    return {
        names: crew.map((person) => person.name),
        at: answered[answered.length - 1] ?? null,
    };
}
