import { ChevronLeft, Download, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { AssetWeeklyReportView } from '@/components/workspace/reports/asset-weekly-report';
import { JobReportDetail } from '@/components/workspace/reports/job-report-detail';
import { JobReportExportDialog } from '@/components/workspace/reports/job-report-export-dialog';
import {
    JobReportEmptyState,
    JobReportListSkeleton,
    JobReportTable,
} from '@/components/workspace/reports/job-report-table';
import { useReportQuery } from '@/components/workspace/reports/use-report-query';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { cn } from '@/lib/utils';
import type {
    JobReportViewModel,
    PaginationMeta,
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

type ReportView = 'jobs' | 'asset';

function readUrlParam(key: string): string | null {
    return typeof window === 'undefined'
        ? null
        : new URLSearchParams(window.location.search).get(key);
}

/**
 * Completion records: one per job, saved by the crew when they complete it.
 * One toolbar, one list, and the selected record beside it. Search and page
 * are applied by the server. Managers also get the asset weekly report.
 */
export function ReportsSurface({
    reports = [],
    exports = [],
    capabilities,
    pagination,
}: {
    reports?: JobReportViewModel[];
    exports?: ReportExportViewModel[];
    capabilities: WorkspaceCapabilities;
    total?: number;
    pagination?: PaginationMeta;
}) {
    const query = useReportQuery();
    const { state } = query;
    const [showExport, setShowExport] = useState(false);
    const [mobileDetail, setMobileDetail] = useState(state.selectedId !== null);
    const detailRef = useRef<HTMLDivElement>(null);

    const canViewAssetReports = capabilities.view_asset_reports;
    const [initialAssetId] = useState<number | null>(() => {
        const id = Number(readUrlParam('asset_id'));

        return Number.isInteger(id) && id > 0 ? id : null;
    });
    const [view] = useState<ReportView>(() =>
        canViewAssetReports && readUrlParam('report') === 'asset'
            ? 'asset'
            : 'jobs',
    );

    const selected =
        reports.find((report) => report.id === state.selectedId) ?? null;
    const filtered = state.search.trim() !== '';
    const readyExports = exports.filter(
        (item) => item.status.value === 'completed' && !item.is_expired,
    ).length;
    const showMobileDetail = selected !== null && mobileDetail;

    const select = (id: number) => {
        query.selectReport(id);
        setMobileDetail(true);

        // On phones the detail replaces the list, so move focus to it.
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

    useEscapeClose(selected !== null && !showExport, closeDetail);

    return (
        <div>
            {view === 'asset' ? (
                <div className="p-4 sm:p-5 lg:px-7">
                    <AssetWeeklyReportView initialAssetId={initialAssetId} />
                </div>
            ) : (
                // Left filter+table sheet and right 400px DetailPanel sheet separated by 16px canvas gap (Penpot v3 M08).
                <div className="p-4 md:px-6 md:pt-2 md:pb-6">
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
                                'elevation-1 min-w-0 overflow-clip rounded-xl border border-border-raised bg-surface',
                                showMobileDetail && 'hidden lg:block',
                            )}
                        >
                            <FilterBar
                                label="Report filters"
                                className="px-4 sm:px-5"
                            >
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
                                            query.changeSearch(
                                                event.target.value,
                                            );
                                        }}
                                        placeholder="Job, title, crew or record text"
                                        className="h-11 w-full rounded-md border border-line bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                                    />
                                </label>
                                {query.pending && (
                                    <span
                                        role="status"
                                        className="text-xs text-ink-soft"
                                    >
                                        Refreshing…
                                    </span>
                                )}
                                {capabilities.export_reports && (
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        className="text-xs font-medium sm:ml-auto"
                                        onClick={() => setShowExport(true)}
                                    >
                                        <Download
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                        {readyExports > 0
                                            ? `Export records (${readyExports} ready)`
                                            : 'Export records'}
                                    </Button>
                                )}
                            </FilterBar>

                            <section
                                aria-label="Completion record list"
                                aria-busy={query.pending || undefined}
                                className="min-w-0 bg-surface"
                            >
                                {reports.length === 0 ? (
                                    query.pending ? (
                                        <JobReportListSkeleton />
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
                                    <ChevronLeft
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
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
                </div>
            )}

            {showExport && capabilities.export_reports && (
                <JobReportExportDialog
                    exports={exports}
                    capabilities={capabilities}
                    visibleReports={reports}
                    matchingTotal={pagination?.total ?? reports.length}
                    onClose={() => setShowExport(false)}
                />
            )}
        </div>
    );
}
