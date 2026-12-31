import { Search, Users, X } from 'lucide-react';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { CraneTickList } from '@/components/personnel/crane-type-confirmation';
import { Button, Input, Textarea } from '@/components/ui';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import { cn } from '@/lib/utils';
import type {
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
    ProjectShiftViewModel,
} from '@/types/workspace';
import type {
    CraneCertificateViewModel,
    PersonnelCandidateWarningViewModel,
} from '@/types/workspace-planning';
import { CandidateCraneNotes, CoverageReview } from './coverage-parts';
import {
    crewCount,
    Dialog,
    Errors,
    Field,
    planningGet,
    roleLabels,
    roles,
    shortDate,
    usePlanningMutation,
} from './shared';
import type { Role } from './shared';
import { useRosterCraneTicks } from './use-shift-crane-ticks';

type Candidate = {
    id: number;
    name: string;
    eligible: boolean;
    reasons: string[];
    commitments: Array<{ start: string; end: string; reference: string }>;
    crane_certificate?: CraneCertificateViewModel | null;
    warnings?: PersonnelCandidateWarningViewModel[];
};
type CandidatePage = {
    data: Candidate[];
    current_page: number;
    last_page: number;
    total: number;
};
interface CoverageFetchState {
    response: { key: string; page: CandidatePage } | null;
    error: string;
    loading: boolean;
}

type CoverageFetchAction =
    | { type: 'FETCH_START' }
    | { type: 'FETCH_SUCCESS'; key: string; page: CandidatePage }
    | { type: 'FETCH_ERROR'; message: string }
    | { type: 'FETCH_CANCELLED' };

function coverageFetchReducer(
    state: CoverageFetchState,
    action: CoverageFetchAction,
): CoverageFetchState {
    switch (action.type) {
        case 'FETCH_START':
            return { ...state, loading: true, error: '' };
        case 'FETCH_SUCCESS':
            return {
                response: { key: action.key, page: action.page },
                error: '',
                loading: false,
            };
        case 'FETCH_ERROR':
            return { ...state, error: action.message, loading: false };
        case 'FETCH_CANCELLED':
            return state.loading ? { ...state, loading: false } : state;
    }
}

