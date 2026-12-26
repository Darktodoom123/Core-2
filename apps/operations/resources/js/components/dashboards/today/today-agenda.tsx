import { Link } from '@inertiajs/react';
import { Fragment } from 'react';
import {
    dispatchDetailHref,
    formatClockTime,
    jobInterval,
    partitionTodayJobs,
} from '@/components/dashboards/manager/manager-dashboard-model';
import type { TodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';
import { Button, ReadinessChip, Skeleton } from '@/components/ui';
import {
    CanonicalStatusBadge,
    statusTones,
    toneDotClasses,
} from '@/components/workspace/canonical-status-badge';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import { dayHint } from './today-model';

/** Rows shown before "Schedule →" takes over. */
export const AGENDA_LIMIT = 5;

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

/** "Chiller hoist · Warehouse 3": the first words of the title and the site. */
function rowSubtitle(job: DispatchJobViewModel): string {
    const title = job.title.split(/\s[–—-]\s/)[0];
    const site = job.site.split(',')[0];

    return [title, site].filter(Boolean).join(' · ');
}

/**
 * v3 M01 "Today's dispatches": a time-ordered timeline with a black "Now" line.
 * The pill is the real lifecycle status, or SOS while an incident is open on the
 * job; a crew or equipment overlap is shown as words, never as a status.
 */
export function TodayAgenda({
    today,
    tomorrow,
    now,
    sosJobIds,
    overlapJobIds,
    canOpenDispatch,
    onOpenSchedule,
}: {
    today: TodayDispatches;
    /** Tomorrow's dispatches, for the footer line; null when not loaded. */
    tomorrow: DispatchJobViewModel[] | null;
    now: number;
    sosJobIds: ReadonlySet<number>;
    overlapJobIds: ReadonlySet<number>;
    canOpenDispatch: boolean;
    onOpenSchedule: () => void;
}) {
    const { rows, nowIndex } = agendaRows(today.jobs, now);
    const visible = rows.slice(0, AGENDA_LIMIT);
    const nowLabel = formatClockTime(new Date(now));
    const nextTomorrow = tomorrow
        ? ([...tomorrow].sort(
              (left, right) =>
                  (jobInterval(left)?.start.getTime() ?? 0) -
                  (jobInterval(right)?.start.getTime() ?? 0),
          )[0] ?? null)
        : null;

    return (
        <section
            aria-labelledby="today-dispatches-heading"
            className="rounded-xl border border-line bg-surface shadow-(--shadow-card)"
        >
            <div className="flex items-center justify-between px-5 pt-[17px]">
                <h2
                    id="today-dispatches-heading"
                    className="text-[15px] leading-[18px] font-bold text-ink"
                >
                    Today&apos;s dispatches
                </h2>
                {canOpenDispatch && (
                    <button
                        type="button"
                        onClick={onOpenSchedule}
                        className="inline-flex min-h-7 items-center rounded-xs text-[13px] font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                    >
                        Schedule →
                    </button>
                )}
            </div>

            {today.status === 'loading' ? (
                <div className="space-y-2 px-5 py-5">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-2/3" />
                </div>
            ) : today.status === 'forbidden' ? (
                <p className="px-5 py-5 text-sm text-ink-soft">
                    Your role cannot see the dispatch schedule.
                </p>
            ) : today.status === 'error' && rows.length === 0 ? (
                <div className="flex items-center justify-between gap-3 px-5 py-5">
                    <p className="text-sm text-ink-soft" role="status">
                        {today.error ?? "Today's schedule could not be loaded."}
                    </p>
                    <Button size="sm" variant="secondary" onClick={today.retry}>
                        Retry
                    </Button>
                </div>
            ) : rows.length === 0 ? (
                <p className="px-5 pt-5 pb-5 text-sm text-ink-soft">
                    No dispatches are scheduled for today.
                </p>
            ) : (
                <ol
                    aria-label="Today's dispatches"
                    className="relative mt-[21px] px-5"
                >
                    <span
                        aria-hidden="true"
                        className="absolute top-0.5 bottom-[30px] left-[82px] w-0.5 bg-[#e4e8ee]"
                    />
                    {visible.map((row, index) => (
                        <Fragment key={row.job.id}>
                            {index === nowIndex && <NowLine label={nowLabel} />}
                            <AgendaItem
                                row={row}
                                now={now}
                                sos={sosJobIds.has(row.job.id)}
                                overlap={overlapJobIds.has(row.job.id)}
                            />
                        </Fragment>
                    ))}
                    {nowIndex >= visible.length && <NowLine label={nowLabel} />}
                </ol>
            )}

            <p className="truncate px-5 pt-2.5 pb-[15px] text-xs text-muted">
                {nextTomorrow
                    ? `Tomorrow · ${nextTomorrow.reference} (${nextTomorrow.status.label}${
                          nextTomorrow.personnel_assignments.length === 0
                              ? ', needs crew'
                              : ''
                      })`
                    : rows.length > visible.length
                      ? `+${rows.length - visible.length} more on the schedule`
                      : ' '}
            </p>
        </section>
    );
}

function NowLine({ label }: { label: string }) {
    return (
        <li
            className="relative z-10 flex h-[22px] items-center"
            aria-label={`Now, ${label}`}
        >
            <span className="absolute inset-x-0 top-[10px] h-0.5 bg-ink" />
            <span className="relative inline-flex h-[22px] items-center rounded-lg bg-ink px-[9px] text-xs font-bold text-surface tabular-nums">
                Now {label}
            </span>
        </li>
    );
}

function AgendaItem({
    row,
    now,
    sos,
    overlap,
}: {
    row: AgendaRow;
    now: number;
    sos: boolean;
    overlap: boolean;
}) {
    const { job } = row;
    const tone = sos
        ? 'danger'
        : overlap
          ? 'warning'
          : (statusTones[job.status.value] ?? 'neutral');

    return (
        <li className="h-[58px]">
            <Link
                href={dispatchDetailHref(job.id)}
                className="grid grid-cols-[58px_24px_minmax(0,1fr)_auto] rounded-md focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
                <span className="pt-0.5 text-[13px] leading-4 font-semibold text-ink-soft tabular-nums">
                    <span className="sr-only">{dayHint(row.start, now)}</span>
                    {formatClockTime(row.start)}
                </span>
                <span
                    aria-hidden="true"
                    className={cn(
                        'relative z-10 mt-1.5 h-2.5 w-2.5 rounded-full',
                        toneDotClasses[tone],
                    )}
                />
                <span className="min-w-0">
                    <span className="block text-[13px] leading-4 font-bold text-ink">
                        {job.reference}
                    </span>
                    <span className="mt-[3px] block truncate text-xs leading-[15px] text-muted">
                        {rowSubtitle(job)}
                    </span>
                </span>
                <span className="flex flex-wrap items-center justify-end gap-1.5 self-start pt-1">
                    {sos ? (
                        <span className="inline-flex h-[22px] items-center gap-[5px] rounded-full bg-danger-soft px-2.5 text-xs font-semibold text-danger">
                            <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                            SOS
                        </span>
                    ) : (
                        <>
                            <CanonicalStatusBadge status={job.status} />
                            {overlap && (
                                <ReadinessChip tone="warning" label="Overlap" />
                            )}
                        </>
                    )}
                </span>
            </Link>
        </li>
    );
}
