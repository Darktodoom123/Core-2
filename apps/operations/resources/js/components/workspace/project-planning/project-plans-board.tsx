import {
    CalendarRange,
    ChevronDown,
    ChevronRight,
    Plus,
    Trash2,
    Wrench,
} from 'lucide-react';
import { Badge, Button, Panel } from '@/components/ui';
import { cn } from '@/lib/utils';
import { PlanStatus } from './phase-panel';
import { shiftIssues, shortDate } from './shared';
import { TimelineLane } from './timeline-lane';
import { TimelineTable } from './timeline-table';
import type { ProjectPlansState } from './use-project-plans';

export function ProjectPlansBoard({ state }: { state: ProjectPlansState }) {
    const {
        planning,
        closed,
        setClosed,
        phaseId,
        setEditor,
        requestDelete,
        draggedRef,
        search,
        start,
        end,
        ticks,
        view,
        today,
        days,
        select,
    } = state;

    return (
        <Panel className="overflow-hidden">
            {view === 'table' ? (
                <TimelineTable plans={planning.projects} />
            ) : (
                <div
                    className="overflow-x-auto"
                    onDragOver={(event) => {
                        if (draggedRef.current) {
                            event.preventDefault();
                        }
                    }}
                    onDrop={(event) => {
                        const drag = draggedRef.current;

                        if (!drag) {
                            return;
                        }

                        event.preventDefault();
                        // Measured, because the label column is sized in rem.
                        const width =
                            event.currentTarget
                                .querySelector('[data-timeline-axis]')
                                ?.getBoundingClientRect().width || 440;
                        const moveDays = Math.round(
                            ((event.clientX - drag.x) / width) * days,
                        );

                        if (moveDays !== 0) {
                            setEditor({
                                type: 'allocation',
                                plan: drag.plan,
                                phase: drag.phase,
                                allocation: drag.allocation,
                                moveDays,
                            });
                        }

                        draggedRef.current = null;
                    }}
                    tabIndex={0}
                    aria-label="Project planning timeline"
                >
                    <div className="min-w-[760px]">
                        <div className="grid grid-cols-[20rem_1fr] border-b border-line bg-surface-subtle text-xs font-medium text-ink-soft">
                            <div className="p-3">Coverage / phase / asset</div>
                            <div
                                data-timeline-axis
                                className="relative border-l border-line"
                            >
                                {ticks.slice(0, -1).map((tick) => (
                                    <span
                                        key={tick}
                                        className="absolute top-3 pl-2 whitespace-nowrap"
                                        style={{
                                            left: `${((tick - start) / (end - start)) * 100}%`,
                                        }}
                                    >
                                        {shortDate(new Date(tick))}
                                    </span>
                                ))}
                                {today !== null && (
                                    <span
                                        className="absolute bottom-0 -translate-x-1/2 rounded-sm bg-brand-strong px-1 text-[10px] leading-4 font-semibold text-brand-contrast"
                                        style={{ left: `${today}%` }}
                                    >
                                        Today
                                    </span>
                                )}
                            </div>
                        </div>
                        {!planning.projects.length && (
                            <div className="p-12 text-center">
                                <CalendarRange
                                    className="mx-auto size-8 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <h3 className="mt-3 font-semibold text-ink">
                                    {search
                                        ? 'No matching coverage records'
                                        : 'Start resource coverage'}
                                </h3>
                                <p className="mt-1 text-sm text-ink-soft">
                                    {search
                                        ? 'Try another coverage name or Core 1 reference.'
                                        : 'Record the Core 1 reference when available, set an operating phase, and reserve its on-site equipment.'}
                                </p>
                            </div>
                        )}
                        {planning.projects.map((plan) => (
                            <section
                                key={plan.id}
                                className="border-b border-line last:border-0"
                                aria-label={plan.name}
                            >
                                <div className="grid min-h-16 grid-cols-[20rem_1fr] bg-surface">
                                    <div className="flex items-center gap-2 p-3">
                                        <button
                                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                            aria-expanded={!closed.has(plan.id)}
                                            onClick={() =>
                                                setClosed((old) => {
                                                    const next = new Set(old);

                                                    if (next.has(plan.id)) {
                                                        next.delete(plan.id);
                                                    } else {
                                                        next.add(plan.id);
                                                    }

                                                    return next;
                                                })
                                            }
                                        >
                                            {closed.has(plan.id) ? (
                                                <ChevronRight className="size-4 shrink-0" />
                                            ) : (
                                                <ChevronDown className="size-4 shrink-0" />
                                            )}
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-semibold">
                                                    {plan.name}
                                                </span>
                                                <span className="block truncate text-xs text-ink-soft">
                                                    Work reference:{' '}
                                                    {plan.source_reference} ·{' '}
                                                    {plan.site}
                                                </span>
                                            </span>
                                        </button>
                                        <PlanStatus plan={plan} />
                                    </div>
                                    <div className="flex items-center justify-end gap-2 border-l border-line px-3">
                                        <span className="mr-auto text-xs text-ink-soft">
                                            {plan.phases.length} operating
                                            phases
                                        </span>
                                        {planning.can_edit && (
                                            <>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="quiet"
                                                    onClick={() =>
                                                        setEditor({
                                                            type: 'phase',
                                                            plan: plan.id,
                                                        })
                                                    }
                                                >
                                                    <Plus className="size-4" />
                                                    Add operating phase
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="quiet"
                                                    aria-label={`Delete plan ${plan.name}`}
                                                    disabled={plan.phases.some(
                                                        (item) =>
                                                            item.shifts.length >
                                                            0,
                                                    )}
                                                    title={
                                                        plan.phases.some(
                                                            (item) =>
                                                                item.shifts
                                                                    .length > 0,
                                                        )
                                                            ? 'Cannot delete a plan that has shift dispatches.'
                                                            : undefined
                                                    }
                                                    className="text-danger enabled:hover:bg-danger-soft/60"
                                                    onClick={() =>
                                                        requestDelete(plan)
                                                    }
                                                >
                                                    <Trash2
                                                        className="size-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    Delete plan
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                </div>
                                {!closed.has(plan.id) &&
                                    !plan.phases.length && (
                                        <p className="border-t border-line px-10 py-4 text-sm text-ink-soft">
                                            Add an operating phase to set dates,
                                            equipment reservations, and crew
                                            requirements.
                                        </p>
                                    )}
                                {!closed.has(plan.id) &&
                                    plan.phases.map((phase) => (
                                        <div key={phase.id}>
                                            <button
                                                type="button"
                                                className={cn(
                                                    'grid min-h-14 w-full grid-cols-[20rem_1fr] border-t border-line text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring',
                                                    phaseId === phase.id
                                                        ? 'bg-row-selected'
                                                        : 'bg-surface hover:bg-surface-subtle',
                                                )}
                                                onClick={(event) =>
                                                    select(
                                                        plan,
                                                        phase,
                                                        event.currentTarget,
                                                    )
                                                }
                                            >
                                                <span className="flex items-center gap-2 px-3 pl-10">
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-medium">
                                                            {phase.name}
                                                        </span>
                                                        <span className="block text-xs text-ink-soft">
                                                            {
                                                                phase.shifts
                                                                    .length
                                                            }{' '}
                                                            shifts ·{' '}
                                                            {phase.kind}
                                                        </span>
                                                    </span>
                                                    <Badge
                                                        variant={
                                                            phase.shifts.some(
                                                                (s) =>
                                                                    shiftIssues(
                                                                        plan,
                                                                        phase,
                                                                        s,
                                                                    ).length,
                                                            )
                                                                ? 'warning'
                                                                : 'outline'
                                                        }
                                                    >
                                                        {
                                                            phase.shifts.filter(
                                                                (s) =>
                                                                    shiftIssues(
                                                                        plan,
                                                                        phase,
                                                                        s,
                                                                    ).length,
                                                            ).length
                                                        }{' '}
                                                        need action
                                                    </Badge>
                                                </span>
                                                <TimelineLane
                                                    today={today}
                                                    ticks={ticks}
                                                    start={start}
                                                    end={end}
                                                    from={phase.starts_at}
                                                    to={phase.ends_at}
                                                    label={phase.name}
                                                />
                                            </button>
                                            {phase.allocations.map(
                                                (allocation) => (
                                                    <button
                                                        key={allocation.id}
                                                        draggable={
                                                            planning.can_edit
                                                        }
                                                        onDragStart={(
                                                            event,
                                                        ) => {
                                                            draggedRef.current =
                                                                {
                                                                    x: event.clientX,
                                                                    plan: plan.id,
                                                                    phase: phase.id,
                                                                    allocation:
                                                                        allocation.id,
                                                                };
                                                            event.dataTransfer.effectAllowed =
                                                                'move';
                                                            event.dataTransfer.setData(
                                                                'text/plain',
                                                                allocation.code,
                                                            );
                                                        }}
                                                        onDragEnd={() => {
                                                            draggedRef.current =
                                                                null;
                                                        }}
                                                        className="grid min-h-10 w-full grid-cols-[20rem_1fr] border-t border-line/60 bg-surface text-left hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
                                                        onClick={(event) => {
                                                            select(
                                                                plan,
                                                                phase,
                                                                event.currentTarget,
                                                            );

                                                            if (
                                                                planning.can_edit
                                                            ) {
                                                                setEditor({
                                                                    type: 'allocation',
                                                                    plan: plan.id,
                                                                    phase: phase.id,
                                                                    allocation:
                                                                        allocation.id,
                                                                });
                                                            }
                                                        }}
                                                    >
                                                        <span className="flex items-center gap-2 px-3 pl-12 text-xs text-ink-soft">
                                                            {allocation.kind ===
                                                            'maintenance' ? (
                                                                <Wrench className="size-3.5" />
                                                            ) : (
                                                                <span className="size-2 rounded-full bg-success" />
                                                            )}
                                                            <span className="truncate">
                                                                {
                                                                    allocation.code
                                                                }{' '}
                                                                ·{' '}
                                                                {allocation.kind ===
                                                                'maintenance'
                                                                    ? 'Maintenance'
                                                                    : 'Reserved'}
                                                            </span>
                                                            {![
                                                                'available',
                                                                'assigned',
                                                            ].includes(
                                                                allocation.status,
                                                            ) && (
                                                                <Badge variant="danger">
                                                                    {
                                                                        allocation.status
                                                                    }
                                                                </Badge>
                                                            )}
                                                        </span>
                                                        <TimelineLane
                                                            today={today}
                                                            ticks={ticks}
                                                            start={start}
                                                            end={end}
                                                            from={
                                                                allocation.starts_at
                                                            }
                                                            to={
                                                                allocation.ends_at
                                                            }
                                                            label={`${allocation.code} ${allocation.kind}`}
                                                            maintenance={
                                                                allocation.kind ===
                                                                'maintenance'
                                                            }
                                                            resource
                                                        />
                                                    </button>
                                                ),
                                            )}
                                        </div>
                                    ))}
                            </section>
                        ))}
                    </div>
                </div>
            )}
        </Panel>
    );
}
