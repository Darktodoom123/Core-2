import { LockKeyhole } from 'lucide-react';
import { Suspense } from 'react';
import { Button, EmptyState, Panel } from '@/components/ui';
import type { WorkspacePageState } from './use-workspace-page';
import {
    ApprovalsSurface,
    ArchiveSurface,
    AssignWorkspace,
    AuditSurface,
    DispatchWorkspaceEntry,
    FleetSurface,
    FuelSurface,
    GptRecommendationsSurface,
    NotificationsSurface,
    OperationsOverviewDashboard,
    ReportsSurface,
    SosResponseQueue,
    UserManagementWorkspaceSection,
} from './workspace-lazy-sections';
import { StateNotice, WorkspaceSectionLoading } from './workspace-page-parts';

export function WorkspaceSectionContent({
    state,
}: {
    state: WorkspacePageState;
}) {
    const {
        props,
        wsState,
        refreshState,
        setTodayNeedCount,
        setFleetDetailOwnsPrimaryCta,
        availableSection,
        availableSections,
        refreshWorkspace,
        refreshing,
        selectedServiceRequestId,
        pendingDispatchView,
        setDispatchDetailOpen,
        consumePendingDispatchView,
        changeSection,
        retrySectionVisit,
        goBackFromSectionError,
        unreadNotificationCount,
        pageParams,
        sectionViewKey,
        sectionVisitError,
        sectionReady,
    } = state;

    return (
        <>
            {availableSection === null ? (
                <div className="p-4 md:p-6">
                    <Panel>
                        <EmptyState
                            icon={LockKeyhole}
                            title="No workspace modules available"
                            message="Your account is active, but it has no operational capabilities. Ask an administrator to review the assigned role."
                        />
                    </Panel>
                </div>
            ) : sectionVisitError !== null ? (
                <div className="p-4 md:p-6">
                    <Panel>
                        <StateNotice
                            tone="error"
                            message={sectionVisitError}
                            action={
                                <div className="flex shrink-0 items-center gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        onClick={retrySectionVisit}
                                    >
                                        Retry
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="quiet"
                                        onClick={goBackFromSectionError}
                                    >
                                        Go back
                                    </Button>
                                </div>
                            }
                        />
                    </Panel>
                </div>
            ) : !sectionReady ? (
                <WorkspaceSectionLoading section={availableSection} />
            ) : (
                // A boundary per section: without it React keeps the section the
                // user leaves, and any dialog it opened, until the next one loads.
                <Suspense
                    key={sectionViewKey}
                    fallback={
                        <WorkspaceSectionLoading section={availableSection} />
                    }
                >
                    {availableSection === 'sos' ? (
                        <SosResponseQueue
                            key={
                                pageParams.get('sos_tab') === 'history'
                                    ? 'sos-history'
                                    : 'sos-active'
                            }
                            incidents={props.activeSosIncidents}
                            history={props.sosHistory ?? []}
                            escalationContacts={props.sosEmergencyContacts}
                            historyLoading={!('sosHistory' in props)}
                            initialTab={
                                pageParams.get('sos_tab') === 'history'
                                    ? 'history'
                                    : undefined
                            }
                            refreshing={refreshing}
                            onRefresh={refreshWorkspace}
                        />
                    ) : availableSection === 'overview' ? (
                        <OperationsOverviewDashboard
                            onNeedCountChange={setTodayNeedCount}
                            jobs={props.jobs ?? []}
                            clients={props.clients ?? []}
                            serviceRequests={props.serviceRequests ?? []}
                            assets={props.assets ?? []}
                            assetsTotal={props.assets_total}
                            fuelRequests={props.fuelRequests ?? []}
                            flaggedRefuels={props.fuelRequests_stats?.anomalies}
                            locations={props.locations ?? []}
                            activeSosIncidents={props.activeSosIncidents}
                            approvals={props.approvals ?? []}
                            users={props.users ?? []}
                            gptRecommendations={props.gptRecommendations ?? []}
                            handledToday={props.handledToday}
                            crewStanding={props.crewStanding}
                            heldUnitTotal={props.badges?.blocking_assets}
                            capabilities={props.capabilities}
                            availableSections={availableSections}
                            refresh={refreshState.tracking}
                            workspaceRefresh={refreshState.workspace}
                            realtimeConnected={wsState === 'connected'}
                            onSectionChange={changeSection}
                        />
                    ) : availableSection === 'assign' ? (
                        <AssignWorkspace
                            operators={props.operators}
                            canViewReports={availableSections.includes(
                                'reports',
                            )}
                            assets={props.assets ?? []}
                            jobs={props.jobs ?? []}
                            planning={props.projectPlanning}
                            refreshing={refreshing}
                        />
                    ) : availableSection === 'dispatch' ? (
                        <DispatchWorkspaceEntry
                            planning={props.projectPlanning}
                            jobs={props.jobs ?? []}
                            clients={props.clients ?? []}
                            serviceRequests={props.serviceRequests ?? []}
                            rentalHandoffs={props.rentalHandoffs ?? []}
                            incomingTotal={props.incoming_total ?? 0}
                            deskCounts={props.dispatch_desk_counts}
                            assets={props.assets ?? []}
                            approvals={props.approvals ?? []}
                            users={props.dispatchResourceUsers ?? []}
                            gptRecommendations={props.gptRecommendations ?? []}
                            capabilities={props.capabilities}
                            canCreate={props.capabilities.create_dispatch}
                            refreshing={refreshing}
                            initialServiceRequestId={selectedServiceRequestId}
                            pendingViewSwitch={pendingDispatchView}
                            onConsumePendingViewSwitch={
                                consumePendingDispatchView
                            }
                            onDetailOpenChange={setDispatchDetailOpen}
                        />
                    ) : availableSection === 'assets' ||
                      availableSection === 'tracking' ? (
                        <FleetSurface
                            key={sectionViewKey}
                            assets={props.assets ?? []}
                            assetsTotal={props.assets_total}
                            locations={props.locations ?? []}
                            activeSosIncidents={props.activeSosIncidents}
                            capabilities={props.capabilities}
                            onSectionChange={changeSection}
                            onPrimaryBlockerChange={
                                setFleetDetailOwnsPrimaryCta
                            }
                            initialViewMode={
                                availableSection === 'tracking'
                                    ? 'map'
                                    : undefined
                            }
                            pagination={props.assets_pagination ?? undefined}
                            selectedAsset={props.selectedAsset ?? null}
                        />
                    ) : availableSection === 'fuel' ? (
                        <FuelSurface
                            key={sectionViewKey}
                            requests={props.fuelRequests ?? []}
                            exports={props.reportExports ?? []}
                            capabilities={props.capabilities}
                            stats={props.fuelRequests_stats}
                            pagination={props.fuelRequests_pagination}
                            fuelConfig={props.fuel_config}
                            hasReportsNav={props.navigation.some(
                                (item) => item.id === 'reports',
                            )}
                        />
                    ) : availableSection === 'approvals' ? (
                        <ApprovalsSurface
                            key={sectionViewKey}
                            approvals={props.approvals ?? []}
                            canDecide={props.capabilities.decide_approval}
                        />
                    ) : availableSection === 'reports' ? (
                        <ReportsSurface
                            key={sectionViewKey}
                            reports={props.jobReports ?? []}
                            exports={props.reportExports ?? []}
                            activeSosIncidents={props.activeSosIncidents}
                            sosHistory={props.sosHistory ?? []}
                            capabilities={props.capabilities}
                            pagination={props.jobReports_pagination}
                        />
                    ) : availableSection === 'notifications' ? (
                        <NotificationsSurface
                            key={sectionViewKey}
                            notifications={props.notifications ?? []}
                            total={props.notifications_total}
                            hasMore={props.notifications_has_more ?? false}
                            categoryCounts={props.notifications_category_counts}
                            unreadCount={unreadNotificationCount}
                            availableSections={availableSections}
                            onNavigate={changeSection}
                        />
                    ) : availableSection === 'archive' ? (
                        <ArchiveSurface
                            key={sectionViewKey}
                            jobs={props.archivedJobs ?? []}
                            total={props.archivedJobs_total}
                            pagination={
                                props.archivedJobs_pagination ?? undefined
                            }
                            capabilities={props.capabilities}
                        />
                    ) : availableSection === 'gpt-recommendations' ? (
                        <GptRecommendationsSurface
                            key={sectionViewKey}
                            recommendations={props.gptRecommendations ?? []}
                            historyPagination={
                                props.gptRecommendationHistory_pagination
                            }
                            selectedRecommendation={
                                props.gptSelectedRecommendation
                            }
                            capabilities={props.capabilities}
                            onSectionChange={changeSection}
                        />
                    ) : availableSection === 'users' ? (
                        <UserManagementWorkspaceSection
                            key={sectionViewKey}
                            users={props.users ?? []}
                            capabilities={props.capabilities}
                        />
                    ) : (
                        <AuditSurface
                            key={sectionViewKey}
                            exports={props.reportExports ?? []}
                        />
                    )}
                </Suspense>
            )}
        </>
    );
}
