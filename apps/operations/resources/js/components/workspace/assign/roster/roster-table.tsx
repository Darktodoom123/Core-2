import { Link } from '@inertiajs/react';
import { Fragment } from 'react';
import { CredentialLine } from '@/components/personnel/credential-line';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { ReadinessChip } from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    OperatorRosterRowViewModel,
    OperatorRosterViewModel,
} from '@/types/workspace-dispatch';
import { formatDeskDate } from '../../dispatch-desk/dispatch-desk-helpers';
import {
    hoursToday,
    jobHref,
    assignableAs,
    readinessReason,
    stateOf,
    STATES,
} from './roster-words';

interface RosterTableProps {
    roster: OperatorRosterViewModel;
    selectedId: number | null;
    returnTo: string;
    onSelect: (id: number, opener: HTMLElement, byKeyboard: boolean) => void;
}

/** Below this width of the list, each row stacks into a card (name first). */
const CELL = 'px-4 py-3 align-middle @max-2xl:block @max-2xl:py-1';

/** The server's order (blocked, ready, check, unavailable), one row per operator. */
export function RosterTable({
    roster,
    selectedId,
    returnTo,
    onSelect,
}: RosterTableProps) {
    const groups = STATES.map((state) => ({
        ...state,
        rows: roster.data.filter((row) => row.readiness.state === state.value),
    })).filter((group) => group.rows.length > 0);

    return (
        <div
            tabIndex={0}
            role="region"
            aria-label="Operator list"
            className="@container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
            <table
                aria-label="Operators"
                role="table"
                className="w-full table-fixed border-collapse text-left text-sm @max-2xl:block"
            >
                <thead role="rowgroup" className="@max-2xl:hidden">
                    <tr
                        role="row"
                        className="border-b border-line bg-surface text-xs font-bold text-ink-soft"
                    >
                        <th role="columnheader" className="w-[24%] px-4 py-2.5">
                            Status &amp; reason
                        </th>
                        <th role="columnheader" className="w-[20%] px-4 py-2.5">
                            Person &amp; role
                        </th>
                        <th role="columnheader" className="px-4 py-2.5">
                            Certificate
                        </th>
                        <th role="columnheader" className="w-[26%] px-4 py-2.5">
                            Hours today · jobs on{' '}
                            {formatDeskDate(roster.meta.date)}
                        </th>
                    </tr>
                </thead>
                <tbody role="rowgroup" className="@max-2xl:block">
                    {groups.map((group) => (
                        <Fragment key={group.value}>
                            <tr
                                role="row"
                                className="border-b border-divider bg-surface-subtle @max-2xl:block"
                            >
                                <td
                                    role="cell"
                                    colSpan={4}
                                    className="px-4 py-2 @max-2xl:block"
                                >
                                    <span className="inline-flex items-center gap-2 text-[13px] font-bold text-ink">
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'h-2.5 w-2.5 rounded-full',
                                                group.dot,
                                            )}
                                        />
                                        {group.label}
                                    </span>
                                </td>
                            </tr>
                            {group.rows.map((row) => (
                                <RosterRow
                                    key={row.id}
                                    operator={row}
                                    isSelected={selectedId === row.id}
                                    isToday={roster.meta.is_today}
                                    returnTo={returnTo}
                                    onSelect={onSelect}
                                />
                            ))}
                        </Fragment>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function RosterRow({
    operator,
    isSelected,
    isToday,
    returnTo,
    onSelect,
}: {
    operator: OperatorRosterRowViewModel;
    isSelected: boolean;
    isToday: boolean;
    returnTo: string;
    onSelect: RosterTableProps['onSelect'];
}) {
    const state = stateOf(operator.readiness.state);
    const reason = readinessReason(operator);
    // "Ready" must not hide that one of the two roles is ruled out.
    const limitedTo = operator.readiness.roles.some((role) => !role.eligible)
        ? assignableAs(operator)
        : null;

    return (
        <tr
            role="row"
            onClick={(event) => {
                const name = event.currentTarget.querySelector('button');

                if (name) {
                    onSelect(operator.id, name, false);
                }
            }}
            className={cn(
                'cursor-pointer border-b border-divider transition-colors @max-2xl:flex @max-2xl:flex-col @max-2xl:py-2',
                isSelected
                    ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                    : 'bg-surface hover:bg-surface-subtle/60',
            )}
        >
            <td role="cell" className={CELL}>
                <ReadinessChip
                    tone={state.tone}
                    label={state.label}
                    className="whitespace-normal"
                />
                {reason && (
                    <span className="mt-1 block text-xs break-words text-ink">
                        {reason}
                    </span>
                )}
                {limitedTo && (
                    <span className="mt-1 block text-xs break-words text-ink">
                        {limitedTo}
                    </span>
                )}
            </td>
            <td role="cell" className={cn(CELL, '@max-2xl:order-first')}>
                <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={(event) => {
                        event.stopPropagation();
                        onSelect(
                            operator.id,
                            event.currentTarget,
                            // Enter and Space click without a pointer.
                            event.detail === 0,
                        );
                    }}
                    className="block min-h-6 w-full text-left text-sm font-semibold break-words text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring pointer-coarse:min-h-11"
                >
                    {operator.name}
                </button>
                <span className="mt-0.5 block text-xs text-ink-soft">
                    {operator.role_label ?? 'Operator'}
                </span>
                <ActiveSosMark workerId={operator.id} className="mt-1" />
            </td>
            <td role="cell" className={CELL}>
                <Certificates operator={operator} />
            </td>
            <td role="cell" className={cn(CELL, 'text-xs tabular-nums')}>
                <HoursLine operator={operator} isToday={isToday} />
                <Jobs operator={operator} returnTo={returnTo} />
            </td>
        </tr>
    );
}

export function Certificates({
    operator,
    showVerified = false,
}: {
    operator: OperatorRosterRowViewModel;
    showVerified?: boolean;
}) {
    if (operator.credential_summaries.length === 0) {
        return operator.has_credentials ? (
            <span className="text-xs text-ink-soft">
                No current certificate
            </span>
        ) : (
            <CredentialLine
                credential={{
                    name: null,
                    kind_label: 'Certificate',
                    status: 'missing',
                    expires_at: null,
                }}
            />
        );
    }

    return (
        <ul className="space-y-1.5">
            {operator.credential_summaries.map((credential, index) => (
                <li key={`${credential.kind}-${index}`}>
                    <CredentialLine
                        credential={credential}
                        judgedFor="the chosen day"
                    />
                    {showVerified && credential.verified && (
                        <span className="ml-5 block text-xs text-ink-soft">
                            Verified
                        </span>
                    )}
                </li>
            ))}
        </ul>
    );
}

function HoursLine({
    operator,
    isToday,
}: {
    operator: OperatorRosterRowViewModel;
    isToday: boolean;
}) {
    const { text, level } = hoursToday(operator.hos_summary);

    return (
        <p
            className={cn(
                'text-ink-soft',
                // Today's hours are not a warning about another day.
                isToday && level === 'warning' && 'font-semibold text-warning',
                isToday &&
                    level === 'cap' &&
                    'font-semibold text-danger-strong',
            )}
        >
            Hours today: {text}
        </p>
    );
}

function Jobs({
    operator,
    returnTo,
}: {
    operator: OperatorRosterRowViewModel;
    returnTo: string;
}) {
    if (operator.commitments.length === 0) {
        return <p className="mt-1 text-ink-soft">No jobs this day</p>;
    }

    const overlap = 'Booked on two jobs at the same time';

    return (
        <>
            <ul className="mt-1 flex flex-wrap gap-x-3">
                {operator.commitments.map((commitment) => (
                    <li
                        key={`${commitment.job_id}-${commitment.assignment_type}`}
                    >
                        <Link
                            href={jobHref(commitment.job_id, returnTo)}
                            onClick={(event) => event.stopPropagation()}
                            className="inline-flex min-h-6 items-center font-semibold text-ink underline decoration-brand underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring pointer-coarse:min-h-11"
                        >
                            {commitment.reference}
                        </Link>
                    </li>
                ))}
            </ul>
            {operator.has_overlap && operator.readiness.reason !== overlap && (
                <p className="mt-1 font-semibold text-danger-strong">
                    {overlap}
                </p>
            )}
        </>
    );
}
