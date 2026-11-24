import { Link, usePage } from '@inertiajs/react';
import {
    CalendarDays,
    ChevronLeft,
    FileText,
    Inbox,
    Plus,
    Truck,
    Users,
    X,
} from 'lucide-react';
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import {
    Button,
    DestructiveDialog,
    EmptyState,
    SegmentedTabs,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DIRECT_DISPATCH_DISCARD_EVENT } from '@/components/workspace/direct-dispatch';
import { IncomingWork } from '@/components/workspace/incoming-work/incoming-work';
import { LiveDispatchIntake } from '@/components/workspace/live-dispatch-intake';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch-workspace';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { ScheduleBoardMonthView } from '@/components/workspace/schedule-board-month-view';
import { ScheduleBoardWeekView } from '@/components/workspace/schedule-board-week-view';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { localDateKey } from '@/lib/date-utils';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import { DeskEmptyState, DeskJobTable, DeskPager } from './desk-job-table';
import type { DeskEmptyCause } from './desk-job-table';
import { DeskToolbar, hasActiveFilters } from './desk-toolbar';
import {
    deriveDispatchDeskConflicts,
    dispatchDetailUrl,
    EXECUTION_STATUSES,
    formatDeskDate,
    HISTORY_STATUSES,
    jobGroup,
    jobNeedsAssignment,
    jobOverlapsPeriod,
    PREPARATION_STATUSES,
    sourceMatches,
} from './dispatch-desk-helpers';
import { DispatchResources } from './dispatch-resources';
import { DispatchReviewPanel } from './dispatch-review-panel';
import type {
    DispatchDeskMode,
    DispatchDeskPeriod,
    DispatchDeskProps,
    DispatchDeskView,
} from './types';
import { useDispatchDeskState } from './use-dispatch-desk-state';
import { useDispatchSearch } from './use-dispatch-search';

const VIEW_ITEMS: Array<{
    value: DispatchDeskView;
    label: string;
    shortLabel: string;
    icon: typeof Inbox;
}> = [
    {
        value: 'incoming',
        label: 'Incoming work',
        shortLabel: 'Incoming',
        icon: Inbox,
    },
    {
        value: 'schedule',
        label: 'Schedule',
        shortLabel: 'Schedule',
        icon: CalendarDays,
    },
    {
        value: 'in-progress',
        label: 'In progress',
        shortLabel: 'In progress',
        icon: Truck,
    },
    {
        value: 'history',
        label: 'History',
        shortLabel: 'History',
        icon: FileText,
    },
];

const DESKTOP_QUERY = '(min-width: 1024px)';

function subscribeToDesktop(onChange: () => void): () => void {
    if (typeof window.matchMedia !== 'function') {
        return () => {};
    }

    const query = window.matchMedia(DESKTOP_QUERY);
    query.addEventListener('change', onChange);

    return () => query.removeEventListener('change', onChange);
}

/** Calendar and coverage are desktop views; phones always get the list. */
function useIsDesktop(): boolean {
    return useSyncExternalStore(
        subscribeToDesktop,
        () =>
            typeof window.matchMedia !== 'function' ||
            window.matchMedia(DESKTOP_QUERY).matches,
        () => true,
    );
}

function matchesStatus(
    job: DispatchJobViewModel,
    view: DispatchDeskView,
): boolean {
    const status = job.status.value;

    if (view === 'incoming') {
        return false;
    }

    if (view === 'in-progress') {
        return EXECUTION_STATUSES.includes(
            status as (typeof EXECUTION_STATUSES)[number],
        );
    }

    if (view === 'history') {
        return HISTORY_STATUSES.includes(
            status as (typeof HISTORY_STATUSES)[number],
        );
    }

    return (
        PREPARATION_STATUSES.includes(
            status as (typeof PREPARATION_STATUSES)[number],
        ) ||
        EXECUTION_STATUSES.includes(
            status as (typeof EXECUTION_STATUSES)[number],
        )
    );
}

function isUndatedPreparation(job: DispatchJobViewModel): boolean {
    return (
        PREPARATION_STATUSES.includes(
            job.status.value as (typeof PREPARATION_STATUSES)[number],
        ) &&
        job.scheduled_start === null &&
        job.scheduled_end === null
    );
}

