import { Link } from '@inertiajs/react';
import {
    CircleAlert,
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
import { useSosJobIds } from '@/components/sos/active-sos';
import {
    Button,
    EmptyState,
    PriorityBadge,
    ReadinessChip,
    Skeleton,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import {
    currentDelay,
    declinedNames,
    delayLength,
    formatDeskTime,
    isLateOrDelayed,
    lateReason,
    missingTag,
    needsAttention,
    notSentTag,
} from './dispatch-desk-helpers';

const CHIP_STYLE: Record<ReadinessCheck['state'], string> = {
    done: 'border-line bg-surface-subtle text-success-strong',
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
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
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
    /** Group heading for `jobs` ("Today · Tue 10 Nov"); none hides the group row. */
    groupLabel?: string | null;
    /** Total behind that heading when the rows are one page of it. */
    groupCount?: number;
    /** Later dispatches shown as a second "Coming up" group (v3 M02). */
    upcoming?: DispatchJobViewModel[];
    onSelectUpcoming?: (job: DispatchJobViewModel) => void;
    /** Current desk URL so detail links can return to the same view/filters. */
    returnTo?: string;
    /** v3 column set: Schedule (M02), In progress (T03) or History (T04). */
    variant?: 'schedule' | 'in-progress' | 'history';
}

const COLUMNS = {
    schedule: [
        ['Status', 'w-[148px] pl-3 @lg:w-[198px] @lg:pl-6'],
        ['Dispatch', ''],
        ['When', 'hidden @md:table-cell @md:w-[164px]'],
    ],
    'in-progress': [
        ['Status', 'w-[124px] pl-3 @[680px]:w-[220px] @[680px]:pl-4'],
        ['Dispatch', ''],
        ['Crew & unit', 'hidden @[680px]:table-cell @[680px]:w-[170px]'],
        ['Last event', 'hidden @md:table-cell @md:w-[116px]'],
    ],
    history: [
        ['Outcome', 'w-[120px] pl-3 @lg:w-[148px] @lg:pl-4'],
        ['Dispatch', ''],
        ['Client & unit', 'hidden @[660px]:table-cell @[660px]:w-[206px]'],
        ['Closed', 'hidden @md:table-cell @md:w-[120px]'],
    ],
} as const;

/** T03 stage groups after "Needs attention", each with its tone dot. */
const PROGRESS_GROUPS: ReadonlyArray<
    [string, string, (value: string) => boolean]
> = [
    ['Working', 'bg-success', (value) => value === 'working'],
    ['Arrived', 'bg-info', (value) => value === 'arrived'],
    ['En route', 'bg-info', (value) => value === 'en_route'],
    [
        'Dispatched',
        'bg-neutral-fg',
        (value) => value === 'dispatched' || value === 'accepted',
    ],
];

function clock(value: string | null | undefined): string {
    const date = value ? new Date(value) : null;

    return date && !Number.isNaN(date.getTime())
        ? new Intl.DateTimeFormat('en-GB', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
          }).format(date)
        : '—';
}

function closedDay(job: DispatchJobViewModel): string {
    const value = job.completed_at ?? job.cancelled_at ?? job.updated_at;
    const date = value ? new Date(value) : null;

    return date && !Number.isNaN(date.getTime())
        ? new Intl.DateTimeFormat('en-GB', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
          }).format(date)
        : '—';
}

function crewAndUnit(
    job: DispatchJobViewModel,
    lead: 'crew' | 'client',
): string {
    const first =
        lead === 'crew' ? job.personnel_assignments[0]?.name : job.client;
    const unit = job.asset_assignments[0]?.code;

    return [first, unit].filter(Boolean).join(' · ') || '—';
}

