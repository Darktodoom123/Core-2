import { Head } from '@inertiajs/react';
import { Button } from '@/components/ui';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { TrackingStrip } from '@/components/workspace/tracking-strip';
import { useWorkspacePage } from '@/components/workspace/workspace-page/use-workspace-page';
import {
    FlashNotice,
    StateNotice,
} from '@/components/workspace/workspace-page/workspace-page-parts';
import { WorkspaceSectionContent } from '@/components/workspace/workspace-page/workspace-section-content';
import type { WorkspacePageProps } from '@/types/workspace';

export default function Workspace(props: WorkspacePageProps) {
    const state = useWorkspacePage(props);
    const {
        flash,
        refreshState,
        notificationsLoading,
        setDismissedRefreshedAt,
        fleetDetailOwnsPrimaryCta,
        availableSection,
        refreshWorkspace,
        refreshNotifications,
        refreshing,
        usingPollingFallback,
        showStaleNotice,
        dispatchDetailOpen,
        changeSection,
        openNavigationItem,
        reconnectAndRefresh,
        unreadNotificationCount,
        dispatchNeedsActionCount,
        pendingFuelCount,
        pageParams,
        dispatchClassic,
        dispatchDirect,
        requestDirectExit,
        isLiveTrackingView,
        liveTrackingTitle,
        primaryAction,
        inlineFlash,
        effectiveShowStaleNotice,
        hasInlineNotices,
        headerBadge,
        workspaceSubtitle,
    } = state;

    return (
        <>
            <Head title="Operations workspace" />
            <LiveWorkspaceShell
                navigation={props.navigation}
                section={availableSection}
                title={dispatchDirect ? 'New dispatch' : liveTrackingTitle}
                subtitle={dispatchDirect ? undefined : workspaceSubtitle}
                breadcrumb={
                    dispatchDirect ? 'Dispatch / New dispatch' : undefined
                }
                back={
                    dispatchDirect
                        ? {
                              href: '/?view=dispatch&dispatch_view=incoming',
                              label: 'Back to Incoming',
                              onClick: (event) => {
                                  event.preventDefault();
                                  requestDirectExit();
                              },
                          }
                        : undefined
                }
                headerBadge={headerBadge}
                allowTracking={props.capabilities.view_tracking}
                stale={showStaleNotice}
                refreshing={refreshing}
                updatedAt={refreshState.workspace.refreshed_at}
                pendingApprovalCount={dispatchNeedsActionCount}
                pendingFuelCount={pendingFuelCount}
                blockingAssetCount={props.badges?.blocking_assets ?? 0}
                blockingAssetsByScope={props.badges?.blocking_assets_by_scope}
                notifications={props.notifications ?? []}
                unreadNotificationCount={unreadNotificationCount}
                notificationsLoading={notificationsLoading}
                sosIncidents={
                    props.capabilities.view_sos ? props.activeSosIncidents : []
                }
                primaryAction={primaryAction}
                detailOpen={
                    (availableSection === 'dispatch' &&
                        !dispatchClassic &&
                        (dispatchDetailOpen ||
                            pageParams.has('dispatch_job'))) ||
                    (availableSection === 'assets' &&
                        !isLiveTrackingView &&
                        fleetDetailOwnsPrimaryCta)
                }
                onNavigate={openNavigationItem}
                onSectionChange={changeSection}
                onRefresh={refreshWorkspace}
                onRefreshNotifications={refreshNotifications}
            >
                {isLiveTrackingView && (
                    <TrackingStrip
                        tracking={props.workspace.tracking}
                        refreshing={refreshing}
                        onRetry={refreshWorkspace}
                    />
                )}
                {flash?.tone === 'success' && <FlashNotice flash={flash} />}
                {hasInlineNotices && (
                    <div className="space-y-2 border-b border-line bg-surface px-4 py-3 md:px-6">
                        {inlineFlash && <FlashNotice flash={inlineFlash} />}
                        {effectiveShowStaleNotice && (
                            <StateNotice
                                tone="warning"
                                message={
                                    usingPollingFallback
                                        ? 'Automatic refresh could not keep this workspace current. Review current data or retry the live connection.'
                                        : 'This workspace has not refreshed recently. Review current data before making an operational decision.'
                                }
                                onDismiss={() =>
                                    setDismissedRefreshedAt(
                                        refreshState.workspace.refreshed_at,
                                    )
                                }
                                action={
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={
                                            usingPollingFallback
                                                ? reconnectAndRefresh
                                                : refreshWorkspace
                                        }
                                        disabled={refreshing}
                                    >
                                        {refreshing
                                            ? 'Refreshing…'
                                            : usingPollingFallback
                                              ? 'Retry live & refresh'
                                              : 'Refresh now'}
                                    </Button>
                                }
                            />
                        )}
                    </div>
                )}

                <WorkspaceSectionContent state={state} />
            </LiveWorkspaceShell>
        </>
    );
}
