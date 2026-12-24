import { useForm } from '@inertiajs/react';
import { Archive, Filter, RotateCcw, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
    Button,
    DetailPanel,
    EmptyState,
    FormField,
    Input,
    StandardDialog,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui';
import {
    FilterBar,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui/surface';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { ListPager } from '@/components/workspace/list-pager';
import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import type { ServerListState } from '@/components/workspace/use-server-list-query';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    ArchivedJobViewModel,
    PaginationMeta,
    WorkspaceCapabilities,
} from '@/types/workspace';

const ARCHIVE_PROPS = [
    'archivedJobs',
    'archivedJobs_total',
    'archivedJobs_pagination',
];

function readArchiveUrl(href: string): ServerListState {
    const params = new URL(href, 'http://localhost').searchParams;
    const rawPage = Number(params.get('archive_page'));

    return {
        search: params.get('archive_search') ?? '',
        page: Number.isInteger(rawPage) && rawPage > 1 ? rawPage : 1,
        selectedId: null,
    };
}

function writeArchiveUrl(state: ServerListState, href: string): string {
    const url = new URL(href, 'http://localhost');
    const params = url.searchParams;
    const trimmed = state.search.trim();

    if (trimmed !== '') {
        params.set('archive_search', trimmed);
    } else {
        params.delete('archive_search');
    }

    if (state.page > 1) {
        params.set('archive_page', String(state.page));
    } else {
        params.delete('archive_page');
    }

    const search = params.toString();

    return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}

export function ArchiveSurface({
    jobs = [],
    total,
    pagination,
    capabilities,
}: {
    jobs?: ArchivedJobViewModel[];
    total?: number;
    pagination?: PaginationMeta;
    capabilities: WorkspaceCapabilities;
}) {
    const [inspectedJob, setInspectedJob] =
        useState<ArchivedJobViewModel | null>(null);
    const [jobToRestore, setJobToRestore] =
        useState<ArchivedJobViewModel | null>(null);
    const [inspectTrigger, setInspectTrigger] = useState<HTMLElement | null>(
        null,
    );
    const query = useServerListQuery<ServerListState>({
        read: readArchiveUrl,
        write: writeArchiveUrl,
        props: ARCHIVE_PROPS,
    });
    const searchQuery = query.searchDraft;
    const totalCount = pagination?.total ?? total ?? jobs.length;
    const hasActiveSearch =
        query.state.search.trim() !== '' || searchQuery.trim() !== '';
    const showSearchBar =
        jobs.length > 0 || searchQuery !== '' || totalCount > 0;

    const activeInspectedJob = inspectedJob
        ? (jobs.find((job) => job.id === inspectedJob.id) ?? inspectedJob)
        : null;

    return (
        <div className="workspace-width-contained">
            <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-5 lg:p-7">
                <SectionCard className="min-w-0">
                    <SectionCardHeader
                        title="Archived & canceled dispatches"
                        description="Inspect soft-deleted or canceled operational dispatches, review archive reasons, and restore dispatches from the detail drawer."
                        actions={
                            totalCount > 0 ? (
                                <span className="font-mono text-xs text-ink-soft tabular-nums">
                                    {jobs.length} of {totalCount} archived
                                </span>
                            ) : undefined
                        }
                    />
                    {showSearchBar && (
                        <FilterBar
                            label="Filter archived dispatches"
                            className="justify-between bg-surface-subtle/50"
                        >
                            <div className="relative w-full sm:w-80">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <input
                                    id="archive-search"
                                    type="search"
                                    value={searchQuery}
                                    onChange={(e) =>
                                        query.changeSearch(e.target.value)
                                    }
                                    placeholder="Search by reference, title, client, or reason…"
                                    aria-label="Search archived dispatches"
                                    className="h-9 w-full rounded-lg border border-border-control bg-surface pr-10 pl-8 text-xs text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            query.update({ search: '' })
                                        }
                                        className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-r-lg text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                                        aria-label="Clear search"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                            {query.pending && (
                                <span
                                    role="status"
                                    className="text-xs text-ink-soft"
                                >
                                    Refreshing…
                                </span>
                            )}
                        </FilterBar>
                    )}

                    {jobs.length === 0 && !hasActiveSearch ? (
                        <EmptyState
                            icon={Archive}
                            title="Nothing archived yet."
                            message="Dispatches soft-deleted or archived by administrators will appear here for audit and restoration."
                        />
                    ) : jobs.length === 0 ? (
                        <EmptyState
                            icon={Filter}
                            title="No matching dispatches"
                            message="No archived dispatches match the search term."
                            primaryAction={
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => query.update({ search: '' })}
                                >
                                    Clear filter
                                </Button>
                            }
                        />
                    ) : (
                        <>
                            <div
                                role="region"
                                aria-label="Archived dispatches table"
                                tabIndex={0}
                                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
                            >
                                <Table
                                    density="compact"
                                    stack
                                    stickyHeader
                                    containerClassName="border-0 rounded-none overflow-x-visible"
                                    aria-label="Archived dispatches table"
                                >
                                    <TableHeader>
                                        <TableRow hoverable={false}>
                                            <TableHead scope="col">
                                                Status
                                            </TableHead>
                                            <TableHead scope="col">
                                                Reference
                                            </TableHead>
                                            <TableHead
                                                scope="col"
                                                className="min-w-52"
                                            >
                                                Title
                                            </TableHead>
                                            <TableHead scope="col">
                                                Client
                                            </TableHead>
                                            <TableHead scope="col">
                                                Archived
                                            </TableHead>
                                            <TableHead
                                                scope="col"
                                                className="min-w-48"
                                            >
                                                Reason
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {jobs.map((job) => {
                                            const isSelected =
                                                activeInspectedJob?.id ===
                                                job.id;

                                            return (
                                                <TableRow
                                                    key={job.id}
                                                    selected={isSelected}
                                                    className="cursor-pointer"
                                                    onClick={(event) => {
                                                        setInspectTrigger(
                                                            event.currentTarget.querySelector(
                                                                'button',
                                                            ),
                                                        );
                                                        setInspectedJob(job);
                                                    }}
                                                >
                                                    <TableCell label="Status">
                                                        <CanonicalStatusBadge
                                                            status={job.status}
                                                        />
                                                    </TableCell>
                                                    <TableCell
                                                        label="Reference"
                                                        className="font-mono font-semibold whitespace-nowrap text-ink"
                                                    >
                                                        <button
                                                            type="button"
                                                            aria-pressed={
                                                                isSelected
                                                            }
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                setInspectTrigger(
                                                                    event.currentTarget,
                                                                );
                                                                setInspectedJob(
                                                                    job,
                                                                );
                                                            }}
                                                            className={cn(
                                                                'rounded-sm text-left font-mono font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring',
                                                            )}
                                                        >
                                                            {job.reference}
                                                        </button>
                                                    </TableCell>
                                                    <TableCell
                                                        label="Title"
                                                        className="max-w-md"
                                                    >
                                                        <p
                                                            title={job.title}
                                                            className="truncate font-medium text-ink"
                                                        >
                                                            {job.title}
                                                        </p>
                                                    </TableCell>
                                                    <TableCell
                                                        label="Client"
                                                        className="text-ink"
                                                    >
                                                        {job.client}
                                                    </TableCell>
                                                    <TableCell
                                                        label="Archived"
                                                        className="text-xs whitespace-nowrap text-ink-soft tabular-nums"
                                                    >
                                                        {job.deleted_at
                                                            ? formatDateTime(
                                                                  job.deleted_at,
                                                              )
                                                            : 'Not recorded'}
                                                    </TableCell>
                                                    <TableCell
                                                        label="Reason"
                                                        className="max-w-md text-xs text-ink-soft"
                                                    >
                                                        {job.cancellation_reason ? (
                                                            <p
                                                                title={
                                                                    job.cancellation_reason
                                                                }
                                                                className="truncate"
                                                            >
                                                                {
                                                                    job.cancellation_reason
                                                                }
                                                            </p>
                                                        ) : (
                                                            'Not recorded'
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                            <ListPager
                                noun={['dispatch', 'dispatches']}
                                label="Archived dispatch pages"
                                page={pagination}
                                shown={jobs.length}
                                pending={query.pending}
                                onPage={(page) => query.setPage(page)}
                            />
                        </>
                    )}
                </SectionCard>

                {activeInspectedJob && (
                    <>
                        <DetailPanel
                            open
                            mode="overlay"
                            returnFocusTo={inspectTrigger}
                            referenceId={activeInspectedJob.reference}
                            status={
                                <CanonicalStatusBadge
                                    status={activeInspectedJob.status}
                                />
                            }
                            title={activeInspectedJob.title}
                            subtitle={activeInspectedJob.client}
                            onClose={() => setInspectedJob(null)}
                            primaryAction={{
                                label: 'Restore dispatch',
                                icon: (
                                    <RotateCcw
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                ),
                                onClick: () =>
                                    setJobToRestore(activeInspectedJob),
                                locked: !capabilities.restore_dispatch,
                                lockedReason:
                                    'You do not have permission to restore archived dispatches.',
                            }}
                        >
                            <dl className="grid grid-cols-1 gap-3 text-sm">
                                <div>
                                    <dt className="text-xs text-ink-soft">
                                        Reference
                                    </dt>
                                    <dd className="mt-0.5 font-mono font-semibold text-ink">
                                        {activeInspectedJob.reference}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-ink-soft">
                                        Client
                                    </dt>
                                    <dd className="mt-0.5 font-medium text-ink">
                                        {activeInspectedJob.client}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-ink-soft">
                                        Archived on
                                    </dt>
                                    <dd className="mt-0.5 text-ink tabular-nums">
                                        {activeInspectedJob.deleted_at
                                            ? formatDateTime(
                                                  activeInspectedJob.deleted_at,
                                              )
                                            : 'Not recorded'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-ink-soft">
                                        Archive or cancellation reason
                                    </dt>
                                    <dd className="mt-0.5 text-ink">
                                        {activeInspectedJob.cancellation_reason ||
                                            'Not recorded'}
                                    </dd>
                                </div>
                            </dl>
                        </DetailPanel>
                    </>
                )}

                {jobToRestore && (
                    <RestoreJobModal
                        job={jobToRestore}
                        onClose={() => setJobToRestore(null)}
                        onRestored={() => {
                            setJobToRestore(null);
                            setInspectedJob(null);
                        }}
                    />
                )}
            </div>
        </div>
    );
}

function RestoreJobModal({
    job,
    onClose,
    onRestored,
}: {
    job: ArchivedJobViewModel;
    onClose: () => void;
    onRestored: () => void;
}) {
    const form = useForm({
        reason: '',
    });

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post(`/operations/dispatch-jobs/${job.id}/restore`, {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onRestored();
            },
        });
    };

    return (
        <StandardDialog
            open
            onClose={onClose}
            title={`Restore Dispatch ${job.reference}`}
            consequence="Restoring this dispatch removes its archived soft-delete flag and returns it to active workspace operations."
            confirmLabel={form.processing ? 'Restoring…' : 'Restore dispatch'}
            cancelLabel="Cancel"
            focusCancel
            formId="restore-dispatch-form"
            busy={form.processing}
            size="md"
        >
            <form
                id="restore-dispatch-form"
                onSubmit={submit}
                className="space-y-4"
                noValidate
            >
                <FormField
                    label="Reason for restoration (optional)"
                    htmlFor="restore-job-reason"
                    error={form.errors.reason}
                    errorId="restore-job-reason-error"
                >
                    <Input
                        id="restore-job-reason"
                        type="text"
                        value={form.data.reason}
                        onChange={(e) => form.setData('reason', e.target.value)}
                        error={form.errors.reason}
                        aria-invalid={Boolean(form.errors.reason) || undefined}
                        aria-describedby={
                            form.errors.reason
                                ? 'restore-job-reason-error'
                                : undefined
                        }
                        placeholder="e.g. Accidental archive / Reopened with client approval"
                    />
                </FormField>
            </form>
        </StandardDialog>
    );
}
