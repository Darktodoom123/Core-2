import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    Ban,
    CalendarDays,
    CheckCircle2,
    FileText,
    SearchX,
    Truck,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { ReadinessCheck } from '@/components/dispatch-detail/next-action';
import { Button, EmptyState, Skeleton } from '@/components/ui';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import {
    deskNextStep,
    deskReadiness,
    formatDeskTime,
    jobGroup,
} from './dispatch-desk-helpers';
import type { DeskNextStep } from './dispatch-desk-helpers';

function crewLabel(job: DispatchJobViewModel): string | null {
    const names = [
        ...job.personnel_assignments.map((assignment) => assignment.name),
        ...job.asset_assignments.map((assignment) => assignment.code),
    ];

    if (names.length === 0) {
        return null;
    }

    return names.length <= 2
        ? names.join(', ')
        : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

function delayLabel(job: DispatchJobViewModel): string {
    const delay = job.latest_delay!;

    return `View reported delay for ${job.reference}: ${delay.reason_label}${delay.estimated_minutes ? `, estimated impact ${delay.estimated_minutes} minutes` : ''}`;
}

function NextStepText({ step }: { step: DeskNextStep }) {
    return (
        <span
            className={cn(
                'inline-flex items-start gap-1.5 text-sm',
                step.tone === 'attention' &&
                    'font-medium text-warning-strong dark:text-warning-on-dark',
                step.tone === 'ready' && 'font-medium text-success-strong',
                step.tone === 'info' && 'text-ink',
            )}
        >
            {step.tone === 'attention' && (
                <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                />
            )}
            {step.tone === 'ready' && (
                <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                />
            )}
            {step.label}
        </span>
    );
}

const CHIP_STYLE: Record<ReadinessCheck['state'], string> = {
    done: 'border-success/30 bg-success-soft text-success-strong',
    missing:
        'border-warning/40 bg-warning-soft text-warning-strong dark:text-warning-on-dark',
    blocked: 'border-danger/30 bg-danger-soft text-danger-strong',
    selected: 'border-line bg-surface-subtle text-ink-soft',
};

const CHIP_WORD: Record<ReadinessCheck['state'], string> = {
    done: 'ready',
    missing: 'missing',
    blocked: 'blocked',
    selected: 'picked, not saved',
};

/**
 * Readiness as small chips beside the status, never as a status of its own
 * (Design.md, "Status and readiness are separate"). "Before activation" only
 * appears when something recorded blocks it; the job page's check decides.
 */
export function ReadinessChips({ checks }: { checks: ReadinessCheck[] }) {
    const shown = checks.filter(
        (check) => check.id !== 'before' || check.state === 'blocked',
    );

    return (
        <ul className="flex flex-wrap gap-1" aria-label="Readiness">
            {shown.map((check) => {
                const Icon =
                    check.state === 'done'
                        ? CheckCircle2
                        : check.state === 'blocked'
                          ? Ban
                          : AlertTriangle;

                return (
                    <li
                        key={check.id}
                        title={check.detail}
                        className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                            CHIP_STYLE[check.state],
                        )}
                    >
                        <Icon className="size-3" aria-hidden="true" />
                        {check.id === 'before'
                            ? 'Activation blocked'
                            : `${check.title} ${CHIP_WORD[check.state]}`}
                    </li>
                );
            })}
        </ul>
    );
}

/**
 * Readiness chips for a job still being prepared, plus the next step when it
 * comes from a recorded issue (an approval, an overlap, declined crew) that
 * the chips alone do not name.
 */
function PreparationReadiness({
    job,
    conflicts,
}: {
    job: DispatchJobViewModel;
    conflicts: DerivedConflict[];
}) {
    const step = deskNextStep(job, conflicts);
    const fromIssue =
        step.tone === 'attention' && !step.label.startsWith('Needs');

    return (
        <div className="space-y-1">
            <ReadinessChips checks={deskReadiness(job, conflicts)} />
            {fromIssue && <NextStepText step={step} />}
        </div>
    );
}

export interface DeskJobTableProps {
    jobs: DispatchJobViewModel[];
    conflicts: DerivedConflict[];
    selectedJobId: number | null;
    /** The selected day for the schedule list; times then drop the day. */
    dateKey: string | null;
    refreshing: boolean;
    /** Shown in place of the rows when there are none. */
    empty: ReactNode;
    onSelectJob: (id: number) => void;
}

/**
 * The dispatch list: time, dispatch with its status, crew, and readiness
 * chips (or the next step once work is underway). Below 760px each row
 * stacks with its labels.
 */
