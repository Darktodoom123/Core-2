import { clockTime, formatWorkWindow } from '@/lib/formatters';
import type {
    CandidateDayJobViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

function jobText({ reference, starts_at, ends_at }: CandidateDayJobViewModel) {
    if (starts_at === null || ends_at === null) {
        return `${reference}, time not set`;
    }

    const start = new Date(starts_at);
    const end = new Date(ends_at);

    return start.toDateString() === end.toDateString()
        ? `${reference} ${clockTime(start)}–${clockTime(end)}`
        : `${reference} ${formatWorkWindow(starts_at, ends_at)}`;
}

/** "On a job now: DSP-…" and "Also that day: DSP-… 09:00–12:00". */
export function CandidateDay({
    candidate,
}: {
    candidate: PersonnelCandidateViewModel;
}) {
    const jobs = candidate.jobs_that_day ?? [];
    const more = (candidate.jobs_that_day_total ?? jobs.length) - jobs.length;

    return (
        <>
            {candidate.on_job_now && (
                <p className="text-xs leading-5 break-words text-warning-strong">
                    On a job now: {candidate.on_job_now.reference}
                </p>
            )}
            {jobs.length > 0 && (
                <p className="text-xs leading-5 break-words text-ink">
                    Also that day: {jobs.map(jobText).join('; ')}
                    {more > 0 && ` and ${more} more`}
                </p>
            )}
        </>
    );
}
