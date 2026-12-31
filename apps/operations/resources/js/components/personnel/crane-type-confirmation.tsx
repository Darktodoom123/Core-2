import { useId } from 'react';
import type { CraneAsk } from '@/lib/crane-type';
import { cn } from '@/lib/utils';
import type { CraneTicks, CraneTickRow } from './use-crane-ticks';

export const CRANE_CHECK_LABEL =
    'I checked that this person may operate this crane';

/** The note for a certificate that names no crane type; never a caution. */
export function CraneTypeNotStated({
    certificate,
    className,
}: {
    certificate?: { status: string } | null;
    className?: string;
}) {
    return certificate?.status === 'not_stated' ? (
        <p className={cn('text-xs text-ink-soft', className)}>
            Crane type not stated on certificate
        </p>
    ) : null;
}

/** One warning and its tick, or who already checked (BR-ASG-009). */
export function CraneTypeConfirmation({
    row: { ask, tickId, checked, invalid, toggle },
    onPersonChange,
}: {
    row: CraneTickRow;
    /** Offered when a tick for any one of `ask.people` is enough. */
    onPersonChange?: (userId: number) => void;
}) {
    const id = useId();
    const warningId = `${id}-warning`;
    const people = ask.people ?? [];

    return (
        <div className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-strong">
            <p id={warningId} className="break-words">
                {ask.warning}
            </p>
            {ask.checkedBy ? (
                <p className="mt-1 font-semibold">Checked by {ask.checkedBy}</p>
            ) : (
                <>
                    {onPersonChange && people.length > 1 && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 font-medium">
                            <label htmlFor={`${id}-person`}>
                                Person you checked
                            </label>
                            <select
                                id={`${id}-person`}
                                value={ask.userId}
                                onChange={(event) =>
                                    onPersonChange(Number(event.target.value))
                                }
                                className="min-h-11 rounded-lg border border-border-control bg-surface px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                {people.map((person) => (
                                    <option
                                        key={person.user_id}
                                        value={person.user_id}
                                    >
                                        {person.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-semibold">
                        <input
                            type="checkbox"
                            aria-required="true"
                            data-crane-tick={tickId}
                            checked={checked}
                            aria-describedby={warningId}
                            aria-invalid={invalid || undefined}
                            onChange={(event) => toggle(event.target.checked)}
                            className="size-5 shrink-0 cursor-pointer accent-[var(--color-ink)]"
                        />
                        <span>{CRANE_CHECK_LABEL}</span>
                    </label>
                </>
            )}
        </div>
    );
}

/** Every tick of one save, with what is still missing under them. */
export function CraneTickList({
    ticks: { rows, missing },
    onPersonChange,
    className,
}: {
    ticks: CraneTicks;
    onPersonChange?: (ask: CraneAsk, userId: number) => void;
    className?: string;
}) {
    if (rows.length === 0) {
        return null;
    }

    return (
        <div className={cn('space-y-2', className)}>
            {rows.map((row) => (
                <CraneTypeConfirmation
                    key={`${row.ask.craneType}-${row.ask.people ? 'any' : row.ask.userId}`}
                    row={row}
                    onPersonChange={
                        onPersonChange &&
                        ((userId) => onPersonChange(row.ask, userId))
                    }
                />
            ))}
            {missing && (
                <p
                    role="alert"
                    className="text-sm font-semibold text-danger-strong"
                >
                    {missing}
                </p>
            )}
        </div>
    );
}
