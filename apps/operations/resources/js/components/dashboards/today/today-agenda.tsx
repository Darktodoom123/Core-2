import { Link } from '@inertiajs/react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Fragment } from 'react';
import {
    dispatchDetailHref,
    formatClockTime,
    jobInterval,
    partitionTodayJobs,
} from '@/components/dashboards/manager/manager-dashboard-model';
import type { TodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';
import {
    Button,
    SectionCard,
    SectionCardBody,
    SectionCardHeader,
    Skeleton,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { jobNeedsAssignment } from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import { dayHint } from './today-model';

/** Rows shown before "Open schedule" takes over. */
export const AGENDA_LIMIT = 8;

interface AgendaRow {
    job: DispatchJobViewModel;
    start: Date;
    end: Date;
}

/** Today's dated dispatches in start order, and where the "now" line falls. */
export function agendaRows(
    jobs: DispatchJobViewModel[],
    now: number,
): { rows: AgendaRow[]; nowIndex: number } {
    const rows = partitionTodayJobs(jobs, now)
        .dated.flatMap((job) => {
            const interval = jobInterval(job);

            return interval ? [{ job, ...interval }] : [];
        })
        .sort(
            (left, right) =>
                left.start.getTime() - right.start.getTime() ||
                left.job.reference.localeCompare(right.job.reference),
        );
    const nowIndex = rows.findIndex((row) => row.start.getTime() > now);

    return { rows, nowIndex: nowIndex === -1 ? rows.length : nowIndex };
}

/**
 * Today's dispatches as a short agenda with a "now" line. The status chip is
 * the real lifecycle status; missing crew or equipment is a separate
 * readiness note, never a status of its own (Design.md, layout patterns).
 */
export function TodayAgenda({
    today,
    now,
    canOpenDispatch,
    onOpenSchedule,
}: {
    today: TodayDispatches;
    now: number;
    canOpenDispatch: boolean;
    onOpenSchedule: () => void;
}) {
    const { rows, nowIndex } = agendaRows(today.jobs, now);
    const visible = rows.slice(0, AGENDA_LIMIT);
    const hidden = rows.length - visible.length;
    const nowLabel = formatClockTime(new Date(now));

    return (
        <SectionCard>
            <SectionCardHeader
                title="Today's dispatches"
                description={
                    today.status === 'ready'
                        ? `${rows.length} on the schedule${today.truncated ? ' · first pages only' : ''}`
                        : undefined
                }
                actions={
                    canOpenDispatch ? (
                        <button
                            type="button"
                            onClick={onOpenSchedule}
                            className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            <span>Schedule</span>
                            <ArrowRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                        </button>
                    ) : undefined
                }
            />
            {today.status === 'loading' ? (
                <SectionCardBody className="space-y-2">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-2/3" />
                </SectionCardBody>
            ) : today.status === 'forbidden' ? (
                <SectionCardBody>
                    <p className="text-sm text-ink-soft">
                        Your role cannot see the dispatch schedule.
                    </p>
                </SectionCardBody>
            ) : today.status === 'error' && rows.length === 0 ? (
                <SectionCardBody className="flex items-center justify-between gap-3">
                    <p className="text-sm text-ink-soft" role="status">
                        {today.error ?? "Today's schedule could not be loaded."}
                    </p>
                    <Button size="sm" variant="secondary" onClick={today.retry}>
                        Retry
                    </Button>
                </SectionCardBody>
            ) : rows.length === 0 ? (
                <SectionCardBody>
                    <p className="text-sm text-ink-soft">
                        No dispatches are scheduled for today.
                    </p>
                </SectionCardBody>
            ) : (
                <SectionCardBody flush>
                    <ol aria-label="Today's dispatches">
                        {visible.map((row, index) => (
                            <Fragment key={row.job.id}>
                                {index === nowIndex && (
                                    <NowLine label={nowLabel} />
                                )}
                                <AgendaItem row={row} now={now} />
                            </Fragment>
                        ))}
                        {nowIndex === visible.length && hidden === 0 && (
                            <NowLine label={nowLabel} />
                        )}
                    </ol>
                    {hidden > 0 && (
                        <p className="px-4 py-2 text-xs text-ink-soft">
                            +{hidden} more on the schedule
                        </p>
                    )}
                </SectionCardBody>
            )}
        </SectionCard>
    );
}

function NowLine({ label }: { label: string }) {
    return (
        <li
            className="flex items-center gap-2.5 px-4 py-1.5"
            aria-label={`Now, ${label}`}
        >
            <span className="inline-flex h-5 items-center rounded-full bg-ink px-2.5 text-[11px] font-semibold text-surface tabular-nums">
                Now {label}
            </span>
            <span className="h-[1.5px] flex-1 bg-ink/80" aria-hidden="true" />
        </li>
    );
}

function AgendaItem({ row, now }: { row: AgendaRow; now: number }) {
    const { job } = row;
    const running = row.start.getTime() <= now && row.end.getTime() > now;
    const needsPeople = jobNeedsAssignment(job);

    return (
        <li>
            <Link
                href={dispatchDetailHref(job.id)}
                className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2.5 transition-colors hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none"
            >
                <span
                    className={cn(
                        'font-mono text-xs leading-tight tabular-nums',
                        running ? 'font-semibold text-ink' : 'text-ink-soft',
                    )}
                >
                    <span className="block whitespace-nowrap">
                        <span className="sr-only">
                            {dayHint(row.start, now)}
                        </span>
                        {formatClockTime(row.start)}
                    </span>
                    <span className="block whitespace-nowrap text-ink-soft">
                        to{' '}
                        <span className="sr-only">{dayHint(row.end, now)}</span>
                        {formatClockTime(row.end)}
                    </span>
                </span>
                <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold whitespace-nowrap text-ink-soft">
                            {job.reference}
                        </span>
                        {needsPeople && (
                            <AlertTriangle
                                className="h-3.5 w-3.5 shrink-0 text-warning-strong"
                                aria-label="Needs crew or equipment"
                            />
                        )}
                    </span>
                    <span className="block truncate text-sm font-semibold text-ink">
                        {job.title}
                    </span>
                    {job.site && (
                        <span className="block truncate text-xs text-ink-soft">
                            {[job.client, job.site].filter(Boolean).join(' · ')}
                        </span>
                    )}
                </span>
                <CanonicalStatusBadge status={job.status} />
            </Link>
        </li>
    );
}