/** T03: jobs that need attention first, then by stage. */
function progressGroups(
    jobs: DispatchJobViewModel[],
): Array<{ label: string; dot: string; jobs: DispatchJobViewModel[] }> {
    // Rows from before the server's answer carry no causes, but do show their tag.
    const attention = jobs.filter(
        (job) =>
            needsAttention(job) ||
            declinedNames(job) !== null ||
            isLateOrDelayed(job),
    );
    const rest = jobs.filter((job) => !attention.includes(job));
    const groups = [
        { label: 'Needs attention', dot: 'bg-danger', jobs: attention },
        ...PROGRESS_GROUPS.map(([label, dot, match]) => ({
            label,
            dot,
            jobs: rest.filter((job) => match(job.status.value)),
        })),
    ];
    const grouped = new Set(groups.flatMap((group) => group.jobs));

    return [
        ...groups,
        {
            label: 'Other',
            dot: 'bg-neutral-fg',
            jobs: rest.filter((job) => !grouped.has(job)),
        },
    ].filter((group) => group.jobs.length > 0);
}

const UPCOMING = Symbol('upcoming');

/** v3 M02 "Coming up" time: "Wed 11 · 14:00". */
function upcomingWhen(job: DispatchJobViewModel): string {
    if (!job.scheduled_start) {
        return '—';
    }

    const start = new Date(job.scheduled_start);
    const day = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short',
        day: 'numeric',
    }).format(start);
    const time = new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(start);

    return `${day} · ${time}`;
}

/**
 * v3 M02 dispatch list: Status · Dispatch · When, grouped by day, 64 px rows.
 * The status pill is the lifecycle; SOS, declined or missing crew, delay,
 * priority and overlap are separate tags beside it, never a status of their own.
 */
