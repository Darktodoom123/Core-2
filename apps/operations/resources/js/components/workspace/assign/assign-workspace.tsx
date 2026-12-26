import { Link, router, usePage } from '@inertiajs/react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buttonVariants } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import { ShiftHistoryLog } from '@/components/workspace/assign/shift-history-log';
import { DispatchResources } from '@/components/workspace/dispatch-desk/dispatch-resources';
import { ResourceCoverageWorkspace } from '@/components/workspace/project-planning-workspace';
import { localDateKey } from '@/lib/date-utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
    ProjectPlanningViewModel,
} from '@/types/workspace';

export type AssignTab = 'people' | 'equipment' | 'coverage' | 'hours';

/** The tab named by `assign_tab`; Operators (`people`) by default. */
export function assignTabFromUrl(url: string): AssignTab {
    const query = url.includes('?') ? url.slice(url.indexOf('?')) : '';
    const value = new URLSearchParams(query).get('assign_tab');

    if (value === 'coverage') {
        return 'coverage';
    }

    if (value === 'equipment') {
        return 'equipment';
    }

    if (value === 'hours') {
        return 'hours';
    }

    return 'people';
}

/** The operator search term named by `operator_search`, if present. */
export function operatorSearchFromUrl(url: string): string {
    const query = url.includes('?') ? url.slice(url.indexOf('?')) : '';

    return (new URLSearchParams(query).get('operator_search') ?? '').trim();
}

/**
 * Assign (Penpot M15, M19, M20): Operators, Equipment, and Coverage plans.
 * Assigning crew to a job starts from that dispatch, so rows link to the
 * dispatch and the docked inspector shows non-PII qualifications and HoS.
 */
export function AssignWorkspace({
    users,
    assets,
    jobs,
    planning,
    refreshing,
}: {
    users: DispatchResourceUserViewModel[];
    assets: AssetViewModel[];
    jobs: DispatchJobViewModel[];
    planning?: ProjectPlanningViewModel | null;
    refreshing: boolean;
}) {
    const { url } = usePage();
    const [prevUrl, setPrevUrl] = useState(url);
    const [tab, setTab] = useState<AssignTab>(() => assignTabFromUrl(url));
    const [operatorSearch, setOperatorSearch] = useState<string>(() =>
        operatorSearchFromUrl(url),
    );
    const [today] = useState(() => localDateKey(new Date()));

    if (url !== prevUrl) {
        const prevSearch = operatorSearchFromUrl(prevUrl);
        const nextSearch = operatorSearchFromUrl(url);
        setPrevUrl(url);
        setTab(assignTabFromUrl(url));

        if (nextSearch !== prevSearch) {
            setOperatorSearch(nextSearch);
        }
    }

    const operatorCount = useMemo(
        () =>
            users.filter(
                (user) =>
                    ['driver', 'crane_operator', 'field_foreman'].includes(
                        user.role ?? '',
                    ) ||
                    user.availability_status !== null ||
                    user.has_credentials,
            ).length,
        [users],
    );
    const coverageCount = planning?.projects?.length ?? 0;

    const [createRequest, setCreateRequest] = useState(0);
    const handledCreateRef = useRef(0);

    const changeTab = (next: AssignTab) => {
        // Leaving for another tab drops a create request that was still waiting.
        handledCreateRef.current = createRequest;
        setTab(next);
        const current = new URL(window.location.href);

        if (next !== 'people') {
            current.searchParams.set('assign_tab', next);
        } else {
            current.searchParams.delete('assign_tab');
        }

        router.replace({
            url: `${current.pathname}${current.search}${current.hash}`,
            preserveScroll: true,
            preserveState: true,
        });
    };

    // Shell header "+ New coverage plan" action switches straight to Coverage
    // and asks the coverage workspace to open its create dialog.
    useEffect(() => {
        const handleNewCoverage = () => {
            setTab('coverage');
            const current = new URL(window.location.href);
            current.searchParams.set('assign_tab', 'coverage');
            router.replace({
                url: `${current.pathname}${current.search}${current.hash}`,
                preserveScroll: true,
                preserveState: true,
            });
            setCreateRequest((count) => count + 1);
        };

        window.addEventListener('core2:assign-new-coverage', handleNewCoverage);

        return () =>
            window.removeEventListener(
                'core2:assign-new-coverage',
                handleNewCoverage,
            );
    }, []);

    // The plans may still be loading, so hold the request until their listener is mounted.
    useEffect(() => {
        if (
            createRequest === handledCreateRef.current ||
            tab !== 'coverage' ||
            !planning
        ) {
            return;
        }

        handledCreateRef.current = createRequest;
        window.dispatchEvent(new CustomEvent('core2:coverage-open-create'));
    }, [createRequest, planning, tab]);

    const activeScopeTab: 'people' | 'coverage' =
        tab === 'coverage' ? 'coverage' : 'people';

    return (
        <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-1 pb-3 sm:px-5 lg:px-7">
                <div className="flex flex-wrap items-center gap-3">
                    <SegmentedTabs<'people' | 'coverage'>
                        label="Assign"
                        value={activeScopeTab}
                        onChange={(next) => changeTab(next)}
                        idPrefix="assign"
                        options={[
                            {
                                value: 'people',
                                label: 'Operators',
                                count: operatorCount,
                            },
                            {
                                value: 'coverage',
                                label: 'Coverage plans',
                                count:
                                    coverageCount > 0
                                        ? coverageCount
                                        : undefined,
                            },
                        ]}
                    />
                    {(tab === 'hours' || tab === 'equipment') && (
                        <button
                            type="button"
                            onClick={() => changeTab('people')}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            <ArrowLeft
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Back to operators
                        </button>
                    )}
                </div>
                {tab !== 'coverage' && (
                    <Link
                        href="/?view=assets"
                        className={buttonVariants({
                            variant: 'secondary',
                            size: 'sm',
                        })}
                    >
                        Fleet availability
                        <ArrowRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </Link>
                )}
            </div>

            {tab === 'hours' ? (
                <div
                    role="tabpanel"
                    id="assign-panel-hours"
                    aria-labelledby="assign-tab-people"
                    className="p-4 md:p-6"
                >
                    <div className="mx-auto max-w-[1600px]">
                        <ShiftHistoryLog />
                    </div>
                </div>
            ) : tab !== 'coverage' ? (
                <div
                    role="tabpanel"
                    id="assign-panel-people"
                    aria-labelledby="assign-tab-people"
                    className="p-4 md:p-6"
                >
                    <div className="mx-auto max-w-[1600px]">
                        <DispatchResources
                            users={users}
                            assets={assets}
                            jobs={jobs}
                            initialDate={today}
                            initialQuery={operatorSearch}
                            returnTo={url}
                            refreshing={refreshing}
                            controlledKind={
                                tab === 'equipment' ? 'assets' : 'people'
                            }
                            fullPage
                        />
                    </div>
                </div>
            ) : (
                <div
                    role="tabpanel"
                    id="assign-panel-coverage"
                    aria-labelledby="assign-tab-coverage"
                >
                    <ResourceCoverageWorkspace
                        planning={planning}
                        assets={assets}
                    />
                </div>
            )}
        </div>
    );
}