export function CoverageForm({
    plan,
    phase,
    shift,
    onClose,
}: {
    plan: ProjectPlanViewModel;
    phase: ProjectPhaseViewModel;
    shift: ProjectShiftViewModel;
    onClose: () => void;
}) {
    const [roster, setRoster] = useKeptDraft('planning:roster', () =>
        shift.personnel
            .filter((p) => p.response !== 'rejected')
            .map((p) => ({
                user_id: p.user_id,
                assignment_type: p.assignment_type,
                name: p.name,
                crane_certificate: p.crane_certificate,
            })),
    );
    const [role, setRole] = useState<Role>(
        roles.find((r) => phase.coverage[r] > 0) ?? 'crane_operator',
    );
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [fetchState, dispatchFetch] = useReducer(coverageFetchReducer, {
        response: null,
        error: '',
        loading: true,
    });
    const { response, error, loading } = fetchState;
    const [retry, setRetry] = useState(0);
    const requestKey = `${plan.id}:${shift.id}:${role}:${search}:${page}:${retry}`;
    const result = response?.key === requestKey ? response.page : null;
    const [review, setReview] = useState(false);
    const [reason, setReason] = useKeptDraft('planning:roster-reason', '');
    const command = usePlanningMutation();
    const craneTicks = useRosterCraneTicks({
        shift,
        roster,
        refusal: command.craneRefusal,
    });
    const [lockedVersions, setLockedVersions] = useKeptDraft<{
        plan: number;
        shift: number;
    } | null>('planning:roster-versions', null);
    const lockVersionsForEdit = () => {
        if (lockedVersions === null) {
            setLockedVersions({ plan: plan.version, shift: shift.version });
        }
    };
    const expected = lockedVersions ?? {
        plan: plan.version,
        shift: shift.version,
    };

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            dispatchFetch({ type: 'FETCH_START' });

            try {
                const query = new URLSearchParams({
                    role,
                    search,
                    page: String(page),
                });
                const candidates = await planningGet<CandidatePage>(
                    `/operations/project-plans/${plan.id}/shifts/${shift.id}/candidates?${query}`,
                    controller.signal,
                );

                if (!controller.signal.aborted) {
                    dispatchFetch({
                        type: 'FETCH_SUCCESS',
                        key: requestKey,
                        page: candidates,
                    });
                }
            } catch (caught) {
                if (!controller.signal.aborted) {
                    dispatchFetch({
                        type: 'FETCH_ERROR',
                        message:
                            caught instanceof Error
                                ? caught.message
                                : 'Unable to check availability.',
                    });
                }
            } finally {
                if (controller.signal.aborted) {
                    dispatchFetch({ type: 'FETCH_CANCELLED' });
                }
            }
        }, 250);

        return () => {
            controller.abort();
            clearTimeout(timer);
            dispatchFetch({ type: 'FETCH_CANCELLED' });
        };
    }, [plan.id, shift.id, role, search, page, requestKey]);
    const counts = Object.fromEntries(
        roles.map((r) => [
            r,
            roster.filter((p) => p.assignment_type === r).length,
        ]),
    ) as Record<Role, number>;
    const complete = roles.every((r) => counts[r] === phase.coverage[r]);
    const added = roster.filter(
        (p) =>
            !shift.personnel.some(
                (old) =>
                    old.user_id === p.user_id &&
                    old.assignment_type === p.assignment_type,
            ),
    );
    const removed = shift.personnel.filter(
        (p) =>
            !roster.some(
                (next) =>
                    next.user_id === p.user_id &&
                    next.assignment_type === p.assignment_type,
            ),
    );

    const weekShifts = useMemo(() => {
        const sorted = [...(phase.shifts ?? [])].sort(
            (a, b) =>
                new Date(a.starts_at).getTime() -
                new Date(b.starts_at).getTime(),
        );
        const anchorIndex = Math.max(
            0,
            sorted.findIndex((item) => item.id === shift.id),
        );
        const start = Math.max(0, anchorIndex - 2);

        return sorted.slice(start, start + 6);
    }, [phase.shifts, shift.id]);
    const requiredPerShift = roles.reduce(
        (sum, r) => sum + phase.coverage[r],
        0,
    );
    const activeRoles = roles.filter((r) => phase.coverage[r] > 0);
    const matrixRoles = activeRoles.length > 0 ? activeRoles : roles;
    const eligibleCandidates = (result?.data ?? []).filter((c) => c.eligible);
    const ineligibleCandidates = (result?.data ?? []).filter(
        (c) => !c.eligible,
    );
    const renderCandidateRow = (candidate: Candidate) => {
        const selected = roster.some((p) => p.user_id === candidate.id);

        return (
            <div
                key={candidate.id}
                className={cn(
                    'border-b border-divider px-4 py-3 last:border-b-0',
                    selected
                        ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                        : candidate.eligible
                          ? 'bg-surface'
                          : 'bg-surface-subtle/50',
                )}
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-ink">
                                {candidate.name}
                            </span>
                            {candidate.eligible ? (
                                <span className="text-xs font-medium text-ink-soft">
                                    Ready
                                </span>
                            ) : (
                                <span className="inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger-strong">
                                    Blocked
                                </span>
                            )}
                        </div>
                        <p className="mt-1 text-xs text-ink-soft">
                            {candidate.eligible
                                ? 'Available for this shift'
                                : candidate.reasons.join(' · ')}
                        </p>
                        <CandidateCraneNotes
                            warnings={candidate.warnings}
                            certificate={candidate.crane_certificate}
                        />
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={
                            !candidate.eligible ||
                            selected ||
                            counts[role] >= phase.coverage[role]
                        }
                        onClick={() => {
                            lockVersionsForEdit();
                            setRoster([
                                ...roster,
                                {
                                    user_id: candidate.id,
                                    name: candidate.name,
                                    assignment_type: role,
                                    crane_certificate:
                                        candidate.crane_certificate,
                                },
                            ]);
                            setReview(false);
                        }}
                    >
                        {selected
                            ? 'Selected'
                            : !candidate.eligible
                              ? 'Unavailable'
                              : 'Assign'}
                    </Button>
                </div>
                {candidate.commitments.length > 0 && (
                    <details className="mt-2 text-xs text-ink-soft">
                        <summary className="cursor-pointer font-medium">
                            {candidate.commitments.length} scheduled commitments
                        </summary>
                        <ul className="mt-1 space-y-1">
                            {candidate.commitments.map((c, i) => (
                                <li key={`${c.reference}-${i}`}>
                                    <span className="font-medium text-ink">
                                        {c.reference}
                                    </span>{' '}
                                    · {new Date(c.start).toLocaleString()} –{' '}
                                    {new Date(c.end).toLocaleString()}
                                </li>
                            ))}
                        </ul>
                    </details>
                )}
            </div>
        );
    };

    return (
        <Dialog
            title={`Fill crew coverage · ${shift.reference}`}
            description={`${phase.name} · ${shortDate(shift.starts_at)} · ${new Date(shift.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}–${new Date(shift.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
            size="xl"
            icon={<Users className="size-5" aria-hidden="true" />}
            iconTone="info"
            onClose={onClose}
        >
            <details className="mb-3 text-xs text-ink-soft">
                <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">
                    About shift coverage
                </summary>
                <p className="mt-1 leading-5">
                    Workforce Management owns corporate rosters; Core 2 records
                    operational shift coverage.
                </p>
            </details>
            {/* M20 Weekly shift matrix context */}
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-4 py-2.5 text-xs">
                    <span className="font-semibold text-ink">
                        {plan.status === 'approved'
                            ? 'Confirmed baseline'
                            : 'Draft baseline'}
                        {(phase.allocations ?? []).some(
                            (a) => a.kind === 'reservation',
                        ) &&
                            ` · Reserved units: ${(phase.allocations ?? [])
                                .filter((a) => a.kind === 'reservation')
                                .map((a) => a.code)
                                .join(', ')}`}
                    </span>
                    <span className="font-medium text-ink-soft tabular-nums">
                        {weekShifts.length}{' '}
                        {weekShifts.length === 1 ? 'shift' : 'shifts'} shown ·{' '}
                        {requiredPerShift}{' '}
                        {requiredPerShift === 1 ? 'operator' : 'operators'} /
                        shift
                    </span>
                </div>
                {weekShifts.length > 0 && (
                    <div
                        tabIndex={0}
                        role="region"
                        aria-label="Phase weekly shift matrix"
                        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        <table
                            aria-label="Shifts by operator and day"
                            className="w-full border-collapse text-left text-xs"
                        >
                            <thead>
                                <tr className="border-b border-line bg-surface text-ink-soft">
                                    <th className="w-40 border-r border-line px-3 py-2 font-bold">
                                        Role slot
                                    </th>
                                    {weekShifts.map((item) => {
                                        const assignedTotal =
                                            item.id === shift.id
                                                ? roster.length
                                                : roles.reduce(
                                                      (sum, r) =>
                                                          sum +
                                                          crewCount(item, r),
                                                      0,
                                                  );

                                        return (
                                            <th
                                                key={item.id}
                                                className={cn(
                                                    'min-w-[136px] border-r border-divider px-3 py-2 last:border-r-0',
                                                    item.id === shift.id &&
                                                        'bg-surface-subtle/60',
                                                )}
                                            >
                                                <div className="flex items-center justify-between gap-1.5">
                                                    <span className="font-bold text-ink">
                                                        {shortDate(
                                                            item.starts_at,
                                                        )}
                                                    </span>
                                                    {item.locked && (
                                                        <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold text-warning-strong">
                                                            &lt;24h
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-0.5 font-normal tabular-nums">
                                                    {item.reference} ·{' '}
                                                    {assignedTotal}/
                                                    {requiredPerShift} crew
                                                </div>
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {matrixRoles.map((r) => (
                                    <tr
                                        key={r}
                                        className="border-b border-divider last:border-b-0"
                                    >
                                        <th className="border-r border-line px-3 py-2.5 font-semibold text-ink">
                                            <div>{roleLabels[r]}</div>
                                            <div className="text-[11px] font-normal text-ink-soft tabular-nums">
                                                {counts[r]} /{' '}
                                                {phase.coverage[r]} filled
                                            </div>
                                        </th>
                                        {weekShifts.map((item) => {
                                            const isCurrent =
                                                item.id === shift.id;
                                            const slotPeople = isCurrent
                                                ? roster.filter(
                                                      (p) =>
                                                          p.assignment_type ===
                                                          r,
                                                  )
                                                : item.personnel.filter(
                                                      (p) =>
                                                          p.assignment_type ===
                                                              r &&
                                                          p.response !==
                                                              'rejected',
                                                  );
                                            const isSelectedCell =
                                                isCurrent && role === r;
                                            const isOpenSlot =
                                                slotPeople.length <
                                                phase.coverage[r];

                                            return (
                                                <td
                                                    key={`${r}-${item.id}`}
                                                    className="border-r border-divider p-1.5 align-top last:border-r-0"
                                                >
                                                    <div
                                                        className={cn(
                                                            'rounded-lg border px-2.5 py-1.5 text-xs',
                                                            isSelectedCell
                                                                ? 'border-row-selected-border bg-row-selected'
                                                                : isOpenSlot
                                                                  ? 'border-warning/40 bg-warning-soft/40'
                                                                  : 'border-line bg-surface-subtle/60',
                                                        )}
                                                    >
                                                        <p
                                                            className={cn(
                                                                'truncate font-semibold',
                                                                isOpenSlot &&
                                                                    !isSelectedCell
                                                                    ? 'text-warning-strong'
                                                                    : 'text-ink',
                                                            )}
                                                        >
                                                            {slotPeople.length >
                                                            0
                                                                ? slotPeople
                                                                      .map(
                                                                          (p) =>
                                                                              p.name,
                                                                      )
                                                                      .join(
                                                                          ', ',
                                                                      )
                                                                : '+ Open operator'}
                                                        </p>
                                                        <p className="mt-0.5 text-[11px] text-ink-soft tabular-nums">
                                                            {slotPeople.length}{' '}
                                                            /{' '}
                                                            {phase.coverage[r]}{' '}
                                                            assigned
                                                        </p>
                                                    </div>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-subtle px-4 py-2 text-xs">
                    <span className="font-semibold text-ink">
                        Selected shift: {shift.reference} · {roleLabels[role]} (
                        {counts[role]}/{phase.coverage[role]})
                    </span>
                    {shift.locked && (
                        <span className="font-medium text-warning-strong">
                            Within 24 h of start — crew changes apply
                            immediately &amp; log to audit trail (BR-PLN-002).
                        </span>
                    )}
                </div>
            </div>

            {/* Role slot selector buttons */}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {roles.map((r) => (
                    <button
                        key={r}
                        type="button"
                        aria-pressed={role === r}
                        className={cn(
                            'rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            role === r
                                ? 'border-row-selected-border bg-row-selected'
                                : 'border-line bg-surface hover:bg-surface-subtle',
                        )}
                        onClick={() => {
                            setRole(r);
                            setPage(1);
                        }}
                    >
                        <div className="text-xs font-medium text-ink-soft">
                            {roleLabels[r]}
                        </div>
                        <div className="mt-1 text-lg font-bold text-ink tabular-nums">
                            {counts[r]} / {phase.coverage[r]}
                        </div>
                    </button>
                ))}
            </div>

            <h3 className="mt-4 text-xs font-semibold text-ink-soft">
                Selected crew
            </h3>
            <div className="mt-2 flex min-h-12 flex-wrap gap-2 rounded-lg border border-line bg-surface-subtle/50 p-2">
                {!roster.length && (
                    <p className="p-1 text-sm text-ink-soft">
                        Choose qualified personnel below to fill the required
                        roles.
                    </p>
                )}
                {roster.map((person) => (
                    <button
                        key={person.user_id}
                        type="button"
                        aria-label={`Remove ${person.name} from ${roleLabels[person.assignment_type]}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        onClick={() => {
                            setRoster(
                                roster.filter(
                                    (p) => p.user_id !== person.user_id,
                                ),
                            );
                            setReview(false);
                        }}
                    >
                        {person.name} · {roleLabels[person.assignment_type]}
                        <X className="size-3" aria-hidden="true" />
                    </button>
                ))}
            </div>

            {/* M20 Candidate bench */}
            <section className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-subtle px-4 py-2.5">
                    <div>
                        <h3 className="text-sm font-bold text-ink">
                            {roleLabels[role]} for this shift
                        </h3>
                        <p className="text-xs text-ink-soft">
                            Checks recorded availability, qualifications, and
                            overlapping dispatch assignments.
                        </p>
                    </div>
                    <label className="relative">
                        <Search
                            className="absolute top-3 left-3 size-4 text-ink-soft"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Search personnel</span>
                        <Input
                            value={search}
                            className="pl-9"
                            placeholder="Search person, ID…"
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                        />
                    </label>
                </div>
                <div className="px-4">
                    <Errors errors={error ? [error] : []} />
                    {error && (
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="mb-3"
                            onClick={() => setRetry(retry + 1)}
                        >
                            Retry availability check
                        </Button>
                    )}
                </div>
                <div
                    className="max-h-64 overflow-y-auto"
                    aria-busy={loading || (!result && !error)}
                >
                    {loading || (!result && !error) ? (
                        <p role="status" className="p-4 text-sm text-ink-soft">
                            Checking availability…
                        </p>
                    ) : result?.data.length === 0 ? (
                        <p className="p-4 text-sm text-ink-soft">
                            No personnel match this search and role.
                        </p>
                    ) : (
                        <>
                            {eligibleCandidates.length > 0 && (
                                <div>
                                    <div className="flex items-center gap-2 border-b border-divider bg-surface-subtle px-4 py-1.5 text-xs font-bold text-ink">
                                        <span
                                            aria-hidden="true"
                                            className="h-2 w-2 rounded-full bg-success"
                                        />
                                        Eligible ({eligibleCandidates.length})
                                    </div>
                                    {eligibleCandidates.map(renderCandidateRow)}
                                </div>
                            )}
                            {ineligibleCandidates.length > 0 && (
                                <div>
                                    <div className="flex items-center gap-2 border-y border-divider bg-surface-subtle px-4 py-1.5 text-xs font-bold text-ink">
                                        <span
                                            aria-hidden="true"
                                            className="h-2 w-2 rounded-full bg-danger"
                                        />
                                        Not eligible (
                                        {ineligibleCandidates.length})
                                    </div>
                                    {ineligibleCandidates.map(
                                        renderCandidateRow,
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
                {result && result.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-line bg-surface-subtle px-4 py-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={page === 1}
                            onClick={() => setPage(page - 1)}
                        >
                            Previous
                        </Button>
                        <span className="text-xs text-ink-soft tabular-nums">
                            {page} / {result.last_page}
                        </span>
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={page === result.last_page}
                            onClick={() => setPage(page + 1)}
                        >
                            Next
                        </Button>
                    </div>
                )}
            </section>

            {/* M20 Audit & confirm footer form */}
            <form
                className="mt-4"
                onSubmit={(e) => {
                    e.preventDefault();

                    if (!review) {
                        setReview(true);
                    } else if (craneTicks.confirm()) {
                        command.send(
                            `/operations/project-plans/${plan.id}/shifts/${shift.id}/roster`,
                            {
                                version: expected.plan,
                                shift_version: expected.shift,
                                personnel: roster.map(
                                    ({ user_id, assignment_type }) => ({
                                        user_id,
                                        assignment_type,
                                    }),
                                ),
                                reason,
                                ...(craneTicks.confirmations.length > 0 && {
                                    crane_type_confirmations:
                                        craneTicks.confirmations,
                                }),
                            },
                            onClose,
                            (messages) => {
                                if (
                                    messages.version ||
                                    messages.shift_version
                                ) {
                                    craneTicks.clear();
                                }
                            },
                        );
                    }
                }}
            >
                <Field label="Crew change reason">
                    <Textarea
                        required
                        maxLength={2000}
                        rows={2}
                        value={reason}
                        placeholder="Explain the crew change or replacement"
                        onChange={(e) => {
                            setReason(e.target.value);
                            setReview(false);
                        }}
                    />
                </Field>
                {review && (
                    <CoverageReview
                        added={added}
                        removed={removed}
                        complete={complete}
                        locked={shift.locked}
                    />
                )}
                <Errors errors={command.errors} />
                <CraneTickList ticks={craneTicks} className="mt-4" />
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
                    <p className="text-xs text-ink-soft tabular-nums">
                        {roster.length} / {requiredPerShift} covered on{' '}
                        {shift.reference}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={
                                command.busy || plan.status !== 'approved'
                            }
                        >
                            {review
                                ? shift.locked
                                    ? 'Save crew change'
                                    : 'Confirm crew'
                                : 'Review crew coverage change'}
                        </Button>
                    </div>
                </div>
                {plan.status !== 'approved' && (
                    <p className="mt-2 text-right text-xs text-warning-strong">
                        Confirm the baseline before assigning the crew.
                    </p>
                )}
            </form>
        </Dialog>
    );
}
