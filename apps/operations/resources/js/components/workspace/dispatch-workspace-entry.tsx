import { DispatchDesk } from '@/components/workspace/dispatch-desk';
import type { DispatchDeskProps } from '@/components/workspace/dispatch-desk/types';
import { ResourceCoverageWorkspace } from '@/components/workspace/project-planning-workspace';
import type { ProjectPlanningViewModel } from '@/types/workspace';

type DispatchWorkspaceEntryProps = Omit<
    DispatchDeskProps,
    'headerCreateHandled' | 'resourceCoverage'
> & {
    planning?: ProjectPlanningViewModel | null;
};

export function DispatchWorkspaceEntry({
    planning,
    ...dispatchProps
}: DispatchWorkspaceEntryProps) {
    return (
        <DispatchDesk
            {...dispatchProps}
            headerCreateHandled={Boolean(
                dispatchProps.capabilities.create_dispatch,
            )}
            resourceCoverage={
                planning ? (
                    <ResourceCoverageWorkspace
                        planning={planning}
                        assets={dispatchProps.assets ?? []}
                    />
                ) : undefined
            }
        />
    );
}
