import { router, usePage } from '@inertiajs/react';
import { CalendarRange, Users } from 'lucide-react';
import { useState } from 'react';
import { DispatchResources } from '@/components/workspace/dispatch-desk/dispatch-resources';
import { ResourceCoverageWorkspace } from '@/components/workspace/project-planning-workspace';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
    ProjectPlanningViewModel,
} from '@/types/workspace';

export type AssignTab = 'people' | 'coverage';

const TABS: Array<{ id: AssignTab; label: string; icon: typeof Users }> = [
    { id: 'people', label: 'People & assets', icon: Users },
    { id: 'coverage', label: 'Coverage plans', icon: CalendarRange },
];

/** The tab named by `assign_tab`; People & assets by default. */
export function assignTabFromUrl(url: string): AssignTab {
    const query = url.includes('?') ? url.slice(url.indexOf('?')) : '';

    return new URLSearchParams(query).get('assign_tab') === 'coverage'
        ? 'coverage'
        : 'people';
}

/**
 * Assign (Penpot M15, M19, M20): People & assets for a chosen day
 * (FR-DSP-051) and the coverage plans (FR-PLN-001). Assigning crew to one job
 * still starts from that dispatch, so rows here link to the dispatch.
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

    const changeTab = (next: AssignTab) => {
        setTab(next);
        const current = new URL(window.location.href);

        if (next === 'coverage') {
            current.searchParams.set('assign_tab', 'coverage');
        } else {
            current.searchParams.delete('assign_tab');
        }

        router.replace({
            url: `${current.pathname}${current.search}${current.hash}`,
            preserveScroll: true,
            preserveState: true,
        });
    };

    return (
        <div className="min-w-0">
            <div
                role="tablist"
                aria-label="Assign"
                className="flex gap-1 border-b border-line bg-surface px-4 sm:px-5 lg:px-7"
            >
                {TABS.map(({ id, label, icon: Icon }) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        id={`assign-tab-${id}`}
                        aria-selected={tab === id}
                        aria-controls={`assign-panel-${id}`}
                        onClick={() => changeTab(id)}
                        className={cn(
                            'inline-flex min-h-11 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            tab === id
                                ? 'border-ink font-semibold text-ink'
                                : 'border-transparent font-medium text-ink-soft hover:text-ink',
                        )}
                    >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {label}
                    </button>
                ))}
            </div>

            {tab === 'people' ? (
                <div
                    role="tabpanel"
                    id="assign-panel-people"
                    aria-labelledby="assign-tab-people"
                    className="p-4 md:p-6"
                >
                    <div
                        data-surface-card="true"
                        className="elevation-1 mx-auto max-w-[1600px] overflow-clip rounded-xl border border-border-raised bg-surface"
                    >
                        <DispatchResources
                            users={users}
                            assets={assets}
                            jobs={jobs}
                            initialDate={today}
                            returnTo={url}
                            refreshing={refreshing}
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
