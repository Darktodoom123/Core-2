import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeftRight,
    CalendarRange,
    ChevronLeft,
    ChevronRight,
    Plus,
    ShieldCheck,
    Trash2,
    Users,
    Wrench,
    X,
} from 'lucide-react';
import { useId, useState, useSyncExternalStore } from 'react';
import { Badge, Button, Input } from '@/components/ui';
import { Drawer } from '@/components/ui/drawer';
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

function subscribePhoneViewport(callback: () => void): () => void {
    if (typeof window === 'undefined') {
        return () => undefined;
    }

    window.addEventListener('resize', callback);

    return () => window.removeEventListener('resize', callback);
}

function getIsPhoneSnapshot(): boolean {
    if (typeof window === 'undefined') {
        return false;
    }

    return window.innerWidth < 768;
}

function getServerPhoneSnapshot(): boolean {
    return false;
}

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
    returnFocusTo,
}: {
    plan: ProjectPlanViewModel;
    phase: ProjectPhaseViewModel;
    canEdit: boolean;
    canConfirm: boolean;
    onClose: () => void;
    edit: (editor: PlanningEditor) => void;
    returnFocusTo?: HTMLElement | null;
}) {
    const titleId = useId();
    const isPhone = useSyncExternalStore(
        subscribePhoneViewport,
        getIsPhoneSnapshot,
        getServerPhoneSnapshot,
    );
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
    const [deletePhaseOpen, setDeletePhaseOpen] = useState(false);
    const [allocationToRemove, setAllocationToRemove] = useState<
        ProjectPhaseViewModel['allocations'][number] | null
    >(null);
    const phaseHasShifts = phase.shifts.length > 0;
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
            <Drawer
                open
                onClose={onClose}
                width={isPhone ? 'full' : 'wide'}
                aria-labelledby={titleId}
                returnFocusTo={returnFocusTo}
            >
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-divider bg-surface p-5">
                    <div className="min-w-0">
                        <p className="text-xs font-medium text-ink-soft">
                            {plan.name} · Work reference:{' '}
                            {plan.source_reference}
                        </p>
                        <h2
                            id={titleId}
                            className="mt-1 text-xl font-semibold text-ink"
                        >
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
                        className="-mt-1 -mr-2 shrink-0 text-ink-soft hover:text-ink [@media(pointer:coarse)]:min-w-11"
                    >
                        <X className="size-4" aria-hidden="true" />
                    </Button>
                </div>
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
                    <section>
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">Baseline</h3>
                            {canEdit && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                        type="button"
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
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="quiet"
                                        disabled={phaseHasShifts}
                                        title={
                                            phaseHasShifts
                                                ? 'Cannot delete a phase that already has shift dispatches.'
                                                : undefined
                                        }
                                        aria-label={`Delete phase ${phase.name}`}
                                        className="text-danger enabled:hover:bg-danger-soft/60"
                                        onClick={() => setDeletePhaseOpen(true)}
                                    >
                                        <Trash2
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Delete phase
                                    </Button>
                                </div>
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
                                    <ShieldCheck
                                        className="size-4"
                                        aria-hidden="true"
                                    />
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
                                    <Plus
                                        className="size-4"
                                        aria-hidden="true"
                                    />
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
                                <div
                                    key={allocation.id}
                                    className="flex items-start gap-2 rounded-lg border border-line p-3"
                                >
                                    <button
                                        type="button"
                                        disabled={!canEdit}
                                        className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring enabled:hover:opacity-90"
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
                                            <Wrench
                                                className="mt-1 size-4 shrink-0 text-warning-strong"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <CalendarRange
                                                className="mt-1 size-4 shrink-0 text-success-strong"
                                                aria-hidden="true"
                                            />
                                        )}
                                        <span className="min-w-0">
                                            <span className="block text-sm font-medium">
                                                {allocation.code} ·{' '}
                                                {allocation.name}
                                            </span>
                                            <span className="block text-xs text-ink-soft">
                                                {allocation.kind ===
                                                'maintenance'
                                                    ? 'Maintenance / unavailable'
                                                    : 'Reserved on site'}
                                            </span>
                                            <span className="block text-xs text-ink-soft">
                                                {shortDate(
                                                    allocation.starts_at,
                                                )}{' '}
                                                –{' '}
                                                {shortDate(allocation.ends_at)}
                                            </span>
                                            {allocation.notes && (
                                                <span className="mt-1 block text-xs">
                                                    {allocation.notes}
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                    {canEdit && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="quiet"
                                            aria-label={`Remove reservation ${allocation.code}`}
                                            className="shrink-0 text-danger hover:bg-danger-soft/60"
                                            onClick={() =>
                                                setAllocationToRemove(
                                                    allocation,
                                                )
                                            }
                                        >
                                            <Trash2
                                                className="size-3.5"
                                                aria-hidden="true"
                                            />
                                            Remove reservation
                                        </Button>
                                    )}
                                </div>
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
                                    <Plus
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    Generate shifts
                                </Button>
                            )}
                        </div>
                        <div className="my-3 flex items-center gap-2">
                            <Button
                                size="iconSm"
                                aria-label="Previous crew week"
                                className="[@media(pointer:coarse)]:min-w-11"
                                onClick={() =>
                                    chooseWeek(
                                        localValue(
                                            new Date(weekStart - 7 * 86400000),
                                        ).slice(0, 10),
                                    )
                                }
                            >
                                <ChevronLeft
                                    className="size-4"
                                    aria-hidden="true"
                                />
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
                                className="[@media(pointer:coarse)]:min-w-11"
                                onClick={() =>
                                    chooseWeek(
                                        localValue(
                                            new Date(weekStart + 7 * 86400000),
                                        ).slice(0, 10),
                                    )
                                }
                            >
                                <ChevronRight
                                    className="size-4"
                                    aria-hidden="true"
                                />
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
            </Drawer>
            {confirmOpen && canConfirm && plan.status !== 'approved' && (
                <Dialog
                    title="Confirm the baseline?"
                    description={`${plan.name} · ${phaseCount} ${phaseCount === 1 ? 'phase' : 'phases'} · ${reservationCount} ${reservationCount === 1 ? 'reservation' : 'reservations'}`}
                    onClose={() => setConfirmOpen(false)}
                    footer={
                        <>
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
                                <ShieldCheck
                                    className="size-4"
                                    aria-hidden="true"
                                />
                                {command.busy
                                    ? 'Confirming…'
                                    : 'Confirm baseline'}
                            </Button>
                        </>
                    }
                >
                    <div className="space-y-4">
                        <div className="rounded-lg border border-line bg-surface-subtle p-4">
                            <p className="text-xs font-semibold text-ink-soft">
                                This will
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
                    </div>
                </Dialog>
            )}
            {allocationToRemove && canEdit && (
                <Dialog
                    title={`Remove reservation ${allocationToRemove.code}?`}
                    description={`Removes the ${allocationToRemove.kind} allocation for ${allocationToRemove.code} · ${allocationToRemove.name} from ${phase.name}.`}
                    onClose={() => setAllocationToRemove(null)}
                    footer={
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={command.busy}
                                onClick={() => setAllocationToRemove(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                variant="danger"
                                disabled={command.busy}
                                onClick={() =>
                                    command.destroy(
                                        `/operations/project-plans/${plan.id}/phases/${phase.id}/allocations/${allocationToRemove.id}`,
                                        { version: plan.version },
                                        () => setAllocationToRemove(null),
                                    )
                                }
                            >
                                {command.busy
                                    ? 'Removing…'
                                    : 'Remove reservation'}
                            </Button>
                        </>
                    }
                >
                    <p className="text-sm text-ink-soft">
                        Removing this reservation updates the plan baseline and
                        is recorded in the audit trail.
                    </p>
                    <Errors errors={command.errors} />
                </Dialog>
            )}
            {deletePhaseOpen && canEdit && !phaseHasShifts && (
                <Dialog
                    title={`Delete phase ${phase.name}?`}
                    description="Deletes this operating phase and its reservations from the coverage plan."
                    onClose={() => setDeletePhaseOpen(false)}
                    footer={
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={command.busy}
                                onClick={() => setDeletePhaseOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                variant="danger"
                                disabled={command.busy}
                                onClick={() =>
                                    command.destroy(
                                        `/operations/project-plans/${plan.id}/phases/${phase.id}`,
                                        { version: plan.version },
                                        () => {
                                            setDeletePhaseOpen(false);
                                            onClose();
                                        },
                                    )
                                }
                            >
                                {command.busy ? 'Deleting…' : 'Delete phase'}
                            </Button>
                        </>
                    }
                >
                    <p className="text-sm text-ink-soft">
                        Only phases without generated shift dispatches can be
                        deleted.
                    </p>
                    <Errors errors={command.errors} />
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
                        type="button"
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
                        <Users className="size-4" aria-hidden="true" />
                        Fill crew coverage
                    </Button>
                )}
                {canEdit && !terminal && (shift.assets?.length ?? 0) > 0 && (
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        aria-label={`Swap unit on ${shift.reference}`}
                        onClick={() =>
                            edit({
                                type: 'swap-asset',
                                plan: plan.id,
                                phase: phase.id,
                                shift: shift.id,
                            })
                        }
                    >
                        <ArrowLeftRight
                            className="size-3.5"
                            aria-hidden="true"
                        />
                        Swap unit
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
