import type { WorkspacePageProps } from '@/types/workspace';
import { useWorkspaceNavigation } from './use-workspace-navigation';
import { useWorkspacePageState } from './use-workspace-page-state';
import { useWorkspacePageView } from './use-workspace-page-view';
import { useWorkspaceRefresh } from './use-workspace-refresh';

export function useWorkspacePage(props: WorkspacePageProps) {
    const hookInputs = {
        props,
    };
    const workspacePageState = useWorkspacePageState(hookInputs);
    const workspaceRefresh = useWorkspaceRefresh({
        ...hookInputs,
        ...workspacePageState,
    });
    const workspaceNavigation = useWorkspaceNavigation({
        ...hookInputs,
        ...workspacePageState,
        ...workspaceRefresh,
    });
    const workspacePageView = useWorkspacePageView({
        ...hookInputs,
        ...workspacePageState,
        ...workspaceRefresh,
        ...workspaceNavigation,
    });

    return {
        ...hookInputs,
        ...workspacePageState,
        ...workspaceRefresh,
        ...workspaceNavigation,
        ...workspacePageView,
    };
}

export type WorkspacePageState = ReturnType<typeof useWorkspacePage>;
