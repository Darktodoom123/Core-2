import { AlertTriangle, CheckCircle2, FileCheck, SearchX } from 'lucide-react';
import { Button, EmptyState, Skeleton } from '@/components/ui';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatWhen } from '@/lib/formatters';
import type { JobReportViewModel } from '@/types/workspace';
import {
    formatDurationMinutes,
    reportDurationMinutes,
} from './job-report-export';
import { hasSignOff, reportReference } from './report-helpers';

export interface JobReportTableProps {
    reports: JobReportViewModel[];
    selectedId: number | null;
    onSelect: (id: number) => void;
}

/** Dispatch, filer, elapsed time and sign-off; the filer hides beside the detail. */
export function JobReportTable({
    reports,
    selectedId,
    onSelect,
}: JobReportTableProps) {
    const panelOpen = selectedId !== null;

    return (
        <Table
            aria-label="Completion records"
            density="compact"
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead className="pl-4 sm:pl-5">Dispatch</TableHead>
                    {!panelOpen && <TableHead>Filed by</TableHead>}
                    <TableHead>Elapsed</TableHead>
                    <TableHead>Sign-off</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {reports.map((report) => {
                    const selected = report.id === selectedId;
                    const minutes = reportDurationMinutes(report);

                    return (
                        <TableRow
                            key={report.id}
                            selected={selected}
                            className="cursor-pointer align-top"
                            onClick={() => onSelect(report.id)}
                        >
                            <TableCell
                                label="Dispatch"
                                className="min-w-0 pl-4 sm:pl-5"
                            >
                                <button
                                    type="button"
                                    id={`job-report-row-${report.id}`}
                                    aria-current={selected ? 'true' : undefined}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onSelect(report.id);
                                    }}
                                    className="block min-h-11 w-full min-w-0 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    {/* The job title leads; the reference is metadata. */}
                                    <span className="block truncate text-sm font-medium text-ink">
                                        {report.job?.title ??
                                            reportReference(report)}
                                    </span>
                                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                        {report.job?.title && (
                                            <span className="font-mono text-xs text-ink-soft">
                                                {reportReference(report)}
                                            </span>
                                        )}
                                        {report.meter_flag && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-strong">
                                                <AlertTriangle
                                                    className="h-3 w-3 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                Meter below current
                                            </span>
                                        )}
                                    </span>
                                </button>
                            </TableCell>
                            {!panelOpen && (
                                <TableCell label="Filed by" className="text-sm">
                                    <span className="block text-ink">
                                        {report.author?.name ?? 'Unknown'}
                                    </span>
                                    <span className="block text-xs text-ink-soft tabular-nums">
                                        {report.submitted_at
                                            ? formatWhen(report.submitted_at)
                                            : 'Time not recorded'}
                                    </span>
                                </TableCell>
                            )}
                            <TableCell
                                label="Elapsed"
                                className="text-sm whitespace-nowrap text-ink tabular-nums"
                            >
                                {minutes === null
                                    ? 'Not recorded'
                                    : formatDurationMinutes(minutes)}
                            </TableCell>
                            <TableCell label="Sign-off" className="text-sm">
                                {hasSignOff(report) ? (
                                    <span className="flex items-center gap-1 text-ink">
                                        <CheckCircle2
                                            className="h-3.5 w-3.5 shrink-0 text-success-strong"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            {report.signer_name}
                                        </span>
                                    </span>
                                ) : (
                                    <span className="text-xs text-ink-soft">
                                        No client sign-off
                                    </span>
                                )}
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

/** One empty state per cause, each with the action that moves the user on. */
export function JobReportEmptyState({
    filtered,
    onClearFilters,
}: {
    filtered: boolean;
    onClearFilters: () => void;
}) {
    return filtered ? (
        <EmptyState
            compact
            announce
            icon={SearchX}
            title="No records match this search"
            message="Try another search, or clear it to see every completion record."
            primaryAction={
                <Button variant="secondary" onClick={onClearFilters}>
                    Clear search
                </Button>
            }
        />
    ) : (
        <EmptyState
            compact
            announce
            icon={FileCheck}
            title="No completion records yet"
            message="Crews save one from the field app when they complete a job."
        />
    );
}

export function JobReportListSkeleton() {
    return (
        <div aria-busy="true">
            <span className="sr-only" role="status">
                Loading completion records
            </span>
            {[1, 2, 3, 4].map((item) => (
                <div
                    key={item}
                    className="flex items-start gap-4 border-b border-line px-4 py-3 sm:px-5"
                >
                    <div className="space-y-2">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-3 w-40" />
                    </div>
                    <Skeleton className="ml-auto h-4 w-20" />
                </div>
            ))}
        </div>
    );
}
