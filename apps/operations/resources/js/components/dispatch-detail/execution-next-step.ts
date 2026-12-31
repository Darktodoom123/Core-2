import {
    hasCause,
    plannedTime,
} from '@/components/workspace/dispatch-desk/dispatch-attention';
import { crewAcceptance } from '@/lib/crew-acceptance';
import { formatDateTime } from '@/lib/formatters';
import type { DispatchDetailPageProps } from '@/types/workspace';

type Job = DispatchDetailPageProps['job'];
type Execution = NonNullable<DispatchDetailPageProps['execution']>;

/** The field sequence, in order. A status never implies an arrival time. */
const FIELD_STEPS = [
    ['dispatched', 'Dispatched'],
    ['accepted', 'Accepted'],
    ['en_route', 'En route'],
    ['arrived', 'Arrived'],
    ['working', 'Working'],
    ['completed', 'Completed'],
] as const;

const MINUTE = 60_000;

export function isRunning(status: string): boolean {
    return (
        status !== 'completed' &&
        FIELD_STEPS.some(([value]) => value === status)
    );
}

function dispatchedNextStep(job: Job, waitingFor: string[]): string {
    if (waitingFor.length > 0) {
        return `Waiting for ${waitingFor.join(', ')} to accept the job in the field app.`;
    }

    const accepted = crewAcceptance(job);

    if (accepted) {
        return `${accepted.names.join(', ')} accepted. Next, the crew starts the trip to the site.`;
    }

    const declined = job.declined_assignments ?? [];

    return declined.length > 0
        ? `Add a replacement for ${declined.map((person) => person.name).join(', ')}, who declined.`
        : 'Waiting for the crew to accept the job in the field app.';
}

/** Past its planned start, nobody has set off and nobody reported why. */
export function isSilentlyLate(job: Job, execution: Execution): boolean {
    return (
        ['dispatched', 'accepted'].includes(execution.status.value) &&
        hasCause(job, 'not_started') &&
        (execution.delays?.length ?? 0) === 0
    );
}

/** Only recorded facts; the person to check with is named, no number is held. */
function lateNextStep(
    job: Job,
    waitingFor: string[],
    canReassign: boolean,
): string {
    const names = job.personnel_assignments.map((person) => person.name);
    const declined = job.declined_assignments ?? [];
    const reassign = canReassign ? ', or reassign the job' : '';
    const check = `Call or check with ${names.join(' or ')}${reassign}.`;

    if (declined.length > 0) {
        return `No delay has been reported. Add a replacement for ${declined.map((person) => person.name).join(', ')}, who declined.`;
    }

    if (names.length === 0) {
        return 'No delay has been reported and no crew is on the job.';
    }

    if (waitingFor.length > 0) {
        return `No delay has been reported. ${waitingFor.join(' and ')} ${waitingFor.length === 1 ? 'has' : 'have'} not accepted yet. ${check}`;
    }

    const at = crewAcceptance(job)?.at;

    return `No delay has been reported. ${names.join(' and ')} accepted${at ? ` at ${plannedTime(at, Date.now())}` : ''}. ${check}`;
}

/** What the job is waiting for now, and who does it. */
export function executionNextStep(
    job: Job,
    execution: Execution,
    canReassign = false,
): string {
    const waitingFor = job.personnel_assignments
        .filter((person) => person.response_status.value === 'pending')
        .map((person) => person.name);

    if (isSilentlyLate(job, execution)) {
        return lateNextStep(job, waitingFor, canReassign);
    }

    switch (execution.status.value) {
        case 'dispatched':
            return dispatchedNextStep(job, waitingFor);
        case 'accepted':
            return 'The crew accepted. Next, they start the trip to the site.';
        case 'en_route':
            return 'The crew is on the way. Next, they record their arrival at the site.';
        case 'arrived':
            return 'The crew is on site. Next, they start the work.';
        case 'working':
            return `${(execution.delays?.length ?? 0) > 0 ? 'Working, delayed' : 'Work is under way'}. Next, the crew completes the job and records how it finished.`;
        case 'completed':
            return `Finished: ${formatDateTime(job.completed_at ?? null, 'time not recorded')}.`;
        default:
            return `The job is ${execution.status.label.toLowerCase()}.`;
    }
}

export interface ProgressStep {
    value: string;
    label: string;
    state: 'reached' | 'current' | 'ahead';
    recordedAt: string | null;
}

/** Each field step with its recorded time; a reached step may have none. */
export function progressSteps(job: Job, execution: Execution): ProgressStep[] {
    const accepted = crewAcceptance(job);
    const reached =
        execution.status.value === 'dispatched' && accepted
            ? 'accepted'
            : execution.status.value;
    const current = FIELD_STEPS.findIndex(([value]) => value === reached);

    return FIELD_STEPS.map(([value, label], index) => {
        const recorded = execution.milestones.filter(
            (milestone) => milestone.status.value === value,
        );

        // Without a field record these two still have a time of their own.
        const otherwise =
            (value === 'accepted' && accepted?.at) ||
            (value === 'completed' && job.completed_at) ||
            null;

        return {
            value,
            label,
            state:
                index === current
                    ? 'current'
                    : index < current
                      ? 'reached'
                      : 'ahead',
            recordedAt: recorded[recorded.length - 1]?.recorded_at ?? otherwise,
        };
    });
}

/** "5 min ago", "2 h 10 min ago", "3 days ago"; null when no time is recorded. */
export function ageLabel(
    value: string | null,
    now: Date = new Date(),
): string | null {
    const since = value === null ? NaN : new Date(value).getTime();

    if (Number.isNaN(since)) {
        return null;
    }

    const minutes = Math.max(0, Math.floor((now.getTime() - since) / MINUTE));

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
        const rest = minutes % 60;

        return rest > 0 ? `${hours} h ${rest} min ago` : `${hours} h ago`;
    }

    const days = Math.floor(hours / 24);

    return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}
