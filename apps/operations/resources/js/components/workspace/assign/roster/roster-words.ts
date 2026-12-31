import { formatWorkWindow } from '@/lib/formatters';
import type {
    DispatchResourceHosSummaryViewModel,
    DispatchResourceReadinessViewModel,
    OperatorCommitmentViewModel,
    OperatorRosterRowViewModel,
} from '@/types/workspace-dispatch';

type ReadinessState = DispatchResourceReadinessViewModel['state'];

/** One wording per state, in the server's list order. */
export const STATES: ReadonlyArray<{
    value: ReadinessState;
    label: string;
    tone: 'danger' | 'ready' | 'neutral';
    dot: string;
}> = [
    { value: 'blocked', label: 'Blocked', tone: 'danger', dot: 'bg-danger' },
    {
        value: 'ready',
        label: 'Ready to assign',
        tone: 'ready',
        dot: 'bg-success',
    },
    {
        value: 'check',
        label: 'Check availability first',
        tone: 'neutral',
        dot: 'bg-warning',
    },
    {
        value: 'unavailable',
        label: 'On leave or unavailable',
        tone: 'neutral',
        dot: 'bg-ink-soft',
    },
];

export function stateOf(state: ReadinessState) {
    return STATES.find((entry) => entry.value === state) ?? STATES[0];
}

/** Recorded availability is about now, never about the chosen date; say so. */
export function readinessReason(
    operator: OperatorRosterRowViewModel,
): string | null {
    const { state, reason } = operator.readiness;
    const isRecordedNow = ['assigned', 'on_leave', 'unavailable'].includes(
        operator.availability.value,
    );
    const isAboutAvailability =
        state === 'unavailable' ||
        Boolean(reason?.startsWith('Availability recorded as'));

    return isRecordedNow && isAboutAvailability
        ? `Availability recorded now: ${operator.availability.label}`
        : reason;
}

export function assignableAs(
    operator: OperatorRosterRowViewModel,
): string | null {
    const { state, roles } = operator.readiness;
    const labels = roles
        .filter((role) => role.eligible)
        .map((role) => role.label);

    return (state === 'ready' || state === 'check') && labels.length > 0
        ? `Can be assigned as: ${labels.join(', ')}`
        : null;
}

export type HoursLevel = 'none' | 'within' | 'warning' | 'cap';

/** Today's hours as the server flagged them, whatever date is being looked at. */
export function hoursToday(
    hos: DispatchResourceHosSummaryViewModel | null | undefined,
): { text: string; level: HoursLevel } {
    if (!hos) {
        return { text: 'no open shift', level: 'none' };
    }

    if (hos.is_stale || hos.hours_elapsed >= 24) {
        return { text: 'Unclosed shift (>24 h)', level: 'cap' };
    }

    const worked = `${hos.hours_elapsed} of ${hos.limit_cap_hours} h`;

    if (hos.dole_limit_reached) {
        return { text: `${worked} · limit reached`, level: 'cap' };
    }

    return hos.dole_warning
        ? { text: `${worked} · near the limit`, level: 'warning' }
        : { text: worked, level: 'within' };
}

export function commitmentWindow(commitment: OperatorCommitmentViewModel) {
    return commitment.starts_at && commitment.ends_at
        ? formatWorkWindow(commitment.starts_at, commitment.ends_at)
        : 'No full schedule yet';
}

export function jobHref(jobId: number, returnTo: string): string {
    return `/operations/dispatch-jobs/${jobId}?${new URLSearchParams({ return_to: returnTo })}`;
}
