import { router, usePage } from '@inertiajs/react';
import { CalendarDays } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SegmentedTabs } from '@/components/ui/surface';
import { ShiftHistoryLog } from '@/components/workspace/assign/shift-history-log';
import { formatDeskDate } from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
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
    const [tab, setTab] = useState<AssignTab>(() => assignTabFromUrl(url));
    const [today] = useState(() => localDateKey(new Date()));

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

    const changeTab = (next: AssignTab) => {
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
            window.setTimeout(() => {
                window.dispatchEvent(
                    new CustomEvent('core2:coverage-open-create'),
                );
            }, 0);
        };

        window.addEventListener('core2:assign-new-coverage', handleNewCoverage);

        return () =>
            window.removeEventListener(
                'core2:assign-new-coverage',
                handleNewCoverage,
            );
    }, []);

    return (
        <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2.5 sm:px-5 lg:px-7">
                <SegmentedTabs<AssignTab>
                    label="Assign"
                    value={tab}
                    onChange={changeTab}
                    idPrefix="assign"
                    options={[
                        {
                            value: 'people',
                            label: 'Operators',
                            count: operatorCount,
                        },
                        {
                            value: 'equipment',
                            label: 'Equipment',
                            count: assets.length,
                        },
                        {
                            value: 'coverage',
                            label: 'Coverage plans',
                            count: coverageCount,
                        },
                        {
                            value: 'hours',
                            label: 'Hours history',
                        },
                    ]}
                />
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-ink-soft">
                    <CalendarDays
                        className="h-3.5 w-3.5 text-ink-soft"
                        aria-hidden="true"
                    />
                    <span className="font-semibold text-ink">
                        {formatDeskDate(today)}
                    </span>
                </div>
            </div>

            {tab === 'hours' ? (
                <div
                    role="tabpanel"
                    id="assign-panel-hours"
                    aria-labelledby="assign-tab-hours"
                    className="p-4 md:p-6"
                >
                    <div className="mx-auto max-w-[1600px]">
                        <ShiftHistoryLog />
                    </div>
                </div>
            ) : tab !== 'coverage' ? (
                <div
                    role="tabpanel"
                    id={`assign-panel-${tab}`}
                    aria-labelledby={`assign-tab-${tab}`}
                    className="p-4 md:p-6"
                >
                    <div className="mx-auto max-w-[1600px]">
                        <DispatchResources
                            users={users}
                            assets={assets}
                            jobs={jobs}
                            initialDate={today}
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
