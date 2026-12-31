import { UserX } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui';
import { formatWhen } from '@/lib/formatters';
import type {
    DeclinedAssignmentViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

function reasonText(reason: string | null): string | null {
    const trimmed = reason?.trim();

    return trimmed ? trimmed : null;
}

/** "Noel Castillo (crane operator) declined today, 10:20: “sick today”." */
export function declineSentence(declined: {
    name: string;
    type_label?: string;
    reason: string | null;
    responded_at: string | null;
}): string {
    const when = declined.responded_at
        ? ` ${formatWhen(declined.responded_at).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}`
        : '';
    // The sentence adds its own full stop after the quote.
    const reason = reasonText(declined.reason)?.replace(/\.+$/, '');

    const role = declined.type_label
        ? ` (${declined.type_label.toLowerCase()})`
        : '';

    return `${declined.name}${role} declined${when}: ${reason ? `“${reason}”` : 'no reason given'}.`;
}

/** People who declined and are not replaced yet: who, why, and the way out. */
export function DeclinedCrewNotice({
    declined,
    onReplace,
    primary = false,
}: {
    declined: DeclinedAssignmentViewModel[];
    /** Left out when this user cannot change the crew. */
    onReplace?: (declined: DeclinedAssignmentViewModel) => void;
    /** The first button is the page's one gold action. */
    primary?: boolean;
}) {
    const id = useId();

    if (declined.length === 0) {
        return null;
    }

    return (
        <div
            role="status"
            className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-2"
        >
            <ul className="divide-y divide-warning/30">
                {declined.map((person, index) => (
                    <li
                        key={person.assignment_id}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1.5"
                    >
                        <p
                            id={`${id}-${person.assignment_id}`}
                            className="flex min-w-0 flex-1 basis-60 items-start gap-2.5 text-sm text-ink"
                        >
                            <UserX
                                className="mt-0.5 size-4 shrink-0 text-warning-strong"
                                aria-hidden="true"
                            />
                            <span className="min-w-0 break-words">
                                {declineSentence(person)}
                            </span>
                        </p>
                        {onReplace && (
                            <Button
                                type="button"
                                variant={
                                    primary && index === 0
                                        ? 'primary'
                                        : 'secondary'
                                }
                                size="md"
                                aria-describedby={`${id}-${person.assignment_id}`}
                                onClick={() => onReplace(person)}
                            >
                                Replace crew
                            </Button>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** On a candidate row: this person already declined this job. They stay selectable. */
export function DeclinedThisJobNote({
    declined,
}: {
    declined: PersonnelCandidateViewModel['declined_this_job'];
}) {
    if (!declined) {
        return null;
    }

    return (
        <p
            data-declined-this-job
            className="mt-1 flex items-start gap-1.5 text-xs leading-5 font-medium break-words text-warning-strong"
        >
            <UserX className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
                Declined this job:{' '}
                {reasonText(declined.reason) ?? 'no reason given'}
            </span>
        </p>
    );
}
