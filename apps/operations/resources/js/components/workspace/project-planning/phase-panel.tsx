import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarRange,
    ChevronLeft,
    ChevronRight,
    Plus,
    ShieldCheck,
    Users,
    Wrench,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Input } from '@/components/ui';
import type {
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
    ProjectShiftViewModel,
} from '@/types/workspace';
import type { PlanningEditor } from '../project-planning-workspace';
import {
    crewCount,
    Dialog,
    Errors,
    localValue,
    roleLabels,
    roles,
    shiftIssues,
    shortDate,
    updateContext,
    usePlanningMutation,
} from './shared';

// The stored `approved` status now means the manager confirmed the baseline.
// Older `pending` and `rejected` plans just need confirming.
export function PlanStatus({ plan }: { plan: ProjectPlanViewModel }) {
    const confirmed = plan.status === 'approved';

    if (confirmed) {
        return (
            <span className="text-xs font-semibold text-success-strong">
                Confirmed
            </span>
        );
    }

    return <Badge variant="default">Not confirmed</Badge>;
}
export function PhasePanel({
    plan,
    phase,
    canEdit,
    canConfirm,
    onClose,
    edit,
}: {
    plan: ProjectPlanViewModel;
    phase: ProjectPhaseViewModel;
    canEdit: boolean;
    canConfirm: boolean;
    onClose: () => void;
    edit: (editor: PlanningEditor) => void;
}) {
    const panel = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = panel.current;
        const trigger =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
        dialog?.showModal();

        return () => {
            dialog?.close();

            if (trigger?.isConnected) {
                trigger.focus();
            }
        };
    }, []);
    const initial = new URLSearchParams(window.location.search);
    const [week, setWeek] = useState(
        initial.get('crew_week') ??
            localValue(
                phase.shifts.find(
                    (s) => !['completed', 'cancelled'].includes(s.status),
                )?.starts_at ?? phase.starts_at,
            ).slice(0, 10),
    );
    const weekStart = new Date(`${week}T00:00:00`).getTime();
    const shifts = phase.shifts
        .filter(
            (s) =>
                new Date(s.starts_at).getTime() >= weekStart &&
                new Date(s.starts_at).getTime() < weekStart + 7 * 86400000,
        )
        .sort(
            (a, b) =>
                new Date(a.starts_at).getTime() -
                new Date(b.starts_at).getTime(),
        );
    const command = usePlanningMutation();
    const [confirmOpen, setConfirmOpen] = useState(false);
    const phaseCount = plan.phases.length;
    const reservationCount = plan.phases.reduce(
        (sum, item) =>
            sum +
            item.allocations.filter((a) => a.kind === 'reservation').length,
        0,
    );
    const chooseWeek = (value: string) => {
        if (!value) {
            return;
        }

        setWeek(value);
        updateContext({ crew_week: value });
    };

    return (
        <>
            <dialog
                ref={panel}
                onCancel={onClose}
                className="fixed top-[var(--sos-strip-h,0px)] right-0 bottom-0 left-auto m-0 h-[calc(100dvh-var(--sos-strip-h,0px))] max-h-[calc(100dvh-var(--sos-strip-h,0px))] w-full max-w-full overflow-y-auto overscroll-contain border-l border-line bg-surface p-0 text-ink shadow-xl backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-[rgb(15_23_42/0.40)] sm:w-[30rem]"
                aria-label={`${phase.name} phase details`}
            >
                <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface p-5">
                    <div>
                        <p className="text-xs font-medium text-ink-soft">
                            {plan.name} · Work reference:{' '}
                            {plan.source_reference}
                        </p>
                        <h2 className="mt-1 text-xl font-semibold">
                            {phase.name} · operating phase
                        </h2>
                        <p className="mt-1 text-xs text-ink-soft">
                            {shortDate(phase.starts_at)} –{' '}
                            {shortDate(phase.ends_at)}
                        </p>
                    </div>
                    <Button
                        variant="quiet"
                        size="iconSm"
                        aria-label="Close phase details"
                        onClick={onClose}
                    >
                        <X className="size-4" />
                    </Button>
                </div>
                <div className="space-y-5 p-5">
                    <section>
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold">Baseline</h3>
                            {canEdit && (
                                <Button
                                    size="sm"
                                    variant="quiet"
                                    onClick={() =>
                                        edit({
                                            type: 'phase',
                                            plan: plan.id,
                                            phase: phase.id,
                                        })
                                    }
                                >
                                    Edit operating phase
                                </Button>
                            )}
                        </div>
                        <div className="mt-2 rounded-lg border border-line bg-surface-subtle p-3">
                            <div className="flex items-center gap-2">
                                <PlanStatus plan={plan} />
                                <span className="text-xs text-ink-soft">
                                    Version {plan.version}
                                </span>
                            </div>
                            <p className="mt-2 text-xs text-ink-soft">
                                Phase dates, role requirements, and asset
                                reservations make up the baseline. Changing them
                                unconfirms it until you confirm it again.
                            </p>
                            {canConfirm && plan.status !== 'approved' && (
                                <Button
                                    className="mt-3"
                                    size="sm"
                                    variant="primary"
                                    disabled={command.busy}
                                    onClick={() => setConfirmOpen(true)}
                                >
                                    <ShieldCheck className="size-4" />
                                    Confirm baseline
                                </Button>
                            )}
                            <Errors errors={command.errors} />
                        </div>
                    </section>
                    <section>
                        <div className="mb-2 flex items-center justify-between">
                            <h3 className="text-sm font-semibold">
                                Asset reservations
                            </h3>
                            {canEdit && (
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        edit({
                                            type: 'allocation',
                                            plan: plan.id,
                                            phase: phase.id,
                                        })
                                    }
                                >
                                    <Plus className="size-4" />
                                    Reserve asset
                                </Button>
                            )}
                        </div>
                        {!phase.allocations.length && (
                            <p className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-strong">
                                Reserve the on-site equipment for this phase.
                            </p>
                        )}
                        <div className="space-y-2">
                            {phase.allocations.map((allocation) => (
                                <button
                                    key={allocation.id}
                                    disabled={!canEdit}
                                    className="flex w-full items-start gap-3 rounded-lg border border-line p-3 text-left enabled:hover:bg-surface-subtle"
                                    onClick={() =>
                                        edit({
                                            type: 'allocation',
                                            plan: plan.id,
                                            phase: phase.id,
                                            allocation: allocation.id,
                                        })
                                    }
                                >
                                    {allocation.kind === 'maintenance' ? (
                                        <Wrench className="mt-1 size-4 shrink-0 text-warning-strong" />
                                    ) : (
                                        <CalendarRange className="mt-1 size-4 shrink-0 text-success-strong" />
                                    )}
                                    <span>
                                        <span className="block text-sm font-medium">
                                            {allocation.code} ·{' '}
                                            {allocation.name}
                                        </span>
                                        <span className="block text-xs text-ink-soft">
                                            {allocation.kind === 'maintenance'
                                                ? 'Maintenance / unavailable'
                                                : 'Reserved on site'}
                                        </span>
                                        <span className="block text-xs text-ink-soft">
                                            {shortDate(allocation.starts_at)} –{' '}
                                            {shortDate(allocation.ends_at)}
                                        </span>
                                        {allocation.notes && (
                                            <span className="mt-1 block text-xs">
                                                {allocation.notes}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </section>
                    <section>
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold">
                                Shift coverage
                            </h3>
                            {canEdit && (
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        edit({
                                            type: 'shifts',
                                            plan: plan.id,
                                            phase: phase.id,
                                        })
                                    }
                                >
                                    <Plus className="size-4" />
                                    Generate shifts
                                </Button>
                            )}
                        </div>
                        <div className="my-3 flex items-center gap-2">
                            <Button
                                size="iconSm"
                                aria-label="Previous crew week"
                                onClick={() =>
                                    chooseWeek(
                                        localValue(
                                            new Date(weekStart - 7 * 86400000),
                                        ).slice(0, 10),
                                    )
                                }
                            >
                                <ChevronLeft className="size-4" />
                            </Button>
                            <label className="flex-1">
                                <span className="sr-only">
                                    Crew week starts
                                </span>
                                <Input
                                    type="date"
                                    value={week}
                                    onChange={(e) => chooseWeek(e.target.value)}
                                />
                            </label>
                            <Button
                                size="iconSm"
                                aria-label="Next crew week"
                                onClick={() =>
                                    chooseWeek(
                                        localValue(
                                            new Date(weekStart + 7 * 86400000),
                                        ).slice(0, 10),
                                    )
                                }
                            >
                                <ChevronRight className="size-4" />
                            </Button>
                        </div>
                        {!shifts.length && (
                            <p className="rounded-lg border border-line p-4 text-sm text-ink-soft">
                                No shifts in this week. Generate shifts or
                                select a different week.
                            </p>
                        )}
                        <div className="space-y-3">
                            {shifts.map((shift) => (
                                <ShiftCard
                                    key={shift.id}
                                    plan={plan}
                                    phase={phase}
                                    shift={shift}
                                    canEdit={canEdit}
                                    canConfirm={canConfirm}
                                    edit={edit}
                                />
                            ))}
                        </div>
                    </section>
                </div>
            </dialog>
            {confirmOpen && canConfirm && plan.status !== 'approved' && (
                <Dialog
                    title="Confirm the baseline?"
                    description={`${plan.name} · ${phaseCount} ${phaseCount === 1 ? 'phase' : 'phases'} · ${reservationCount} ${reservationCount === 1 ? 'reservation' : 'reservations'}`}
                    onClose={() => setConfirmOpen(false)}
                >
                    <div className="space-y-4">
                        <div className="rounded-lg border border-line bg-surface-subtle p-4">
                            <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                THIS WILL
                            </p>
                            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink">
                                <li>
                                    Recheck every reservation against current
                                    bookings
                                </li>
                                <li>
                                    Record you as the confirmer, with the time
                                </li>
                                <li>
                                    Let shifts dispatch once their crews are
                                    confirmed
                                </li>
                            </ul>
                        </div>
                        <p className="text-xs text-ink-soft">
                            No second approver is needed.
                        </p>
                        <Errors errors={command.errors} />
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                autoFocus
                                onClick={() => setConfirmOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                variant="primary"
                                disabled={command.busy}
                                onClick={() =>
                                    command.send(
                                        `/operations/project-plans/${plan.id}/confirm`,
                                        { version: plan.version },
                                        () => setConfirmOpen(false),
                                    )
                                }
                            >
                                <ShieldCheck className="size-4" />
                                {command.busy
                                    ? 'Confirming…'
                                    : 'Confirm baseline'}
                            </Button>
                        </div>
                    </div>
                </Dialog>
            )}
        </>
    );
}
function ShiftCard({
    plan,
    phase,
    shift,
    canEdit,
    canConfirm,
    edit,
}: {
    plan: ProjectPlanViewModel;
    phase: ProjectPhaseViewModel;
    shift: ProjectShiftViewModel;
    canEdit: boolean;
    canConfirm: boolean;
    edit: (editor: PlanningEditor) => void;
}) {
    const issues = shiftIssues(plan, phase, shift);
    const terminal =
        ['completed', 'cancelled'].includes(shift.status) || shift.archived;
    // A locked shift's crew changes apply at once, so they need confirm rights.
    const canChangeCrew = canEdit && !terminal && (!shift.locked || canConfirm);

    return (
        <article className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h4 className="text-sm font-semibold">{shift.reference}</h4>
                    <p className="mt-1 text-xs text-ink-soft">
                        {new Date(shift.starts_at).toLocaleString()} ·{' '}
                        {shift.locked ? '24-hour lock' : 'Crew editable'}
                    </p>
                </div>
                {terminal ? (
                    <Badge variant="default">
                        {shift.archived ? 'Archived' : shift.status}
                    </Badge>
                ) : issues.length ? (
                    <Badge variant="warning">Action needed</Badge>
                ) : (
                    <span className="text-xs font-semibold text-success-strong">
                        Coverage confirmed
                    </span>
                )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
                {roles
                    .filter((role) => phase.coverage[role] > 0)
                    .map((role) => {
                        const covered =
                            crewCount(shift, role) >= phase.coverage[role];

                        return covered ? (
                            <span
                                key={role}
                                className="inline-flex items-center rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink tabular-nums"
                            >
                                {roleLabels[role]} {crewCount(shift, role)}/
                                {phase.coverage[role]}
                            </span>
                        ) : (
                            <Badge key={role} variant="warning">
                                {roleLabels[role]} {crewCount(shift, role)}/
                                {phase.coverage[role]}
                            </Badge>
                        );
                    })}
            </div>
            {issues.length > 0 && !terminal && (
                <ul className="mt-2 space-y-1 text-xs text-warning-strong">
                    {issues.map((issue) => (
                        <li key={issue} className="flex gap-1">
                            <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                            {issue}
                        </li>
                    ))}
                </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
                {canChangeCrew && (
                    <Button
                        size="sm"
                        variant="primary"
                        onClick={() =>
                            edit({
                                type: 'coverage',
                                plan: plan.id,
                                phase: phase.id,
                                shift: shift.id,
                            })
                        }
                    >
                        <Users className="size-4" />
                        Fill crew coverage
                    </Button>
                )}
                {!shift.archived && (
                    <Link
                        className="inline-flex min-h-9 items-center rounded-md border border-line-strong px-3 text-xs font-medium"
                        href={`/operations/dispatch-jobs/${shift.job_id}?return_to=${encodeURIComponent(window.location.pathname + window.location.search)}`}
                    >
                        Open dispatch
                    </Link>
                )}
            </div>
        </article>
    );
}
