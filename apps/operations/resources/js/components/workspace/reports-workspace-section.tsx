import { ChevronLeft, Download, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { FilterBar, SegmentedTabs } from '@/components/ui/surface';
import { ExportsSurface } from '@/components/workspace/exports-workspace-section';
import type { WeeklyFuelSummaryData } from '@/components/workspace/fuel/fuel-helpers';
import { WeeklyFuelSummaryPanel } from '@/components/workspace/fuel/fuel-records-panel';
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

type ReportView = 'jobs' | 'asset' | 'fuel' | 'exports';

function readUrlParam(key: string): string | null {
    return typeof window === 'undefined'
        ? null
        : new URLSearchParams(window.location.search).get(key);
}

/**
 * Unified Reports Hub (Penpot M08, M09, M09b):
 * - Job reports (completion records)
 * - Asset weekly
 * - Fuel summary
 * - Exports (7 datasets)
 */
export function ReportsSurface({
    reports = [],
    exports = [],
    capabilities,
    total,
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
    const canExportReports = capabilities.export_reports;

    const [initialAssetId] = useState<number | null>(() => {
        const id = Number(readUrlParam('asset_id'));

        return Number.isInteger(id) && id > 0 ? id : null;
    });

    const [view, setView] = useState<ReportView>(() => {
        const param = readUrlParam('report');

        if (param === 'asset' && canViewAssetReports) {
            return 'asset';
        }

        if (param === 'fuel') {
            return 'fuel';
        }

        if (param === 'exports' && canExportReports) {
            return 'exports';
        }

        return 'jobs';
    });

    const [weeklyFuelSummary, setWeeklyFuelSummary] =
        useState<WeeklyFuelSummaryData | null>(null);
    const [fuelSummaryLoading, setFuelSummaryLoading] = useState(false);
    const [fuelSummaryError, setFuelSummaryError] = useState<string | null>(
        null,
    );

    const changeView = (next: ReportView) => {
        setView(next);

        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);

            if (next === 'jobs') {
                url.searchParams.delete('report');
            } else {
                url.searchParams.set('report', next);
            }

            window.history.replaceState(
                window.history.state,
                '',
                `${url.pathname}${url.search}${url.hash}`,
            );
        }
    };

    // Shell header "Export list" button opens the quick export dialog (Penpot F32).
    useEffect(() => {
        if (!canExportReports) {
            return;
        }

        const handleOpenExport = () => setShowExport(true);
        window.addEventListener('core2:reports-export', handleOpenExport);

        return () =>
            window.removeEventListener(
                'core2:reports-export',
                handleOpenExport,
            );
    }, [canExportReports]);

    // Load weekly fuel summary when the Fuel summary tab is opened.
    useEffect(() => {
        if (view !== 'fuel' || weeklyFuelSummary !== null) {
            return;
        }

        const controller = new AbortController();

        const load = async () => {
            await Promise.resolve();

            if (controller.signal.aborted) {
                return;
            }

            setFuelSummaryLoading(true);
            setFuelSummaryError(null);

            try {
                const response = await fetch(
                    '/operations/reports/weekly-fuel-summary',
                    {
                        signal: controller.signal,
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                    },
                );

                if (!response.ok) {
                    throw new Error('Could not load weekly fuel summary.');
                }

                const payload = (await response.json()) as {
                    data?: WeeklyFuelSummaryData;
                };

                if (!controller.signal.aborted && payload.data) {
                    setWeeklyFuelSummary(payload.data);
                }
            } catch (error: unknown) {
                if (!controller.signal.aborted) {
                    setFuelSummaryError(
                        error instanceof Error
                            ? error.message
                            : 'Could not load weekly fuel summary.',
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setFuelSummaryLoading(false);
                }
            }
        };

        void load();

        return () => controller.abort();
    }, [view, weeklyFuelSummary]);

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

    const reportTabs: Array<{
        value: ReportView;
        label: string;
        count?: number;
    }> = [
        {
            value: 'jobs',
            label: 'Job reports',
            count: pagination?.total ?? total ?? reports.length,
        },
        ...(canViewAssetReports
            ? [{ value: 'asset' as const, label: 'Asset weekly' }]
            : []),
        { value: 'fuel', label: 'Fuel summary' },
        ...(canExportReports
            ? [
                  {
                      value: 'exports' as const,
                      label: 'Exports',
                      count: readyExports > 0 ? readyExports : undefined,
                  },
              ]
            : []),
    ];

    return (
        <div className="min-w-0">
            <div className="border-b border-line bg-surface px-4 py-2.5 sm:px-5 lg:px-7">
                <SegmentedTabs<ReportView>
                    label="Report views"
                    value={view}
                    onChange={changeView}
                    idPrefix="reports"
                    options={reportTabs}
                />
            </div>

            {view === 'asset' ? (
                <div
                    role="tabpanel"
                    id="reports-panel-asset"
                    aria-labelledby="reports-tab-asset"
                    className="p-4 md:p-6"
                >
                    <AssetWeeklyReportView initialAssetId={initialAssetId} />
                </div>
            ) : view === 'fuel' ? (
                <div
                    role="tabpanel"
                    id="reports-panel-fuel"
                    aria-labelledby="reports-tab-fuel"
                    className="p-4 md:p-6"
                >
                    <div
                        data-surface-card="true"
                        className="elevation-1 mx-auto max-w-[1400px] overflow-clip rounded-xl border border-line bg-surface"
                    >
                        <WeeklyFuelSummaryPanel
                            summary={weeklyFuelSummary}
                            loading={fuelSummaryLoading}
                            error={fuelSummaryError}
                        />
                    </div>
                </div>
            ) : view === 'exports' && canExportReports ? (
                <div
                    role="tabpanel"
                    id="reports-panel-exports"
                    aria-labelledby="reports-tab-exports"
                    className="p-4 md:p-6"
                >
                    <div className="mx-auto max-w-[1600px]">
                        <ExportsSurface
                            exports={exports}
                            capabilities={capabilities}
                        />
                    </div>
                </div>
            ) : (
                // Left filter+table sheet and right 400px DetailPanel sheet separated by 16px canvas gap (Penpot M08).
                <div
                    role="tabpanel"
                    id="reports-panel-jobs"
                    aria-labelledby="reports-tab-jobs"
                    className="p-4 md:p-6"
                >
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
                                        className="h-11 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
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
                                {canExportReports && (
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
                                className={cn(
                                    'min-w-0 bg-surface',
                                    showMobileDetail && 'hidden lg:block',
                                )}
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

            {showExport && canExportReports && (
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
