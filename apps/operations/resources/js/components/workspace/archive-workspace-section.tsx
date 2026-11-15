import { router, useForm } from '@inertiajs/react';
import { Archive, Filter, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
    Button,
    EmptyState,
    Modal,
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
import { formatDateTime } from '@/lib/formatters';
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
    const [selectedJob, setSelectedJob] = useState<ArchivedJobViewModel | null>(
        null,
    );
    const [searchQuery, setSearchQuery] = useState('');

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

    return (
        <div className="workspace-width-contained">
            <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-5 lg:p-7">
                <SectionCard>
                    <SectionCardHeader
                        title="Archived & canceled dispatches"
                        description="View soft-deleted operational dispatches, review archive reasons, and restore dispatches to active state."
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
                            className="bg-surface-subtle/50"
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
                                    placeholder="Search by reference, client, or reason…"
                                    aria-label="Search archived dispatches"
                                    className="h-11 w-full rounded-lg border border-line bg-surface pr-11 pl-8 text-xs text-ink placeholder:text-ink-soft focus:border-brand-strong focus:outline-none"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-ink-soft hover:text-ink"
                                        aria-label="Clear search"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                        </FilterBar>
                    )}

                    {jobs.length === 0 ? (
                        <EmptyState
                            icon={Archive}
                            title="No archived dispatches"
                            message="Dispatches soft-deleted or archived by administrators will appear here for audit and restoration."
                        />
                    ) : filteredJobs.length === 0 ? (
                        <EmptyState
                            icon={Filter}
                            title="No matching dispatches"
                            message="No archived dispatches match the search term."
                        />
                    ) : (
                        <Table
                            containerClassName="border-0 rounded-none"
                            aria-label="Archived dispatches table"
                        >
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Reference</TableHead>
                                    <TableHead>Client</TableHead>
                                    <TableHead>Title</TableHead>
                                    <TableHead>Status & Reason</TableHead>
                                    <TableHead>Archived At</TableHead>
                                    <TableHead className="text-right">
                                        Actions
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredJobs.map((job) => (
                                    <TableRow key={job.id}>
                                        <TableCell className="font-mono font-semibold text-ink">
                                            {job.reference}
                                        </TableCell>
                                        <TableCell className="text-ink">
                                            {job.client}
                                        </TableCell>
                                        <TableCell className="font-medium text-ink">
                                            {job.title}
                                        </TableCell>
                                        <TableCell>
                                            <div className="space-y-1">
                                                <CanonicalStatusBadge
                                                    status={job.status}
                                                />
                                                {job.cancellation_reason && (
                                                    <p className="max-w-xs text-xs text-ink-soft italic">
                                                        “
                                                        {
                                                            job.cancellation_reason
                                                        }
                                                        ”
                                                    </p>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-xs text-ink-soft">
                                            {job.deleted_at
                                                ? formatDateTime(job.deleted_at)
                                                : 'Not recorded'}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {capabilities.restore_dispatch && (
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    onClick={() =>
                                                        setSelectedJob(job)
                                                    }
                                                >
                                                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                                    Restore
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </SectionCard>

                {selectedJob && (
                    <RestoreJobModal
                        job={selectedJob}
                        onClose={() => setSelectedJob(null)}
                    />
                )}
            </div>
        </div>
    );
}

function RestoreJobModal({
    job,
    onClose,
}: {
    job: ArchivedJobViewModel;
    onClose: () => void;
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
                    onClose();
                },
            },
        );
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={`Restore Dispatch ${job.reference}`}
            description="Restoring this dispatch will remove its archived soft-delete flag and return it to active workspace operations."
            size="md"
        >
            <form onSubmit={submit} className="space-y-4" noValidate>
                <div>
                    <label
                        htmlFor="restore-job-reason"
                        className="block text-xs font-semibold text-ink"
                    >
                        Reason for restoration (optional)
                    </label>
                    <input
                        id="restore-job-reason"
                        type="text"
                        value={form.data.reason}
                        onChange={(e) => form.setData('reason', e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm focus:border-brand-strong focus:outline-none"
                        placeholder="e.g. Accidental archive / Reopened with client approval"
                    />
                    {form.errors.reason && (
                        <p className="mt-1 text-xs text-danger">
                            {form.errors.reason}
                        </p>
                    )}
                </div>

                <div className="flex justify-end gap-3 border-t border-line pt-3">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={form.processing}
                    >
                        {form.processing ? 'Restoring…' : 'Confirm Restoration'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
