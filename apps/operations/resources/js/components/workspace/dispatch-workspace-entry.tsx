import { usePage } from '@inertiajs/react';
import type { ComponentProps } from 'react';
import { DispatchDesk } from '@/components/workspace/dispatch-desk';
import type { DispatchDeskView } from '@/components/workspace/dispatch-desk';
import { LiveDispatchWorkspace } from '@/components/workspace/live-dispatch-workspace';
import {
    DispatchWorkspace,
    ResourceCoverageWorkspace,
} from '@/components/workspace/project-planning-workspace';
import type { ProjectPlanningViewModel } from '@/types/workspace';

type DispatchWorkspaceEntryProps = ComponentProps<
    typeof LiveDispatchWorkspace
> & {
    planning?: ProjectPlanningViewModel | null;
    incomingTotal?: number;
    deskCounts?: {
        in_progress: number;
        needs_attention: number;
    };
    pendingViewSwitch?: DispatchDeskView | null;
    onConsumePendingViewSwitch?: () => void;
    onDetailOpenChange?: (open: boolean) => void;
};

export function DispatchWorkspaceEntry({
    planning,
    ...dispatchProps
}: DispatchWorkspaceEntryProps) {
    const { url } = usePage();
    const searchParams = new URLSearchParams(url.split('?')[1] ?? '');
    const workspaceParam = searchParams.get('dispatch_workspace');
    const classic = workspaceParam === 'classic';

    if (classic) {
        return (
            <DispatchWorkspace
                planning={planning}
                assets={dispatchProps.assets ?? []}
                dispatches={<LiveDispatchWorkspace {...dispatchProps} />}
            />
        );
    }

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