export function DeskJobTable({
    jobs,
    conflicts,
    selectedJobId,
    dateKey,
    refreshing,
    empty,
    onSelectJob,
}: DeskJobTableProps) {
    return (
        <section className="min-w-0 bg-surface" aria-label="Dispatch list">
            {refreshing && jobs.length === 0 ? (
                <DeskListSkeleton />
            ) : jobs.length === 0 ? (
                empty
            ) : (
                <Table
                    density="compact"
                    stack
                    stickyHeader
                    containerClassName="rounded-none border-0"
                >
                    <TableHeader>
                        <TableRow hoverable={false}>
                            <TableHead className="w-28 pl-4 text-[11px] font-semibold tracking-wider text-muted uppercase sm:pl-5">
                                Time
                            </TableHead>
                            <TableHead className="text-[11px] font-semibold tracking-wider text-muted uppercase">
                                Dispatch
                            </TableHead>
                            <TableHead className="w-36 text-[11px] font-semibold tracking-wider text-muted uppercase">
                                Crew
                            </TableHead>
                            <TableHead className="w-56 pr-4 text-[11px] font-semibold tracking-wider text-muted uppercase sm:pr-5">
                                Readiness
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {jobs.map((job) => {
                            const selected = selectedJobId === job.id;
                            const crew = crewLabel(job);

                            return (
                                <TableRow
                                    key={job.id}
                                    selected={selected}
                                    className={cn(
                                        'cursor-pointer align-middle',
                                        selected &&
                                            'bg-row-selected [&_td:first-child]:shadow-[inset_3px_0_0_0_var(--color-brand)]',
                                    )}
                                    onClick={() => onSelectJob(job.id)}
                                >
                                    <TableCell
                                        label="Time"
                                        className="w-28 pl-4 font-mono text-xs font-medium whitespace-nowrap text-ink-soft tabular-nums sm:pl-5"
                                    >
                                        {formatDeskTime(job, dateKey)}
                                    </TableCell>
                                    <TableCell
                                        label="Dispatch"
                                        className="min-w-0 py-2.5"
                                    >
                                        <button
                                            type="button"
                                            id={`dispatch-row-${job.id}`}
                                            aria-current={
                                                selected ? 'true' : undefined
                                            }
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                onSelectJob(job.id);
                                            }}
                                            className="block min-h-11 w-full min-w-0 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        >
                                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
                                                <span className="font-mono text-xs font-semibold tracking-tight text-ink-soft">
                                                    {job.reference}
                                                </span>
                                                <CanonicalStatusBadge
                                                    status={job.status}
                                                />
                                                {job.priority.value !==
                                                    'routine' && (
                                                    <span
                                                        className={cn(
                                                            'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                            job.priority
                                                                .value ===
                                                                'emergency'
                                                                ? 'border border-danger/35 bg-warning-soft text-warning-strong'
                                                                : 'bg-brand-soft text-brand-strong',
                                                        )}
                                                    >
                                                        {job.priority.label}
                                                    </span>
                                                )}
                                            </span>
                                            <span className="mt-0.5 block truncate text-sm font-semibold text-ink">
                                                {job.title}
                                            </span>
                                            <span className="block truncate text-xs text-ink-soft">
                                                {job.client}
                                                {job.site
                                                    ? ` · ${job.site}`
                                                    : ''}
                                            </span>
                                        </button>
                                    </TableCell>
                                    <TableCell
                                        label="Crew"
                                        className={cn(
                                            'w-36 text-xs',
                                            crew === null
                                                ? 'text-ink-soft'
                                                : 'font-medium text-ink',
                                        )}
                                    >
                                        {crew ?? 'None yet'}
                                    </TableCell>
                                    <TableCell
                                        label="Readiness"
                                        className="w-56 pr-4 sm:pr-5"
                                    >
                                        {jobGroup(job) === 'preparation' ? (
                                            <PreparationReadiness
                                                job={job}
                                                conflicts={conflicts}
                                            />
                                        ) : (
                                            <NextStepText
                                                step={deskNextStep(
                                                    job,
                                                    conflicts,
                                                )}
                                            />
                                        )}
                                        {job.latest_delay && (
                                            <Link
                                                href={`/operations/dispatch-jobs/${job.id}#reported-delays`}
                                                aria-label={delayLabel(job)}
                                                onClick={(event) =>
                                                    event.stopPropagation()
                                                }
                                                className="mt-1 flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-strong hover:bg-warning-soft/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                            >
                                                <AlertTriangle
                                                    className="size-3"
                                                    aria-hidden="true"
                                                />
                                                Delay:{' '}
                                                {job.latest_delay.reason_label}
                                            </Link>
                                        )}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            )}
        </section>
    );
}

export type DeskEmptyCause = 'filters' | 'day' | 'in-progress' | 'history';

/** One empty state per cause, each with the action that moves the user on. */
export function DeskEmptyState({
    cause,
    dayLabel,
    isToday,
    incomingCount,
    onClearFilters,
    onIncoming,
    onToday,
    onSchedule,
}: {
    cause: DeskEmptyCause;
    dayLabel: string;
    isToday: boolean;
    incomingCount: number;
    onClearFilters: () => void;
    onIncoming: () => void;
    onToday: () => void;
    onSchedule: () => void;
}) {
    if (cause === 'filters') {
        return (
            <EmptyState
                compact
                announce
                icon={SearchX}
                title="No dispatches match these filters"
                message="Try another search, or clear the filters to see every dispatch in this view."
                primaryAction={
                    <Button variant="secondary" onClick={onClearFilters}>
                        Clear filters
                    </Button>
                }
            />
        );
    }

    if (cause === 'day') {
        return (
            <EmptyState
                compact
                announce
                icon={CalendarDays}
                title={`Nothing scheduled for ${isToday ? 'today' : dayLabel}`}
                message={
                    incomingCount > 0
                        ? `${incomingCount} order${incomingCount === 1 ? ' is' : 's are'} waiting in incoming work.`
                        : 'No orders are waiting in incoming work either.'
                }
                primaryAction={
                    <Button variant="secondary" onClick={onIncoming}>
                        {`Review incoming work (${incomingCount})`}
                    </Button>
                }
                secondaryAction={
                    isToday ? undefined : (
                        <Button variant="secondary" onClick={onToday}>
                            Go to today
                        </Button>
                    )
                }
            />
        );
    }

    return (
        <EmptyState
            compact
            announce
            icon={cause === 'in-progress' ? Truck : FileText}
            title={
                cause === 'in-progress'
                    ? 'No dispatches are in progress'
                    : 'No completed or cancelled dispatches'
            }
            message={
                cause === 'in-progress'
                    ? 'A dispatch appears here once it is activated and sent to the crew.'
                    : 'Finished and cancelled dispatches are kept here.'
            }
            primaryAction={
                <Button variant="secondary" onClick={onSchedule}>
                    Open schedule
                </Button>
            }
        />
    );
}

export function DeskListSkeleton() {
    return (
        <div aria-busy="true">
            <span className="sr-only" role="status">
                Loading dispatches
            </span>
            {[1, 2, 3, 4].map((item) => (
                <div
                    key={item}
                    className="flex items-start gap-4 border-b border-line px-4 py-3 sm:px-5 lg:px-7"
                >
                    <Skeleton className="h-3.5 w-20" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-3 w-24" />
                        <Skeleton className="h-4 w-48" />
                    </div>
                    <Skeleton className="h-3.5 w-28" />
                </div>
            ))}
        </div>
    );
}

/** "1–25 of 102" with previous and next, or "3 dispatches" on one page. */
export function DeskPager({
    page,
    shown,
    pending,
    snapshotNote,
    onPage,
}: {
    page: {
        total: number;
        current_page: number;
        last_page: number;
        per_page: number;
    } | null;
    shown: number;
    pending: boolean;
    snapshotNote: string | null;
    onPage: (page: number) => void;
}) {
    const summary = page
        ? page.last_page > 1
            ? `${(page.current_page - 1) * page.per_page + 1}–${Math.min(page.current_page * page.per_page, page.total)} of ${page.total}`
            : `${page.total} dispatch${page.total === 1 ? '' : 'es'}`
        : `${shown} shown`;

    return (
        <div className="flex min-h-row flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2 text-xs text-ink-soft sm:px-5 lg:px-7">
            <span role="status" aria-live="polite">
                {summary}
                {snapshotNote && (
                    <span className="ml-2 text-warning-strong">
                        {snapshotNote}
                    </span>
                )}
            </span>
            {page && page.last_page > 1 && (
                <nav
                    aria-label="Dispatch result pages"
                    className="flex items-center gap-2"
                >
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending || page.current_page <= 1}
                        onClick={() => onPage(page.current_page - 1)}
                    >
                        Previous page
                    </Button>
                    <span className="tabular-nums">
                        Page {page.current_page} of {page.last_page}
                    </span>
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={
                            pending || page.current_page >= page.last_page
                        }
                        onClick={() => onPage(page.current_page + 1)}
                    >
                        Next page
                    </Button>
                </nav>
            )}
        </div>
    );
}