export function DispatchDesk({
    jobs: initialJobs,
    clients,
    serviceRequests,
    rentalHandoffs,
    incomingTotal = 0,
    assets = [],
    approvals = [],
    users = [],
    gptRecommendations = [],
    capabilities,
    canCreate,
    headerCreateHandled = false,
    refreshing,
    initialServiceRequestId,
    pendingViewSwitch,
    onConsumePendingViewSwitch,
    onDetailOpenChange,
    resourceCoverage,
}: DispatchDeskProps) {
    const { url: currentWorkspaceUrl } = usePage();
    const returnTo =
        typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}${window.location.hash}`
            : currentWorkspaceUrl || '/?view=dispatch';
    const [incomingCountState, setIncomingCountState] = useState(() => ({
        sourceTotal: incomingTotal,
        count: incomingTotal,
    }));

    if (incomingCountState.sourceTotal !== incomingTotal) {
        setIncomingCountState({
            sourceTotal: incomingTotal,
            count: incomingTotal,
        });
    }

    const incomingCount = incomingCountState.count;
    const setIncomingCount = useCallback((count: number) => {
        setIncomingCountState((current) => ({ ...current, count }));
    }, []);

    const {
        state,
        updateState,
        setMode,
        setPeriod,
        setDate,
        setQuery,
        setSource,
        setAttentionOnly,
        setNeedsAssignmentOnly,
        setSelectedJobId,
        setIntakeMode,
        setPage,
    } = useDispatchDeskState(initialServiceRequestId, currentWorkspaceUrl);
    const isDesktop = useIsDesktop();
    const mode: DispatchDeskMode = isDesktop ? state.mode : 'list';
    const search = useDispatchSearch(state, initialJobs, refreshing);
    const { jobs, contextJobs } = search;
    const [directIntakeDirty, setDirectIntakeDirty] = useState(false);
    const [showResources, setShowResources] = useState(false);
    const [mobileReview, setMobileReview] = useState(
        state.selectedJobId !== null,
    );
    const listPosition = useRef(0);
    const selectedRow = useRef<HTMLElement | null>(null);
    const reviewRef = useRef<HTMLDivElement>(null);
    const resourceRef = useRef<HTMLDivElement>(null);
    const resourceTrigger = useRef<HTMLButtonElement>(null);
    const listStorageKey = `dispatch-list:${state.view}:${state.mode}:${state.period}:${state.date}:${state.query}:${state.source}:${state.attentionOnly}:${state.needsAssignmentOnly}:${state.page}`;
    const intakeRequestId = useMemo(() => {
        if (initialServiceRequestId) {
            return initialServiceRequestId;
        }

        const params = new URLSearchParams(
            typeof window !== 'undefined'
                ? window.location.search
                : (currentWorkspaceUrl?.split('?')[1]?.split('#')[0] ?? ''),
        );
        const value = Number.parseInt(params.get('serviceRequestId') ?? '', 10);

        return Number.isFinite(value) && value > 0 ? value : null;
    }, [currentWorkspaceUrl, initialServiceRequestId]);

    const conflicts = useMemo(
        () =>
            deriveDispatchDeskConflicts({
                jobs: contextJobs,
                assets,
                approvals,
                gptRecommendations,
            }),
        [approvals, assets, gptRecommendations, contextJobs],
    );
    const assignmentCount =
        search.page?.needs_assignment_total ??
        jobs.filter((job) => jobNeedsAssignment(job)).length;
    const attentionCount =
        search.page?.attention_total ??
        jobs.filter((job) =>
            conflicts.some((conflict) => conflict.jobId === job.id),
        ).length;
    const filteredJobs = useMemo(() => {
        const normalizedQuery = state.query.trim().toLowerCase();
        const schedulePeriod = mode === 'list' ? 'day' : state.period;

        return jobs.filter((job) => {
            if (!matchesStatus(job, state.view)) {
                return false;
            }

            if (
                state.view === 'schedule' &&
                !jobOverlapsPeriod(job, state.date, schedulePeriod) &&
                !isUndatedPreparation(job)
            ) {
                return false;
            }

            // A complete server search has already applied these filters.
            if (search.page) {
                return true;
            }

            if (!sourceMatches(job.source, state.source)) {
                return false;
            }

            if (
                state.attentionOnly &&
                state.view !== 'history' &&
                !conflicts.some((conflict) => conflict.jobId === job.id)
            ) {
                return false;
            }

            if (
                state.needsAssignmentOnly &&
                state.view === 'schedule' &&
                !jobNeedsAssignment(job)
            ) {
                return false;
            }

            return (
                normalizedQuery === '' ||
                `${job.reference} ${job.title} ${job.client} ${job.site} ${job.source?.reference ?? ''}`
                    .toLowerCase()
                    .includes(normalizedQuery)
            );
        });
    }, [conflicts, jobs, state, search.page, mode]);

    const upcomingJobs = useMemo(() => {
        if (
            state.view !== 'schedule' ||
            mode !== 'list' ||
            hasActiveFilters(state.view, {
                query: state.query,
                source: state.source,
                attentionOnly: state.attentionOnly,
                needsAssignmentOnly: state.needsAssignmentOnly,
            })
        ) {
            return [];
        }

        const shownIds = new Set(filteredJobs.map((job) => job.id));

        return jobs
            .filter((job) => {
                if (shownIds.has(job.id) || !matchesStatus(job, 'schedule')) {
                    return false;
                }

                if (!job.scheduled_start) {
                    return false;
                }

                const startDate = new Date(job.scheduled_start);

                if (Number.isNaN(startDate.getTime())) {
                    return false;
                }

                return localDateKey(startDate) > state.date;
            })
            .sort(
                (a, b) =>
                    new Date(a.scheduled_start!).getTime() -
                    new Date(b.scheduled_start!).getTime(),
            )
            .slice(0, 5);
    }, [
        filteredJobs,
        jobs,
        mode,
        state.attentionOnly,
        state.date,
        state.needsAssignmentOnly,
        state.query,
        state.source,
        state.view,
    ]);

    const selectedJob = useMemo(
        () =>
            state.selectedJobId === null
                ? null
                : (filteredJobs.find((job) => job.id === state.selectedJobId) ??
                  null),
        [filteredJobs, state.selectedJobId],
    );
    const panelOpen = state.selectedJobId !== null;

    useEffect(() => {
        onDetailOpenChange?.(panelOpen);

        return () => onDetailOpenChange?.(false);
    }, [onDetailOpenChange, panelOpen]);
    const selectedConflicts = useMemo(
        () =>
            selectedJob
                ? conflicts.filter(
                      (conflict) => conflict.jobId === selectedJob.id,
                  )
                : [],
        [conflicts, selectedJob],
    );
    const pendingDeskPatchRef = useRef<(() => void) | null>(null);
    const [discardDraftDialogOpen, setDiscardDraftDialogOpen] = useState(false);

    const changeDesk = (patch: () => void) => {
        if (directIntakeDirty) {
            pendingDeskPatchRef.current = patch;
            setDiscardDraftDialogOpen(true);

            return false;
        }

        patch();

        return true;
    };

    const selectJob = (jobId: number) => {
        listPosition.current = window.scrollY;

        try {
            sessionStorage.setItem(listStorageKey, String(window.scrollY));
        } catch {
            // In-memory restoration still works when browser storage is disabled.
        }

        selectedRow.current =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
        setSelectedJobId(jobId);
        setMobileReview(true);

        if (window.innerWidth < 1024) {
            requestAnimationFrame(() => {
                reviewRef.current?.focus({ preventScroll: true });
                reviewRef.current?.scrollIntoView({ block: 'start' });
            });
        }
    };

    const focusSelectedRow = (jobId: number | null) => {
        const row = selectedRow.current?.isConnected
            ? selectedRow.current
            : document.getElementById(`dispatch-row-${jobId}`);
        row?.focus({ preventScroll: true });
    };

    const backToResults = () => {
        setMobileReview(false);

        try {
            const saved = sessionStorage.getItem(listStorageKey);

            if (saved !== null && Number.isFinite(Number(saved))) {
                listPosition.current = Math.max(0, Number(saved));
            }
        } catch {
            // Use the position captured in this mounted desk.
        }

        requestAnimationFrame(() => {
            focusSelectedRow(state.selectedJobId);
            window.scrollTo({ top: listPosition.current, behavior: 'instant' });
        });
    };

    const closeReview = () => {
        const jobId = state.selectedJobId;

        setSelectedJobId(null);
        setMobileReview(false);
        requestAnimationFrame(() => focusSelectedRow(jobId));
    };

    useEscapeClose(panelOpen && !discardDraftDialogOpen, closeReview);

    const switchView = (value: DispatchDeskView) =>
        changeDesk(() => {
            setMobileReview(false);
            updateState({
                view: value,
                showIntake: value === 'incoming',
                intakeMode: null,
            });
        });

    const toggleIntake = () =>
        switchView(state.view === 'incoming' ? 'schedule' : 'incoming');
    const switchViewRef = useRef(switchView);
    const toggleIntakeRef = useRef(toggleIntake);

    useEffect(() => {
        switchViewRef.current = switchView;
        toggleIntakeRef.current = toggleIntake;
    });

    useEffect(() => {
        if (!pendingViewSwitch) {
            return;
        }

        onConsumePendingViewSwitch?.();
        switchViewRef.current(pendingViewSwitch);
    }, [onConsumePendingViewSwitch, pendingViewSwitch]);

    useEffect(() => {
        const handleToggleIntake = (event: Event) => {
            event.preventDefault();
            toggleIntakeRef.current();
        };

        window.addEventListener(
            'core2:toggle-dispatch-intake',
            handleToggleIntake,
        );

        return () =>
            window.removeEventListener(
                'core2:toggle-dispatch-intake',
                handleToggleIntake,
            );
    }, []);

    const resetFilters = () =>
        changeDesk(() => {
            updateState({
                query: '',
                source: 'all',
                attentionOnly: false,
                needsAssignmentOnly: false,
            });
        });

    const today = localDateKey(new Date());
    const isSchedule = state.view === 'schedule';
    const showList =
        state.view !== 'incoming' && (!isSchedule || mode === 'list');
    const filters = {
        query: state.query,
        source: state.source,
        attentionOnly: state.attentionOnly,
        needsAssignmentOnly: state.needsAssignmentOnly,
    };
    const emptyCause: DeskEmptyCause = hasActiveFilters(state.view, filters)
        ? 'filters'
        : state.view === 'in-progress'
          ? 'in-progress'
          : state.view === 'history'
            ? 'history'
            : 'day';
    const isMobileReviewOpen = panelOpen && mobileReview && !showResources;
    const hideForReview = isMobileReviewOpen && 'hidden lg:block';

    const review = (
        <div
            ref={reviewRef}
            tabIndex={-1}
            className={cn(
                'min-w-0 scroll-mt-20 outline-none',
                !isMobileReviewOpen && 'hidden lg:block',
            )}
        >
            <Button
                variant="secondary"
                className="m-4 mb-0 lg:hidden"
                onClick={backToResults}
            >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Back to results
            </Button>
            <DispatchReviewPanel
                job={selectedJob}
                selectionUnavailable={panelOpen && selectedJob === null}
                conflicts={selectedConflicts}
                returnTo={returnTo}
                recommendations={gptRecommendations}
                capabilities={capabilities}
                onClose={closeReview}
            />
        </div>
    );

    return (
        <div className="workspace-width-contained space-y-4 px-4 pb-6 md:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                {/* The shell header already says "Dispatch". */}
                <h2 className="sr-only">Dispatch desk</h2>
                <nav aria-label="Dispatch work views" className="min-w-0">
                    <SegmentedTabs
                        label="Dispatch work views"
                        role="group"
                        value={state.view}
                        onChange={switchView}
                        items={VIEW_ITEMS.map(
                            ({ value, label, icon: Icon }) => ({
                                id: value,
                                label,
                                count:
                                    value === 'incoming'
                                        ? incomingCount
                                        : value === 'in-progress'
                                          ? jobs.filter((job) =>
                                                EXECUTION_STATUSES.includes(
                                                    job.status
                                                        .value as (typeof EXECUTION_STATUSES)[number],
                                                ),
                                            ).length || undefined
                                          : undefined,
                                icon: (
                                    <Icon
                                        className="hidden h-3.5 w-3.5 sm:block"
                                        aria-hidden="true"
                                    />
                                ),
                            }),
                        )}
                    />
                </nav>
                <div className="flex items-center gap-2">
                    <Button
                        ref={resourceTrigger}
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            const nextOpen = !showResources;
                            setShowResources(nextOpen);

                            if (nextOpen) {
                                requestAnimationFrame(() =>
                                    resourceRef.current?.focus({
                                        preventScroll:
                                            window.innerWidth >= 1280,
                                    }),
                                );
                            }
                        }}
                        aria-expanded={showResources}
                        aria-controls={
                            showResources ? 'dispatch-resources' : undefined
                        }
                    >
                        <Users className="h-4 w-4" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">
                            People &amp; assets
                        </span>
                    </Button>
                    {!headerCreateHandled &&
                        (canCreate || incomingCount > 0) && (
                            <Button
                                id="new-dispatch-trigger"
                                variant={
                                    state.view === 'incoming'
                                        ? 'secondary'
                                        : 'primary'
                                }
                                size="sm"
                                onClick={toggleIntake}
                                aria-expanded={state.view === 'incoming'}
                                aria-controls={
                                    state.view === 'incoming'
                                        ? 'incoming-work-panel'
                                        : undefined
                                }
                            >
                                {state.view === 'incoming' ? (
                                    <X className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Plus
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="sr-only sm:not-sr-only">
                                    {state.view === 'incoming'
                                        ? 'Back to schedule'
                                        : 'New dispatch'}
                                </span>
                                {incomingCount > 0 &&
                                    state.view !== 'incoming' && (
                                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-ink/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                                            {incomingCount}
                                        </span>
                                    )}
                            </Button>
                        )}
                </div>
            </div>

            <div
                className={cn(
                    'grid min-w-0 items-start gap-4',
                    showResources && 'xl:grid-cols-[minmax(0,1fr)_22rem]',
                )}
            >
                <div
                    className={cn(
                        'min-w-0',
                        showResources && 'hidden xl:block',
                    )}
                >
                    {state.view !== 'incoming' && !showList && (
                        <div
                            className={cn(
                                'mb-3 overflow-clip rounded-xl border border-border-raised bg-surface',
                                hideForReview,
                            )}
                        >
                            <DeskToolbar
                                view={state.view}
                                mode={mode}
                                period={state.period}
                                date={state.date}
                                filters={filters}
                                attentionCount={attentionCount}
                                assignmentCount={assignmentCount}
                                completeSearch={Boolean(search.page)}
                                refreshing={refreshing || search.pending}
                                onQuery={(value) =>
                                    changeDesk(() => setQuery(value))
                                }
                                onSource={(value) =>
                                    changeDesk(() => setSource(value))
                                }
                                onAttention={(value) =>
                                    changeDesk(() => setAttentionOnly(value))
                                }
                                onNeedsAssignment={(value) =>
                                    changeDesk(() =>
                                        setNeedsAssignmentOnly(value),
                                    )
                                }
                                onReset={resetFilters}
                                onDate={(value) =>
                                    changeDesk(() => setDate(value))
                                }
                                onMode={(value) =>
                                    changeDesk(() => setMode(value))
                                }
                                onPeriod={(value) =>
                                    changeDesk(() => setPeriod(value))
                                }
                            />
                        </div>
                    )}
                    {search.error && state.view !== 'incoming' && (
                        <div
                            role="alert"
                            className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink"
                        >
                            {search.error}
                            <Button variant="secondary" onClick={search.retry}>
                                Retry search
                            </Button>
                        </div>
                    )}
                    {search.page &&
                        state.view !== 'incoming' &&
                        state.page > search.page.last_page && (
                            <Button
                                variant="secondary"
                                className="mb-3"
                                onClick={() => {
                                    setMobileReview(false);
                                    setPage(1);
                                }}
                            >
                                Back to first page
                            </Button>
                        )}

                    {state.view === 'incoming' &&
                    state.intakeMode === 'manual' ? (
                        <section
                            id="incoming-work-panel"
                            className="bg-canvas"
                            aria-label="Direct dispatch"
                        >
                            <LiveDispatchIntake
                                clients={clients}
                                serviceRequests={serviceRequests}
                                rentalHandoffs={rentalHandoffs}
                                incomingTotal={incomingTotal}
                                capabilities={capabilities}
                                initialMode="manual"
                                onDirtyChange={setDirectIntakeDirty}
                                onBackToQueue={() => setIntakeMode(null)}
                                onClose={() => {
                                    setDirectIntakeDirty(false);
                                    updateState({
                                        showIntake: false,
                                        intakeMode: null,
                                        view: 'schedule',
                                    });
                                }}
                            />
                        </section>
                    ) : state.view === 'incoming' ? (
                        <IncomingWork
                            clients={clients}
                            assets={assets}
                            serviceRequests={serviceRequests}
                            rentalHandoffs={rentalHandoffs}
                            capabilities={capabilities}
                            initialRequestId={intakeRequestId}
                            onIncomingTotalChange={setIncomingCount}
                            onCreateDirect={() => setIntakeMode('manual')}
                        />
                    ) : null}

                    {isSchedule && mode !== 'list' && (
                        <>
                            {mode === 'calendar' &&
                                search.page &&
                                search.page.last_page > 1 && (
                                    <p
                                        className="mb-3 rounded-xl border border-warning/40 bg-warning-soft px-5 py-3 text-sm text-warning-strong"
                                        role="status"
                                    >
                                        Calendar shows page{' '}
                                        {search.page.current_page} of{' '}
                                        {search.page.last_page} for this period.
                                        Other dispatches are on later pages.
                                    </p>
                                )}
                            <div
                                className={cn(
                                    'grid min-w-0 items-start gap-4',
                                    mode === 'calendar' &&
                                        panelOpen &&
                                        'lg:grid-cols-[minmax(0,1fr)_25rem]',
                                )}
                            >
                                <div className="min-w-0">
                                    <ScheduleSurface
                                        mode={mode}
                                        jobs={filteredJobs}
                                        assets={assets}
                                        users={users.filter(
                                            (user) =>
                                                user.role === 'driver' ||
                                                user.role === 'crane_operator',
                                        )}
                                        conflicts={conflicts}
                                        date={state.date}
                                        period={state.period}
                                        resourceCoverage={resourceCoverage}
                                        onDate={(value) =>
                                            changeDesk(() => setDate(value))
                                        }
                                        onSelectJob={selectJob}
                                    />
                                </div>
                                {mode === 'calendar' && panelOpen && (
                                    <div className="min-w-0">{review}</div>
                                )}
                            </div>
                        </>
                    )}

                    {showList && (
                        <div
                            className={cn(
                                'grid min-w-0 items-start gap-4',
                                panelOpen &&
                                    'lg:grid-cols-[minmax(0,1fr)_25rem]',
                            )}
                        >
                            <div
                                className={cn(
                                    'min-w-0 space-y-4',
                                    hideForReview,
                                )}
                            >
                                <div
                                    data-surface-card=""
                                    data-elevation="1"
                                    className="elevation-1 min-w-0 overflow-clip rounded-xl border border-border-raised bg-surface"
                                >
                                    <DeskToolbar
                                        view={state.view}
                                        mode={mode}
                                        period={state.period}
                                        date={state.date}
                                        filters={filters}
                                        attentionCount={attentionCount}
                                        assignmentCount={assignmentCount}
                                        completeSearch={Boolean(search.page)}
                                        refreshing={
                                            refreshing || search.pending
                                        }
                                        onQuery={(value) =>
                                            changeDesk(() => setQuery(value))
                                        }
                                        onSource={(value) =>
                                            changeDesk(() => setSource(value))
                                        }
                                        onAttention={(value) =>
                                            changeDesk(() =>
                                                setAttentionOnly(value),
                                            )
                                        }
                                        onNeedsAssignment={(value) =>
                                            changeDesk(() =>
                                                setNeedsAssignmentOnly(value),
                                            )
                                        }
                                        onReset={resetFilters}
                                        onDate={(value) =>
                                            changeDesk(() => setDate(value))
                                        }
                                        onMode={(value) =>
                                            changeDesk(() => setMode(value))
                                        }
                                        onPeriod={(value) =>
                                            changeDesk(() => setPeriod(value))
                                        }
                                    />
                                    <DeskJobTable
                                        jobs={filteredJobs}
                                        conflicts={conflicts}
                                        selectedJobId={state.selectedJobId}
                                        dateKey={isSchedule ? state.date : null}
                                        refreshing={refreshing}
                                        onSelectJob={selectJob}
                                        empty={
                                            <DeskEmptyState
                                                cause={emptyCause}
                                                dayLabel={formatDeskDate(
                                                    state.date,
                                                )}
                                                isToday={state.date === today}
                                                incomingCount={incomingCount}
                                                onClearFilters={resetFilters}
                                                onIncoming={() =>
                                                    switchView('incoming')
                                                }
                                                onToday={() =>
                                                    changeDesk(() =>
                                                        setDate(today),
                                                    )
                                                }
                                                onSchedule={() =>
                                                    switchView('schedule')
                                                }
                                            />
                                        }
                                    />
                                    {filteredJobs.length > 0 && (
                                        <DeskPager
                                            page={search.page ?? null}
                                            shown={filteredJobs.length}
                                            pending={search.pending}
                                            snapshotNote={
                                                search.page
                                                    ? null
                                                    : search.error
                                                      ? 'Limited snapshot; complete search is unavailable.'
                                                      : 'Complete results are still loading.'
                                            }
                                            onPage={(page) => {
                                                setMobileReview(false);
                                                setPage(page);
                                            }}
                                        />
                                    )}
                                </div>

                                {upcomingJobs.length > 0 && (
                                    <section
                                        aria-label="Coming up dispatches"
                                        data-surface-card=""
                                        data-elevation="1"
                                        className="elevation-1 min-w-0 overflow-clip rounded-xl border border-border-raised bg-surface"
                                    >
                                        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-sm font-semibold text-ink">
                                                    Coming up
                                                </h3>
                                                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-surface-subtle px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft tabular-nums">
                                                    {upcomingJobs.length}
                                                </span>
                                            </div>
                                            <span className="text-xs text-ink-soft">
                                                Scheduled after{' '}
                                                {formatDeskDate(state.date)}
                                            </span>
                                        </div>
                                        <ul className="divide-y divide-line">
                                            {upcomingJobs.map((job) => {
                                                const startDateKey =
                                                    job.scheduled_start
                                                        ? localDateKey(
                                                              new Date(
                                                                  job.scheduled_start,
                                                              ),
                                                          )
                                                        : null;

                                                return (
                                                    <li key={job.id}>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (
                                                                    startDateKey
                                                                ) {
                                                                    changeDesk(
                                                                        () => {
                                                                            setDate(
                                                                                startDateKey,
                                                                            );
                                                                            selectJob(
                                                                                job.id,
                                                                            );
                                                                        },
                                                                    );
                                                                } else {
                                                                    selectJob(
                                                                        job.id,
                                                                    );
                                                                }
                                                            }}
                                                            className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring sm:px-5"
                                                        >
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className="font-mono text-xs font-semibold text-ink-soft">
                                                                        {
                                                                            job.reference
                                                                        }
                                                                    </span>
                                                                    <CanonicalStatusBadge
                                                                        status={
                                                                            job.status
                                                                        }
                                                                    />
                                                                    <span className="truncate text-sm font-semibold text-ink">
                                                                        {
                                                                            job.title
                                                                        }
                                                                    </span>
                                                                </div>
                                                                <p className="mt-0.5 truncate text-xs text-ink-soft">
                                                                    {job.client}
                                                                    {job.site
                                                                        ? ` · ${job.site}`
                                                                        : ''}
                                                                </p>
                                                            </div>
                                                            <span className="shrink-0 font-mono text-xs font-medium text-ink-soft tabular-nums">
                                                                {startDateKey
                                                                    ? formatDeskDate(
                                                                          startDateKey,
                                                                      )
                                                                    : formatWorkWindow(
                                                                          job.scheduled_start,
                                                                          job.scheduled_end,
                                                                      )}
                                                            </span>
                                                        </button>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </section>
                                )}
                            </div>
                            {panelOpen && (
                                <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
                                    {review}
                                </div>
                            )}
                        </div>
                    )}
                </div>
                {showResources && (
                    <div
                        ref={resourceRef}
                        tabIndex={-1}
                        className="elevation-2 min-w-0 overflow-clip rounded-xl border border-border-raised bg-surface outline-none xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto"
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-line p-4">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-ink">
                                    {selectedJob
                                        ? `${selectedJob.reference} · ${selectedJob.title}`
                                        : 'Resource overview'}
                                </p>
                                {selectedJob && (
                                    <p className="mt-1 text-xs text-ink-soft">
                                        {formatWorkWindow(
                                            selectedJob.scheduled_start,
                                            selectedJob.scheduled_end,
                                        )}
                                    </p>
                                )}
                                {selectedJob && (
                                    <Link
                                        href={dispatchDetailUrl(
                                            selectedJob,
                                            returnTo,
                                        )}
                                        className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline decoration-brand underline-offset-2"
                                    >
                                        {jobGroup(selectedJob) === 'preparation'
                                            ? 'Check eligibility & assign'
                                            : 'View dispatch resources'}
                                    </Link>
                                )}
                            </div>
                            <Button
                                variant="secondary"
                                aria-label="Close people and assets"
                                onClick={() => {
                                    setShowResources(false);
                                    requestAnimationFrame(() =>
                                        resourceTrigger.current?.focus(),
                                    );
                                }}
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        </div>
                        <DispatchResources
                            users={users}
                            assets={assets}
                            jobs={contextJobs}
                            initialDate={state.date}
                            returnTo={returnTo}
                            refreshing={refreshing}
                            selectedJob={selectedJob}
                            onSelectJob={selectJob}
                        />
                    </div>
                )}
            </div>
            <DestructiveDialog
                open={discardDraftDialogOpen}
                onClose={() => {
                    pendingDeskPatchRef.current = null;
                    setDiscardDraftDialogOpen(false);
                }}
                title="Discard direct dispatch draft?"
                consequence="Discard this direct dispatch draft? Unsaved details will be lost."
                safeLabel="Keep editing"
                confirmLabel="Discard draft"
                onConfirm={() => {
                    const patch = pendingDeskPatchRef.current;
                    pendingDeskPatchRef.current = null;
                    setDiscardDraftDialogOpen(false);
                    window.dispatchEvent(
                        new Event(DIRECT_DISPATCH_DISCARD_EVENT),
                    );
                    setDirectIntakeDirty(false);
                    patch?.();
                }}
            />
        </div>
    );
}

function ScheduleSurface({
    mode,
    jobs,
    assets,
    users,
    conflicts,
    date,
    period,
    resourceCoverage,
    onDate,
    onSelectJob,
}: {
    mode: DispatchDeskMode;
    jobs: DispatchJobViewModel[];
    assets: DispatchDeskProps['assets'];
    users: DispatchDeskProps['users'];
    conflicts: DerivedConflict[];
    date: string;
    period: DispatchDeskPeriod;
    resourceCoverage?: ReactNode;
    onDate: (value: string) => void;
    onSelectJob: (id: number) => void;
}) {
    const safeAssets = assets ?? [];
    const safeUsers = users ?? [];

    if (mode === 'resources') {
        return (
            <>
                {resourceCoverage ?? (
                    <EmptyState
                        icon={Users}
                        title="Resource coverage unavailable"
                        message="This workspace did not provide an operational coverage surface for the selected planning context."
                    />
                )}
            </>
        );
    }

    return (
        <div className="space-y-3 border-b border-line bg-canvas p-4 lg:p-6">
            {period === 'day' ? (
                <div className="overflow-hidden rounded-xl border border-line bg-surface">
                    <ScheduleBoardTable
                        jobs={jobs}
                        assets={safeAssets}
                        users={safeUsers}
                        derivedConflicts={conflicts}
                        category="all"
                        conflictsOnly={false}
                        selectedDate={date}
                        onSelectJob={onSelectJob}
                    />
                </div>
            ) : period === 'week' ? (
                <ScheduleBoardWeekView
                    jobs={jobs}
                    assets={safeAssets}
                    users={safeUsers}
                    selectedDate={date}
                    onSelectDate={onDate}
                    onSelectJob={onSelectJob}
                    category="all"
                    conflictsOnly={false}
                    derivedConflicts={conflicts}
                />
            ) : (
                <ScheduleBoardMonthView
                    jobs={jobs}
                    assets={safeAssets}
                    selectedDate={date}
                    onSelectDate={onDate}
                    onSelectJob={onSelectJob}
                    category="all"
                    conflictsOnly={false}
                    derivedConflicts={conflicts}
                    users={safeUsers}
                />
            )}
        </div>
    );
}
