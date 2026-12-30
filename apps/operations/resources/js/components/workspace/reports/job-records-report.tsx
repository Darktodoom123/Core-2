import { AlertTriangle, ChevronLeft, Download, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { cn } from '@/lib/utils';
import type {
    JobReportViewModel,
    PaginationMeta,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { JobReportDetail } from './job-report-detail';
import { jobReportsPacketUrl } from './job-report-export';
import {
    JobReportEmptyState,
    JobReportListSkeleton,
    JobReportTable,
} from './job-report-table';
import { ReportEmpty } from './report-parts';
import { periodLabel } from './report-period';
import type { ReportPeriodValue } from './report-period';
import { useReportQuery } from './use-report-query';

/** The completion records of the days: the list beside the open record. */
export function JobRecordsReport({
    reports,
    capabilities,
    pagination,
    period,
    onShowAllDates,
}: {
    reports: JobReportViewModel[];
    capabilities: WorkspaceCapabilities;
    pagination?: PaginationMeta;
    period: ReportPeriodValue;
    onShowAllDates: () => void;
}) {
    const query = useReportQuery();
    const { state } = query;
    const [mobileDetail, setMobileDetail] = useState(state.selectedId !== null);
    const detailRef = useRef<HTMLDivElement>(null);
    const selected =
        reports.find((report) => report.id === state.selectedId) ?? null;
    const filtered = state.search.trim() !== '' || state.meterFlagged;
    const showMobileDetail = selected !== null && mobileDetail;

    const select = (id: number) => {
        query.selectReport(id);
        setMobileDetail(true);

        if (!window.matchMedia?.('(min-width: 1024px)').matches) {
            window.requestAnimationFrame(() => detailRef.current?.focus());
        }
    };

    const focusSelectedRow = () => {
        const rowId = `job-report-row-${selected?.id}`;

        window.requestAnimationFrame(() =>
            document.getElementById(rowId)?.focus(),
        );
    };

    const closeDetail = () => {
        focusSelectedRow();
        query.selectReport(null);
        setMobileDetail(false);
    };

    useEscapeClose(selected !== null, closeDetail);

    return (
        <div
            className={cn(
                'grid min-w-0 items-start gap-4',
                selected && 'lg:grid-cols-[minmax(0,1fr)_25rem]',
            )}
        >
            <div
                data-surface-card=""
                data-elevation="1"
                className={cn(
                    'elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface',
                    showMobileDetail && 'hidden lg:block',
                )}
            >
                <FilterBar label="Report filters" className="px-4 sm:px-5">
                    <label className="relative w-full sm:w-64">
                        <span className="sr-only">
                            Search completion records
                        </span>
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={query.searchDraft}
                            onChange={(event) => {
                                setMobileDetail(false);
                                query.changeSearch(event.target.value);
                            }}
                            placeholder="Job, title, crew or record text"
                            className="h-11 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                        />
                    </label>
                    <button
                        type="button"
                        aria-pressed={state.meterFlagged}
                        onClick={() => {
                            setMobileDetail(false);
                            query.toggleMeterFlagged();
                        }}
                        className={cn(
                            'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:h-9',
                            state.meterFlagged
                                ? 'border-warning bg-warning-soft text-warning-strong'
                                : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                        )}
                    >
                        <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        Meter flagged
                    </button>
                    {query.pending && (
                        <span role="status" className="text-xs text-ink-soft">
                            Refreshing…
                        </span>
                    )}
                </FilterBar>

                <section
                    aria-label="Completion record list"
                    aria-busy={query.pending || undefined}
                    className={cn(
                        'min-w-0 bg-surface',
                        showMobileDetail && 'hidden lg:block',
                    )}
                >
                    {reports.length === 0 ? (
                        query.pending ? (
                            <JobReportListSkeleton />
                        ) : !filtered && !period.all ? (
                            <div className="p-4">
                                <ReportEmpty
                                    message={`No completion record from ${periodLabel(period.from, period.to)}.`}
                                    action={
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={onShowAllDates}
                                        >
                                            Show all dates
                                        </Button>
                                    }
                                />
                            </div>
                        ) : (
                            <JobReportEmptyState
                                filtered={filtered}
                                onClearFilters={query.clearSearch}
                            />
                        )
                    ) : (
                        <>
                            <JobReportTable
                                reports={reports}
                                selectedId={selected?.id ?? null}
                                onSelect={select}
                            />
                            <ListPager
                                page={pagination}
                                shown={reports.length}
                                noun={['record', 'records']}
                                label="Completion record pages"
                                pending={query.pending}
                                onPage={(page) => {
                                    setMobileDetail(false);
                                    query.setPage(page);
                                }}
                            />
                            <p className="border-t border-line px-4 py-2 text-sm sm:px-5">
                                <a
                                    href={jobReportsPacketUrl(
                                        reports.map((report) => report.id),
                                    )}
                                    download
                                    className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline underline-offset-4 lg:min-h-9"
                                >
                                    <Download
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    PDF of the records on this page, one per
                                    sheet
                                </a>
                            </p>
                        </>
                    )}
                </section>
            </div>

            {selected && (
                <div
                    ref={detailRef}
                    tabIndex={-1}
                    className={cn(
                        'min-w-0 outline-none lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto',
                        !showMobileDetail && 'hidden lg:block',
                    )}
                >
                    <Button
                        variant="secondary"
                        className="mb-3 lg:hidden"
                        onClick={() => {
                            focusSelectedRow();
                            setMobileDetail(false);
                        }}
                    >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        Back to results
                    </Button>
                    <JobReportDetail
                        key={selected.id}
                        report={selected}
                        capabilities={capabilities}
                        onClose={closeDetail}
                    />
                </div>
            )}
        </div>
    );
}
