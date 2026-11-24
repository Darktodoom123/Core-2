import { Link } from '@inertiajs/react';
import { Search, Truck, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { StatusBadge } from '@/components/ui';
import { localDateKey } from '@/lib/date-utils';
import { humanize, formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';
import { DateWordsInput } from './desk-toolbar';
import { HISTORY_STATUSES, jobOverlapsDate } from './dispatch-desk-helpers';

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

export function resourceCommitments(
    jobs: DispatchJobViewModel[],
    kind: 'people' | 'assets',
    id: number,
    date: string,
) {
    return jobs.filter(
        (job) =>
            !HISTORY_STATUSES.some((status) => status === job.status.value) &&
            (!job.scheduled_start ||
                !job.scheduled_end ||
                jobOverlapsDate(job, date)) &&
            (kind === 'people'
                ? job.personnel_assignments.some(
                      (assignment) => assignment.user_id === id,
                  )
                : job.asset_assignments.some(
                      (assignment) => assignment.operational_asset_id === id,
                  )),
    );
}

export function hasResourceOverlap(jobs: DispatchJobViewModel[]) {
    return jobs.some((first, index) =>
        jobs.slice(index + 1).some((second) => {
            if (
                !first.scheduled_start ||
                !first.scheduled_end ||
                !second.scheduled_start ||
                !second.scheduled_end
            ) {
                return false;
            }

            return (
                new Date(first.scheduled_start).getTime() <
                    new Date(second.scheduled_end).getTime() &&
                new Date(second.scheduled_start).getTime() <
                    new Date(first.scheduled_end).getTime()
            );
        }),
    );
}

export function DispatchResources({
    users,
    assets,
    jobs,
    initialDate,
    returnTo,
    refreshing,
    selectedJob,
    onSelectJob,
    fullPage = false,
}: {
    users: DispatchResourceUserViewModel[];
    assets: AssetViewModel[];
    jobs: DispatchJobViewModel[];
    initialDate: string;
    returnTo: string;
    refreshing: boolean;
    selectedJob?: DispatchJobViewModel | null;
    onSelectJob?: (id: number) => void;
    /** On its own page (Assign) the list grows with the page instead of scrolling inside a short box. */
    fullPage?: boolean;
}) {
    const [kind, setKind] = useState<'people' | 'assets'>('people');
    const [query, setQuery] = useState('');
    const jobDate = selectedJob?.scheduled_start
        ? localDateKey(new Date(selectedJob.scheduled_start))
        : null;
    const defaultDate = jobDate ?? initialDate;
    const dateContext = `${selectedJob?.id ?? 'none'}:${defaultDate}`;
    const [dateSelection, setDateSelection] = useState<{
        context: string;
        value: string;
    } | null>(null);
    const date =
        dateSelection?.context === dateContext
            ? dateSelection.value
            : defaultDate;
    const rows = useMemo(() => {
        const people = users
            .filter(
                (user) =>
                    ['driver', 'crane_operator', 'field_foreman'].includes(
                        user.role ?? '',
                    ) ||
                    user.availability_status !== null ||
                    user.has_credentials,
            )
            .map((user) => ({
                id: user.id,
                name: user.name,
                detail: user.role_label ?? humanize(user.role ?? 'Personnel'),
                status:
                    !user.is_active || user.suspended_at
                        ? 'Account unavailable'
                        : user.availability_status
                          ? capitalize(humanize(user.availability_status))
                          : 'Availability not recorded',
                unrecorded:
                    Boolean(user.is_active) &&
                    !user.suspended_at &&
                    !user.availability_status,
                warning:
                    !user.is_active ||
                    Boolean(user.suspended_at) ||
                    Boolean(
                        user.availability_status &&
                        user.availability_status !== 'available',
                    ),
            }));
        const equipment = assets.map((asset) => ({
            id: asset.id,
            name: `${asset.code} · ${asset.name}`,
            detail: humanize(asset.subtype ?? asset.kind),
            status:
                asset.blocking_work_orders_count > 0
                    ? 'Maintenance blocks dispatch'
                    : !asset.is_dispatchable
                      ? ['available', 'ready_for_service'].includes(
                            asset.status.value,
                        )
                          ? `Inspection clearance required · Recorded status: ${asset.status.label}`
                          : `${asset.status.label} · Not available for assignment`
                      : `Recorded status: ${asset.status.label}`,
            unrecorded: false,
            warning:
                !asset.is_dispatchable || asset.blocking_work_orders_count > 0,
        }));
        const term = query.trim().toLowerCase();

        const mapped = (kind === 'people' ? people : equipment)
            .filter((row) =>
                `${row.name} ${row.detail} ${row.status}`
                    .toLowerCase()
                    .includes(term),
            )
            .map((row) => {
                const commitments = resourceCommitments(
                    jobs,
                    kind,
                    row.id,
                    date,
                );
                const hasOverlap = hasResourceOverlap(commitments);

                return {
                    ...row,
                    commitments,
                    hasOverlap,
                };
            });

        if (!fullPage) {
            return mapped;
        }

        return [...mapped].sort((left, right) => {
            const leftNeedsAttention = left.warning || left.hasOverlap ? 0 : 1;
            const rightNeedsAttention =
                right.warning || right.hasOverlap ? 0 : 1;

            return leftNeedsAttention - rightNeedsAttention;
        });
    }, [assets, users, jobs, kind, query, date, fullPage]);

    return (
        <section
            id="dispatch-resources"
            aria-labelledby="dispatch-resources-heading"
            aria-busy={refreshing}
            className="border-b border-line bg-surface px-5 py-5 lg:px-7"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2
                        id="dispatch-resources-heading"
                        className="text-lg font-semibold text-ink"
                    >
                        People &amp; assets
                    </h2>
                    <p className="mt-1 max-w-3xl text-sm text-ink-soft">
                        Who and what is committed on the selected date. Open a
                        dispatch to assign.
                    </p>
                </div>
                <div className="text-xs text-ink-soft">
                    <span aria-hidden="true">Resource date</span>
                    <DateWordsInput
                        value={date}
                        label="Resource date"
                        className="mt-1 flex min-h-11"
                        onChange={(value) =>
                            setDateSelection({
                                context: dateContext,
                                value,
                            })
                        }
                    />
                </div>
            </div>
            {jobDate && date !== jobDate && (
                <p className="mt-2 text-xs font-medium text-warning-strong">
                    This resource date differs from the selected dispatch date.
                </p>
            )}
            {selectedJob ? (
                <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">
                                {selectedJob.reference} · {selectedJob.title}
                            </p>
                            <p className="text-xs text-ink-soft">
                                {['completed', 'cancelled'].includes(
                                    selectedJob.status.value,
                                )
                                    ? 'Historical dispatch context'
                                    : 'Active dispatch context'}
                            </p>
                        </div>
                        {!['completed', 'cancelled'].includes(
                            selectedJob.status.value,
                        ) && (
                            <Link
                                href={`/operations/dispatch-jobs/${selectedJob.id}?${new URLSearchParams({ return_to: returnTo })}#assignment-summary`}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-brand-edge bg-brand px-3 py-1.5 text-xs font-semibold text-brand-contrast shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <Users
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Assign resources to this job →
                            </Link>
                        )}
                    </div>
                </div>
            ) : jobs.filter((j) => j.status.value === 'draft').length > 0 &&
              onSelectJob ? (
                <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink">
                                Assign to a dispatch
                            </p>
                            <p className="text-xs text-ink-soft">
                                Pick a draft job to review qualification match
                                and assign crew.
                            </p>
                        </div>
                        <select
                            aria-label="Select dispatch for resource assignment"
                            defaultValue=""
                            onChange={(e) => {
                                const id = Number(e.target.value);

                                if (id) {
                                    onSelectJob(id);
                                }
                            }}
                            className="focus-visible:border-border-focus min-h-9 w-full max-w-full min-w-0 truncate rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:w-auto"
                        >
                            <option value="" disabled>
                                Choose a draft dispatch…
                            </option>
                            {jobs
                                .filter((j) => j.status.value === 'draft')
                                .map((j) => (
                                    <option key={j.id} value={j.id}>
                                        {j.reference} · {j.title}
                                    </option>
                                ))}
                        </select>
                    </div>
                </div>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-3">
                <div
                    role="group"
                    aria-label="Resource type"
                    className="flex gap-1 rounded-lg border border-line p-1"
                >
                    {(['people', 'assets'] as const).map((value) => {
                        const Icon = value === 'people' ? Users : Truck;

                        return (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={kind === value}
                                onClick={() => setKind(value)}
                                className={cn(
                                    'inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                    kind === value
                                        ? 'border border-border-control bg-surface-subtle font-semibold text-ink'
                                        : 'text-ink-soft hover:bg-surface-subtle',
                                )}
                            >
                                <Icon className="h-4 w-4" aria-hidden="true" />
                                {value === 'people' ? 'People' : 'Assets'}
                            </button>
                        );
                    })}
                </div>
                <label className="relative basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
                    <Search
                        className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        aria-label="Search people and assets"
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search name, role, or asset"
                        className="focus-visible:border-border-focus min-h-11 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    />
                </label>
                <p className="text-xs text-ink-soft" role="status">
                    {refreshing ? (
                        'Refreshing resources…'
                    ) : (
                        <>
                            <span className="tabular-nums">{rows.length}</span>{' '}
                            matching {kind}
                        </>
                    )}
                </p>
            </div>
            <details className="mt-3 text-xs text-ink-soft">
                <summary className="cursor-pointer py-3 font-medium text-ink lg:py-1">
                    What this list covers
                </summary>
                <p className="mt-1 max-w-3xl">
                    Only loaded, permitted records are shown. No listed
                    commitment does not confirm availability; reservations and
                    safety are checked during assignment.
                </p>
            </details>
            <div
                tabIndex={0}
                role="region"
                aria-label="Resource results"
                className={cn(
                    'mt-3 rounded-lg border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                    !fullPage && 'max-h-96 overflow-y-auto',
                )}
            >
                {rows.length === 0 ? (
                    <p className="p-5 text-sm text-ink-soft">
                        {refreshing
                            ? 'Loading resources…'
                            : query
                              ? 'No matches. Try another name, role, or asset code.'
                              : `No ${kind === 'people' ? 'personnel' : 'asset'} records are loaded for your access.`}
                    </p>
                ) : (
                    <ul className="divide-y divide-line">
                        {rows.map((row) => (
                            <li
                                key={row.id}
                                className={cn(
                                    'grid px-4 py-3',
                                    fullPage
                                        ? 'gap-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-start md:gap-6'
                                        : 'gap-2',
                                )}
                            >
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-semibold break-words text-ink">
                                            {row.name}
                                        </p>
                                        {fullPage &&
                                            (row.unrecorded &&
                                            !row.hasOverlap ? (
                                                <StatusBadge status="unknown" />
                                            ) : (
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                        row.hasOverlap
                                                            ? 'bg-danger-soft text-danger-strong'
                                                            : row.warning
                                                              ? 'bg-warning-soft text-warning-strong'
                                                              : 'bg-success-soft text-success-strong',
                                                    )}
                                                >
                                                    {row.hasOverlap
                                                        ? 'Overlap'
                                                        : row.warning
                                                          ? 'Needs attention'
                                                          : 'Ready'}
                                                </span>
                                            ))}
                                    </div>
                                    <p className="mt-1 text-xs text-ink-soft">
                                        {row.detail}
                                        <span aria-hidden="true"> · </span>
                                        <span
                                            className={cn(
                                                row.warning &&
                                                    'font-medium text-warning-strong',
                                            )}
                                        >
                                            {row.status}
                                        </span>
                                    </p>
                                </div>
                                <div className="min-w-0 text-xs text-ink-soft">
                                    {row.hasOverlap && (
                                        <p className="mb-1 font-semibold text-danger-strong">
                                            Overlapping assignments
                                        </p>
                                    )}
                                    {row.commitments.length === 0 ? (
                                        <p>
                                            <span aria-hidden="true">—</span>
                                            <span className="sr-only">
                                                No commitments in loaded
                                                dispatches
                                            </span>
                                        </p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {row.commitments.map((job) => (
                                                <li key={job.id}>
                                                    <Link
                                                        className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-brand underline-offset-2"
                                                        href={`/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: returnTo })}`}
                                                    >
                                                        {job.reference} ·{' '}
                                                        {job.site}
                                                    </Link>
                                                    <p>
                                                        {job.scheduled_start &&
                                                        job.scheduled_end
                                                            ? formatWorkWindow(
                                                                  job.scheduled_start,
                                                                  job.scheduled_end,
                                                              )
                                                            : 'Schedule incomplete — review commitment'}
                                                    </p>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}