export function DeskJobTable({
    jobs,
    conflicts,
    selectedJobId,
    dateKey,
    refreshing,
    empty,
    onSelectJob,
    groupLabel = null,
    groupCount,
    upcoming = [],
    onSelectUpcoming,
    returnTo,
    variant = 'schedule',
}: DeskJobTableProps) {
    const sosJobIds = useSosJobIds();
    const columns = COLUMNS[variant];
    const idsOf = (type: DerivedConflict['type']) =>
        new Set(
            conflicts
                .filter((conflict) => conflict.type === type)
                .map((conflict) => conflict.jobId)
                .filter((id): id is number => id !== undefined),
        );
    const overlapIds = idsOf('overlap');
    const approvalIds = idsOf('approval');

    if (refreshing && jobs.length === 0) {
        return (
            <section className="min-w-0 bg-surface" aria-label="Dispatch list">
                <DeskListSkeleton />
            </section>
        );
    }

    if (jobs.length === 0 && upcoming.length === 0) {
        return (
            <section className="min-w-0 bg-surface" aria-label="Dispatch list">
                {empty}
            </section>
        );
    }

    const row = (
        job: DispatchJobViewModel,
        onSelect: () => void,
        rowDateKey: string | null | typeof UPCOMING,
    ) => {
        const selected = selectedJobId === job.id;
        const sos = sosJobIds.has(job.id);
        const missing = missingTag(job);
        const declined = declinedNames(job);
        const delay = currentDelay(job);
        const late = lateReason(job);
        const unsent = notSentTag(job);
        const lastCell =
            variant === 'history'
                ? closedDay(job)
                : variant === 'in-progress'
                  ? clock(job.updated_at)
                  : rowDateKey === UPCOMING
                    ? upcomingWhen(job)
                    : formatDeskTime(job, rowDateKey);

        return (
            <tr
                key={job.id}
                onClick={onSelect}
                className={cn(
                    'h-16 cursor-pointer border-b border-divider align-middle transition-colors',
                    // Ink, as on the boards: amber reads as a warning here.
                    selected
                        ? 'bg-surface-inset shadow-[inset_0_0_0_2px_var(--color-ink)]'
                        : sos
                          ? 'bg-danger-row'
                          : 'hover:bg-surface-subtle',
                )}
            >
                <td className={cn('py-2 pr-2', columns[0][1])}>
                    <span className="flex flex-wrap items-center gap-1.5">
                        <CanonicalStatusBadge status={job.status} />
                        {declined !== null && (
                            <span className="inline-flex min-h-[22px] items-center rounded-[11px] bg-danger-soft px-2 py-[3px] text-xs leading-4 font-semibold text-danger">
                                Crew declined
                            </span>
                        )}
                        {sos && (
                            <span className="inline-flex h-[22px] items-center rounded-full bg-danger-soft px-2 text-xs font-semibold text-danger">
                                SOS active
                            </span>
                        )}
                        {missing && (
                            <span className="inline-flex min-h-[22px] items-center rounded-[11px] bg-warning-soft px-2 py-[3px] text-xs leading-4 font-semibold text-warning">
                                {missing}
                            </span>
                        )}
                        {unsent && (
                            <span className="inline-flex h-[22px] items-center rounded-full bg-warning-soft px-2 text-xs font-semibold text-warning">
                                {unsent}
                            </span>
                        )}
                        {job.priority.value !== 'routine' &&
                            !missing &&
                            declined === null && (
                                <PriorityBadge
                                    priority={job.priority.value}
                                    label={job.priority.label}
                                />
                            )}
                        {approvalIds.has(job.id) && (
                            <span className="text-xs font-semibold text-info">
                                Review approval
                            </span>
                        )}
                        {overlapIds.has(job.id) && (
                            <ReadinessChip tone="warning" label="Overlap" />
                        )}
                        {delay !== null && (
                            <Link
                                href={
                                    returnTo
                                        ? `/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: returnTo })}#reported-delays`
                                        : `/operations/dispatch-jobs/${job.id}#reported-delays`
                                }
                                aria-label={`Delayed: ${delay.reason_label}, ${delayLength(delay)}. Open the delay on ${job.reference}`}
                                onClick={(event) => event.stopPropagation()}
                                className="inline-flex h-[22px] items-center rounded-full bg-danger-soft px-2 text-xs font-semibold text-danger hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                Delayed
                            </Link>
                        )}
                        {late !== null && (
                            <span className="inline-flex h-[22px] items-center rounded-full bg-warning-soft px-2 text-xs font-semibold text-warning">
                                Late
                            </span>
                        )}
                    </span>
                </td>
                <td className="min-w-0 py-2 pr-4">
                    <button
                        type="button"
                        id={`dispatch-row-${job.id}`}
                        aria-current={selected ? 'true' : undefined}
                        onClick={(event) => {
                            event.stopPropagation();
                            onSelect();
                        }}
                        className="block w-full min-w-0 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        <span
                            className={cn(
                                'block text-xs leading-[15px] font-semibold',
                                job.reference.includes('-PH-')
                                    ? 'text-muted'
                                    : 'text-ink-soft',
                            )}
                        >
                            {job.reference}
                        </span>
                        <span
                            className="mt-[3px] block text-sm leading-[17px] font-semibold break-words text-ink @md:truncate"
                            title={job.title}
                        >
                            {job.title}
                        </span>
                        {late !== null && (
                            <span className="mt-1 block text-xs leading-4 font-semibold text-warning-strong tabular-nums">
                                {late}
                            </span>
                        )}
                        <span className="mt-1 block text-xs leading-4 text-ink-soft tabular-nums @md:hidden">
                            {lastCell}
                        </span>
                    </button>
                </td>
                {variant === 'schedule' ? (
                    <td className="hidden pr-4 text-[13px] leading-[17px] text-ink-soft tabular-nums @md:table-cell">
                        {lastCell}
                    </td>
                ) : (
                    <>
                        <td
                            className={cn(
                                'hidden truncate pr-4 text-[13px] text-ink-soft',
                                variant === 'history'
                                    ? '@[660px]:table-cell'
                                    : '@[680px]:table-cell',
                            )}
                        >
                            {crewAndUnit(
                                job,
                                variant === 'history' ? 'client' : 'crew',
                            )}
                        </td>
                        <td className="hidden pr-4 text-[13px] whitespace-nowrap text-ink-soft tabular-nums @md:table-cell">
                            {lastCell}
                        </td>
                    </>
                )}
            </tr>
        );
    };

    const groupRow = (label: string, count: number, dot?: string) => (
        <tr key={`group-${label}`} className="h-9 bg-surface-subtle">
            {/* A cell per extra column, hidden with it: a wider span would keep an empty column on a phone. */}
            <th
                colSpan={2}
                scope="rowgroup"
                className="pl-6 text-left text-[13px] font-bold text-ink"
            >
                {dot && (
                    <span
                        className={cn(
                            'mr-2 inline-block h-2.5 w-2.5 rounded-full align-[-1px]',
                            dot,
                        )}
                        aria-hidden="true"
                    />
                )}
                {label}
                <span className="ml-[35px] font-semibold text-ink-soft tabular-nums">
                    {count}
                </span>
            </th>
            {columns.slice(2).map(([name, width]) => (
                <td key={name} className={width} />
            ))}
        </tr>
    );

    return (
        <section
            className="@container min-w-0 bg-surface"
            aria-label="Dispatch list"
        >
            <table
                aria-label="Dispatches"
                className="w-full table-fixed border-collapse"
            >
                <thead className="sticky top-0 z-[1] bg-surface shadow-[0_2px_4px_0_rgb(16_24_40/0.08)]">
                    <tr className="h-9 border-b border-line text-left text-xs font-bold text-ink-soft">
                        {columns.map(([label, width]) => (
                            <th key={label} scope="col" className={width}>
                                {label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {groupLabel &&
                        groupRow(groupLabel, groupCount ?? jobs.length)}
                    {jobs.length === 0 ? (
                        <tr>
                            <td colSpan={columns.length}>{empty}</td>
                        </tr>
                    ) : variant === 'in-progress' ? (
                        progressGroups(jobs).flatMap((group) => [
                            groupRow(group.label, group.jobs.length, group.dot),
                            ...group.jobs.map((job) =>
                                row(job, () => onSelectJob(job.id), dateKey),
                            ),
                        ])
                    ) : (
                        jobs.map((job) =>
                            row(job, () => onSelectJob(job.id), dateKey),
                        )
                    )}
                    {upcoming.length > 0 &&
                        groupRow('Coming up', upcoming.length)}
                    {upcoming.map((job) =>
                        row(
                            job,
                            () =>
                                onSelectUpcoming
                                    ? onSelectUpcoming(job)
                                    : onSelectJob(job.id),
                            UPCOMING,
                        ),
                    )}
                </tbody>
            </table>
        </section>
    );
}

export type DeskEmptyCause =
    'unchecked' | 'filters' | 'day' | 'in-progress' | 'history';

/** One empty state per cause, each with the action that moves the user on. */
export function DeskEmptyState({
    cause,
    dayLabel,
    isToday,
    incomingCount,
    onClearFilters,
    onRetry,
    onIncoming,
    onToday,
    onSchedule,
}: {
    cause: DeskEmptyCause;
    dayLabel: string;
    isToday: boolean;
    incomingCount: number;
    onClearFilters: () => void;
    onRetry: () => void;
    onIncoming: () => void;
    onToday: () => void;
    onSchedule: () => void;
}) {
    if (cause === 'unchecked') {
        return (
            <EmptyState
                compact
                announce
                icon={CircleAlert}
                title="Could not check which dispatches need attention"
                message="Some may still need you. Try again, or clear the filter to see the day's dispatches."
                primaryAction={
                    <Button variant="secondary" onClick={onRetry}>
                        Try again
                    </Button>
                }
                secondaryAction={
                    <Button variant="secondary" onClick={onClearFilters}>
                        Clear filters
                    </Button>
                }
            />
        );
    }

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
                        ? `${incomingCount} request${incomingCount === 1 ? '' : 's'} to schedule in Incoming.`
                        : 'No requests are waiting in Incoming either.'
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
    scope = null,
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
    /** What the total covers, e.g. "on Sun 27 Dec". */
    scope?: string | null;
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
                {[summary, scope].filter(Boolean).join(' ')}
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
