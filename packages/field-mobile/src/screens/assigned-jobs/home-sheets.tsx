import { useCallback } from 'react';
import { DeclineReasonSheet } from '../../components/sheets/DeclineReasonSheet';
import { DispatchIntakeSheet } from '../../components/sheets/DispatchIntakeSheet';
import { NotificationsSheet } from '../../components/sheets/notifications-sheet';
import { OnSiteConfirmationModal } from '../../components/sheets/OnSiteConfirmationModal';
import { OutboxStatusSheet } from '../../components/sheets/OutboxStatusSheet';
import { PreTripDefectFallbackModal } from '../../components/sheets/PreTripDefectFallbackModal';
import { ReliefHandoverModal } from '../../components/sheets/ReliefHandoverModal';
import { ReplacementRequestSheet } from '../../components/sheets/replacement-request/replacement-request-sheet';
import { ReportDelayModal } from '../../components/sheets/ReportDelayModal';
import type { AssignedJobsScreenState } from './use-assigned-jobs-screen';

export function HomeSheets({ state }: { state: AssignedJobsScreenState }) {
    const {
        allJobs,
        outboxCommands,
        isLoading,
        isOnline,
        userName,
        userRole,
        shiftInfo,
        locationSharingActive,
        onSelectJob,
        onAcceptAssignment,
        onRejectAssignment,
        onTransitionStatus,
        onChangeDutyStatus,
        onOpenDvir,
        onLinkUnit,
        onRequestReplacement,
        canRequestReplacement,
        onToggleLocationSharing,
        onLogout,
        onSyncNow,
        onRetryCommand,
        onDiscardCommand,
        onAcknowledgeUnresolved,
        onAcceptServerState,
        onRetryNewVersion,
        onReportDelay,
        apiClient,
        lastSuccessfulSyncAt,
        isAuthenticated,
        onRecaptureAttachment,
        delayModalJob,
        setDelayModalJob,
        notificationsSheetOpen,
        setNotificationsSheetOpen,
        outboxSheetOpen,
        setOutboxSheetOpen,
        decliningJob,
        setDecliningJob,
        dispatchIntakeOpen,
        setDispatchIntakeOpen,
        onSiteConfirmationOpen,
        setOnSiteConfirmationOpen,
        reliefHandoverOpen,
        setReliefHandoverOpen,
        reliefHandoverMode,
        replacementOpen,
        setReplacementOpen,
        setReplacementRequested,
        defectFallbackModalOpen,
        setDefectFallbackModalOpen,
        setIsLinkedLocal,
        queuedCount,
        failedCount,
        conflictCount,
        failedCommands,
        jobs,
        pendingResponseCount,
        setOverriddenDutyStatus,
        activeJob,
        effectiveAssetCode,
        handleHandoverClaimed,
    } = state;
    // Stable, so a refresh mid-swipe keeps the sheet's gesture handler.
    const closeNotifications = useCallback(
        () => setNotificationsSheetOpen(false),
        [setNotificationsSheetOpen],
    );

    return (
        <>
            {/* Dispatch Focused Assignment Intake Sheet */}
            <DispatchIntakeSheet
                apiClient={apiClient}
                conflictedCommands={outboxCommands.filter(
                    (command) => command.state === 'conflict',
                )}
                isLoading={isLoading}
                jobs={allJobs}
                onAcceptAssignment={onAcceptAssignment}
                onAcceptServerState={onAcceptServerState}
                onClose={() => setDispatchIntakeOpen(false)}
                onRejectAssignment={onRejectAssignment}
                onReportDelay={(jobToDelay) => {
                    setDispatchIntakeOpen(false);
                    setDelayModalJob(jobToDelay);
                }}
                onRetryNewVersion={onRetryNewVersion}
                onSelectJob={(jobId) => {
                    onSelectJob?.(jobId);
                    setDispatchIntakeOpen(false);
                }}
                onTransitionStatus={onTransitionStatus}
                outboxCommands={outboxCommands}
                unitCode={effectiveAssetCode || undefined}
                visible={dispatchIntakeOpen}
            />
            <NotificationsSheet
                includeSyncItems={false}
                conflictCount={conflictCount}
                failedCommands={failedCommands}
                failedCount={failedCount}
                isOnline={isOnline}
                onAcceptJob={(jobId) => {
                    const targetJob = allJobs.find((j) => j.id === jobId);

                    if (targetJob?.my_assignment?.id && onAcceptAssignment) {
                        onAcceptAssignment(
                            targetJob.id,
                            targetJob.my_assignment.id,
                            targetJob.version,
                        );
                    } else {
                        onSelectJob?.(jobId);
                    }

                    setNotificationsSheetOpen(false);
                }}
                onClose={closeNotifications}
                onDeclineJob={(jobId) => {
                    const targetJob = allJobs.find((j) => j.id === jobId);

                    // Asks for the reason first; nothing is sent until then.
                    if (targetJob?.my_assignment?.id && onRejectAssignment) {
                        setDecliningJob(targetJob);
                    }

                    setNotificationsSheetOpen(false);
                }}
                onDiscardCommand={onDiscardCommand}
                onRetryCommand={onRetryCommand}
                onSyncNow={onSyncNow}
                pendingJobs={jobs.filter(
                    (j) => j.my_assignment?.response_status === 'pending',
                )}
                pendingResponseCount={pendingResponseCount}
                queuedCount={queuedCount}
                visible={notificationsSheetOpen}
            />
            <DeclineReasonSheet
                jobReference={decliningJob?.reference}
                onCancel={() => setDecliningJob(null)}
                onConfirm={(reason) => {
                    const assignmentId = decliningJob?.my_assignment?.id;

                    if (decliningJob && assignmentId) {
                        onRejectAssignment?.(
                            decliningJob.id,
                            assignmentId,
                            reason,
                            decliningJob.version,
                        );
                    }

                    setDecliningJob(null);
                }}
                visible={decliningJob !== null}
            />
            <OutboxStatusSheet
                commands={outboxCommands}
                isAuthenticated={isAuthenticated}
                isOnline={isOnline}
                lastSuccessfulSyncAt={lastSuccessfulSyncAt}
                onAcceptServerState={onAcceptServerState}
                onAcknowledgeUnresolved={onAcknowledgeUnresolved}
                onClose={() => setOutboxSheetOpen(false)}
                onDiscardCommand={onDiscardCommand}
                onRecaptureAttachment={onRecaptureAttachment}
                onRetryCommand={onRetryCommand}
                onRetryNewVersion={onRetryNewVersion}
                onSignIn={onLogout}
                onSyncNow={onSyncNow}
                userName={userName}
                userRole={userRole}
                visible={outboxSheetOpen}
            />
            {/* On-Site Confirmation Modal */}
            <OnSiteConfirmationModal
                assetCode={effectiveAssetCode || undefined}
                onCancel={() => setOnSiteConfirmationOpen(false)}
                onConfirm={() => {
                    setOnSiteConfirmationOpen(false);
                    setIsLinkedLocal(true);
                    onLinkUnit?.(effectiveAssetCode);

                    if (onToggleLocationSharing && !locationSharingActive) {
                        onToggleLocationSharing();
                    }
                }}
                visible={onSiteConfirmationOpen}
            />
            {/* Smart Dual Hot-Seating Relief Handover Modal */}
            <ReliefHandoverModal
                apiClient={apiClient}
                assetCode={effectiveAssetCode}
                isOnline={isOnline}
                jobId={activeJob?.id ?? null}
                jobReference={activeJob?.reference}
                mode={reliefHandoverMode}
                onClaimed={handleHandoverClaimed}
                onClose={() => setReliefHandoverOpen(false)}
                visible={reliefHandoverOpen}
            />
            <ReplacementRequestSheet
                assetCode={effectiveAssetCode}
                canSend={canRequestReplacement}
                jobReference={activeJob?.reference}
                onClose={() => setReplacementOpen(false)}
                onSend={(note) => {
                    setDefectFallbackModalOpen(false);
                    setReplacementRequested(true);
                    onRequestReplacement?.(note);
                }}
                visible={replacementOpen}
            />
            {/* Pre-Trip Defect Fallback Modal */}
            <PreTripDefectFallbackModal
                assetCode={effectiveAssetCode || undefined}
                onClose={() => setDefectFallbackModalOpen(false)}
                onStandby={() => {
                    setDefectFallbackModalOpen(false);
                    setOverriddenDutyStatus({
                        propStatus: shiftInfo.dutyStatus,
                        localStatus: 'standby',
                    });
                    onChangeDutyStatus?.(
                        'standby',
                        'inspection_hold',
                        'Pre-trip DVIR defect lockout',
                    );
                }}
                onRequestReplacement={() => {
                    setDefectFallbackModalOpen(false);
                    setReplacementOpen(true);
                }}
                visible={defectFallbackModalOpen}
            />
            {/* Operational Delay Reporting Modal */}
            {delayModalJob ? (
                <ReportDelayModal
                    job={delayModalJob}
                    onClose={() => setDelayModalJob(null)}
                    onNavigateDvir={onOpenDvir}
                    onSubmit={async (payload) => {
                        await onReportDelay?.(delayModalJob.id, payload);
                        setDelayModalJob(null);
                    }}
                    visible={!!delayModalJob}
                />
            ) : null}
        </>
    );
}
