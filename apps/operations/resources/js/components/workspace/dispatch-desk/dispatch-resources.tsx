import { Link } from '@inertiajs/react';
import { Search, Truck, Users } from 'lucide-react';
import { buttonVariants } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { DateWordsInput } from './desk-toolbar';
import { DispatchResourcesFullPage } from './resources/dispatch-resources-full-page';
import type { DispatchResourcesProps } from './resources/dispatch-resources-types';
import { useDispatchResources } from './resources/use-dispatch-resources';

export type { DispatchResourcesProps } from './resources/dispatch-resources-types';
export {
    resourceCommitments,
    hasResourceOverlap,
} from './resources/dispatch-resources-helpers';

export function DispatchResources(props: DispatchResourcesProps) {
    const state = useDispatchResources(props);
    const {
        jobs,
        returnTo,
        refreshing,
        selectedJob,
        onSelectJob,
        fullPage,
        setInternalKind,
        kind,
        query,
        setQuery,
        jobDate,
        dateContext,
        setDateSelection,
        date,
        rows,
    } = state;

    if (fullPage) {
        return <DispatchResourcesFullPage state={state} />;
    }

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
                                className={buttonVariants({
                                    variant: 'primary',
                                    size: 'sm',
                                })}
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
                            className="min-h-9 w-full max-w-full min-w-0 truncate rounded-lg border border-border-control bg-surface px-2.5 text-xs font-medium text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:w-auto"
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
                <SegmentedTabs<'people' | 'assets'>
                    label="Resource type"
                    mode="group"
                    value={kind}
                    onChange={setInternalKind}
                    options={[
                        { value: 'people', label: 'People', icon: Users },
                        { value: 'assets', label: 'Assets', icon: Truck },
                    ]}
                />
                <label className="relative basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
                    <Search
                        className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        aria-label="Search people and assets"
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search name, role, or asset"
                        className="min-h-10 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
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
                className="mt-3 max-h-96 overflow-y-auto rounded-lg border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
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
                            <li key={row.id} className="grid gap-2 px-4 py-3">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-semibold break-words text-ink">
                                            {row.name}
                                        </p>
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
