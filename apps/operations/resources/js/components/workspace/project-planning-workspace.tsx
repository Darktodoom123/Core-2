import { router } from '@inertiajs/react';
import { CalendarRange } from 'lucide-react';
import { Button, Panel } from '@/components/ui';
import type {
    AssetViewModel,
    ProjectPlanningViewModel,
} from '@/types/workspace';
import { ProjectPlans } from './project-planning/project-plans';
export type { PlanningEditor } from './project-planning/planning-types';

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
