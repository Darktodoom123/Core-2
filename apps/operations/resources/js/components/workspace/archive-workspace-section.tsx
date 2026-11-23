import { router, useForm } from '@inertiajs/react';
import { Archive, Filter, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
    Button,
    DetailPanel,
    EmptyState,
    FormField,
    InlineNotice,
    Input,
    StandardDialog,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    V3Illustration,
} from '@/components/ui';
import {
    FilterBar,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui/surface';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    ArchivedJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export function ArchiveSurface({
    jobs = [],
    capabilities,
}: {
    jobs?: ArchivedJobViewModel[];
    capabilities: WorkspaceCapabilities;
}) {
    const [inspectedJob, setInspectedJob] =
        useState<ArchivedJobViewModel | null>(null);
    const [jobToRestore, setJobToRestore] =
        useState<ArchivedJobViewModel | null>(null);
    const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [inspectTrigger, setInspectTrigger] = useState<HTMLElement | null>(
        null,
    );

    const filteredJobs = useMemo(() => {
        if (!searchQuery.trim()) {
            return jobs;
        }

        const query = searchQuery.toLowerCase().trim();

        return jobs.filter((job) => {
            const ref = job.reference.toLowerCase();
            const client = job.client.toLowerCase();
            const title = job.title.toLowerCase();
            const reason = job.cancellation_reason?.toLowerCase() ?? '';

            return (
                ref.includes(query) ||
                client.includes(query) ||
                title.includes(query) ||
                reason.includes(query)
            );
        });
    }, [jobs, searchQuery]);

    const activeInspectedJob = inspectedJob
        ? (jobs.find((job) => job.id === inspectedJob.id) ?? inspectedJob)
        : null;

    return (
        <div className="workspace-width-contained">
            <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-5 lg:p-7">
                {restoreFeedback && (
                    <InlineNotice
                        tone="success"
                        title="Dispatch restored"
                        role="status"
                    >
                        {restoreFeedback}
                    </InlineNotice>
                )}

                <SectionCard className="min-w-0">
                    <SectionCardHeader
                        title="Archived & canceled dispatches"
                        description="Inspect soft-deleted or canceled operational dispatches, review archive reasons, and restore dispatches from the detail drawer."
                        actions={
                            jobs.length > 0 ? (
                                <span className="font-mono text-xs text-ink-soft">
                                    {filteredJobs.length} of {jobs.length}{' '}
                                    archived
                                </span>
                            ) : undefined
                        }
                    />
                    {jobs.length > 0 && (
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
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) =>
                                        setSearchQuery(e.target.value)
                                    }
                                    placeholder="Search by reference, title, client, or reason…"
                                    aria-label="Search archived dispatches"
                                    className="h-11 w-full rounded-lg border border-line bg-surface pr-11 pl-8 text-xs text-ink placeholder:text-ink-soft focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-r-lg text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                                        aria-label="Clear search"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                            <span className="text-xs text-ink-soft">
                                Searches the loaded 100 only.
                            </span>
                        </FilterBar>
                    )}

                    {jobs.length === 0 ? (
                        <EmptyState
                            illustration={
                                <V3Illustration
                                    name="empty-incoming-tray"
                                    className="mb-3"
                                />
                            }
                            icon={Archive}
                            title="Nothing archived yet."
                            message="Dispatches soft-deleted or archived by administrators will appear here for audit and restoration."
                        />
                    ) : filteredJobs.length === 0 ? (
                        <EmptyState
                            icon={Filter}
                            title="No matching dispatches"
                            message="No archived dispatches match the search term."
                            primaryAction={
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => setSearchQuery('')}
                                >
                                    Clear filter
                                </Button>
                            }
                        />
                    ) : (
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
                                    {filteredJobs.map((job) => {
                                        const isSelected =
                                            activeInspectedJob?.id === job.id;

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
                                                        onClick={(event) => {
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
                    )}
                </SectionCard>

                {activeInspectedJob && (
                    <>
                        <div
                            aria-hidden="true"
                            onClick={() => setInspectedJob(null)}
                            className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-30 bg-ink/15"
                        />
                        <DetailPanel
                            open
                            mode="overlay"
                            className="w-[min(27rem,100%)]"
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
                        onRestored={(reference) => {
                            setJobToRestore(null);
                            setInspectedJob(null);
                            setRestoreFeedback(
                                `${reference} restored. Recorded in the audit trail.`,
                            );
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
    onRestored: (reference: string) => void;
}) {
    const form = useForm({
        reason: '',
    });

    const submit = (e: FormEvent) => {
        e.preventDefault();
        router.post(
            `/operations/dispatch-jobs/${job.id}/restore`,
            { reason: form.data.reason },
            {
                preserveScroll: true,
                onSuccess: () => {
                    form.reset();
                    onRestored(job.reference);
                },
            },
        );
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
