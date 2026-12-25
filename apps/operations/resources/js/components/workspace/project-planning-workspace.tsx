import { router, usePage } from '@inertiajs/react';
import { CalendarRange } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Panel } from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    ProjectPlanningViewModel,
} from '@/types/workspace';
import { ProjectPlans } from './project-planning/project-plans';
export type { PlanningEditor } from './project-planning/planning-types';

export function DispatchWorkspace({
    planning,
    assets,
    dispatches,
}: {
    planning?: ProjectPlanningViewModel | null;
    assets: AssetViewModel[];
    dispatches: ReactNode;
}) {
    const { url } = usePage();
    const params = new URLSearchParams(url.split('?')[1] ?? '');
    const active =
        params.get('dispatch_tab') === 'project-plans' && planning
            ? 'project-plans'
            : 'dispatches';
    const selectTab = (tab: string) => {
        const next = new URLSearchParams(window.location.search);
        next.set('view', 'dispatch');
        next.set('dispatch_tab', tab);
        router.get(
            `/?${next}`,
            {},
            { preserveScroll: true, preserveState: true },
        );
    };

    return (
        <div>
            <nav
                className="flex gap-1 border-b border-line bg-surface px-5 lg:px-7"
                aria-label="Dispatch workspace views"
            >
                {['dispatches', ...(planning ? ['project-plans'] : [])].map(
                    (tab) => (
                        <button
                            key={tab}
                            aria-current={active === tab ? 'page' : undefined}
                            className={cn(
                                'min-h-11 border-b-2 px-4 text-sm font-medium',
                                active === tab
                                    ? 'border-brand-strong text-ink'
                                    : 'border-transparent text-ink-soft hover:text-ink',
                            )}
                            onClick={() => selectTab(tab)}
                        >
                            {tab === 'dispatches'
                                ? 'Dispatches'
                                : 'Resource coverage'}
                        </button>
                    ),
                )}
            </nav>
            {active === 'dispatches' ? (
                dispatches
            ) : (
                <ProjectPlans planning={planning!} assets={assets} />
            )}
        </div>
    );
}

/**
 * Operational resource coverage for work received from Core 1.
 *
 * The API still calls this payload a project plan for compatibility with the
 * existing planning endpoints. The UI deliberately describes what Core 2
 * owns: dates, reservations, shifts, crew coverage, and the confirmation trail.
 */
export function ResourceCoverageWorkspace({
    planning,
    assets,
}: {
    planning?: ProjectPlanningViewModel | null;
    assets: AssetViewModel[];
}) {
    if (!planning) {
        return (
            <div className="min-h-[calc(100vh-9rem)] bg-surface-subtle/50 p-5 lg:p-7">
                <Panel className="p-8 text-center">
                    <CalendarRange
                        className="mx-auto size-8 text-ink-soft"
                        aria-hidden="true"
                    />
                    <h2 className="mt-3 text-xl font-semibold text-ink">
                        Resource coverage is unavailable
                    </h2>
                    <p className="mx-auto mt-2 max-w-xl text-sm text-ink-soft">
                        Refresh the dispatch workspace to load operational
                        reservations, shifts, and crew coverage.
                    </p>
                    <Button
                        className="mt-5"
                        variant="secondary"
                        onClick={() =>
                            router.reload({
                                only: ['projectPlanning', 'assets'],
                            })
                        }
                    >
                        Refresh resource coverage
                    </Button>
                </Panel>
            </div>
        );
    }

    return <ProjectPlans planning={planning} assets={assets} />;
}
