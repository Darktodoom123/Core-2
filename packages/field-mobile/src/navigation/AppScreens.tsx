import { Pressable, Text, View } from 'react-native';
import { AssignedJobsListScreen } from '../screens/AssignedJobsListScreen';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import { DocumentsWalletScreen } from '../screens/DocumentsWalletScreen';
import { DvirScreen } from '../screens/DvirScreen';
import { FuelScreen } from '../screens/FuelScreen';
import { hosSyncSummary } from '../screens/hos/hos-sync-summary';
import { HosScreen } from '../screens/HosScreen';
import { MachineProfileScreen } from '../screens/MachineProfileScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { RentalHandoverScreen } from '../screens/RentalHandoverScreen';
import { resolveDesignatedEquipmentType } from '../utils/equipmentClassification';
import type { AppNavigatorState } from './useAppNavigatorState';

export function AppScreens({ state }: { state: AppNavigatorState }) {
    const {
        user,
        status,
        apiClient,
        selectedJobId,
        setSelectedJobId,
        selectedAssetId,
        setSelectedAssetId,
        jobs,
        jobsError,
        tapNotice,
        setTapNotice,
        outboxCommands,
        isLoadingJobs,
        isOnline,
        isOutboxReady,
        setProfileOutboxSheetOpen,
        locationSharingActive,
        locationTrackingError,
        isSosActivating,
        activeAppView,
        setActiveAppView,
        dvirInitialMode,
        setDvirInitialMode,
        fuelFocusRequestId,
        setFuelFocusRequestId,
        appUpdates,
        shiftInfo,
        timelineHistory,
        setPostTripDoneFor,
        lastServerViewAt,
        dvirReturnView,
        setDvirReturnView,
        dvirStatus,
        setDvirStatus,
        weather,
        isLoadingWeather,
        weatherError,
        pushNotificationsEnabled,
        sosResponderNotice,
        setSosResponderNotice,
        handleLogout,
        commandOutbox,
        unitLink,
        unlinkUnit,
        fetchJobs,
        handleRequestPushPermissions,
        refreshWeather,
        refreshHosClocks,
        refreshDvirStatus,
        syncQueue,
        handleSelectJob,
        handleToggleShift,
        linkedAssetCode,
        linkedJob,
        linkedAsset,
        handleChangeDutyStatus,
        activeJob,
        currentJob,
        stopTracking,
        handleToggleLocationSharing,
        handleAcceptAssignment,
        handleRejectAssignment,
        handleTransitionStatus,
        handleReportDelay,
        handleRequestReplacement,
        handleAcceptServerState,
        handleRetryNewVersion,
        handleRetryCommand,
        handleDiscardCommand,
        handleAcknowledgeUnresolved,
        handleRecaptureAttachment,
        handleDiscardDutyChange,
        handleRetryDutyChange,
        handleRentalCheckout,
        handleRentalReturn,
        currentAsset,
        resolvedAssetCode,
        resolvedAssetName,
        resolvedOperatorName,
        resolvedJobReference,
        walletAssetCode,
        postTripDone,
        handleLinkUnit,
        releaseUnit,
        documentAssets,
        handleGlobalSosHold,
        pendingHosState,
        preselectedRentalJob,
    } = state;

    return (
        <>
            {activeAppView === 'hos' ? (
                <HosScreen
                    activeJobId={linkedJob?.id ?? currentJob?.id}
                    apiClient={apiClient}
                    // Only a machine the operator has linked to.
                    linkedAssetCode={unitLink?.assetCode ?? null}
                    linkedAssetType={
                        unitLink
                            ? resolveDesignatedEquipmentType({
                                  assetCode: unitLink.assetCode,
                                  assetKind: linkedAsset?.asset_kind,
                                  assetName: linkedAsset?.asset_name,
                              })
                            : null
                    }
                    onBack={() => setActiveAppView('main')}
                    onEndShift={() => {
                        handleToggleShift();
                        stopTracking();
                    }}
                    onReleaseUnit={releaseUnit}
                    onStartPostTrip={() => {
                        // Inspect the linked unit, not whichever
                        // job home happens to show.
                        if (linkedJob && linkedAsset) {
                            setSelectedJobId(linkedJob.id);
                            setSelectedAssetId(
                                linkedAsset.operational_asset_id,
                            );
                        }

                        setDvirInitialMode('post_trip');
                        setDvirReturnView('hos');
                        setActiveAppView('dvir');
                    }}
                    postTripDone={postTripDone}
                    preTripCleared={
                        dvirStatus === 'cleared' || dvirStatus === 'passed'
                    }
                    onToggleShift={handleToggleShift}
                    onUpdateDutyStatus={handleChangeDutyStatus}
                    operatorName={resolvedOperatorName}
                    dutySync={hosSyncSummary(outboxCommands)}
                    onDiscardDutyChange={handleDiscardDutyChange}
                    onRetryDutyChange={handleRetryDutyChange}
                    pendingDutyState={pendingHosState}
                    timelineHistory={timelineHistory}
                    shiftInfo={shiftInfo}
                />
            ) : activeAppView === 'dvir' ? (
                <DvirScreen
                    actorId={user?.id}
                    activeJobReference={resolvedJobReference}
                    dispatchJobId={currentJob?.id}
                    apiClient={apiClient}
                    assetAssignments={currentJob?.asset_assignments}
                    // Never a display placeholder: an unknown unit
                    // shows the DVIR's no-equipment state instead.
                    assetCode={linkedAssetCode || walletAssetCode}
                    assetKind={currentAsset?.asset_kind}
                    assetName={
                        linkedAsset?.asset_name ??
                        unitLink?.assetName ??
                        currentAsset?.asset_name ??
                        ''
                    }
                    commandOutbox={commandOutbox}
                    initialMode={dvirInitialMode}
                    inspectorName={resolvedOperatorName}
                    returnLabel={
                        dvirReturnView === 'hos' ? 'Hours of Service' : 'home'
                    }
                    onBack={() => {
                        setActiveAppView(dvirReturnView);
                        setDvirReturnView('main');
                    }}
                    onSaveInspectionRecord={(record) => {
                        if (record.type === 'post_trip') {
                            setPostTripDoneFor(record.assetCode);
                        }
                    }}
                    onDefectLockout={(_assetCode, record) => {
                        stopTracking();

                        if (record.type === 'pre_trip') {
                            handleChangeDutyStatus(
                                'standby',
                                'inspection_hold',
                                'Pre-trip DVIR defect lockout',
                            );
                        }

                        setDvirStatus('defect');
                        void unlinkUnit().then(() => syncQueue(false));
                    }}
                    onPreTripPassed={() => {
                        setDvirStatus('cleared');
                    }}
                    onPreTripPending={() => {
                        setDvirStatus('pending');
                    }}
                    onSelectAsset={(id) => setSelectedAssetId(id)}
                    canRequestReplacement={Boolean(currentJob)}
                    onRequestReplacement={handleRequestReplacement}
                    onSwitchToStandby={() => {
                        handleChangeDutyStatus(
                            'standby',
                            'inspection_hold',
                            'Pre-trip DVIR defect lockout',
                        );
                        setActiveAppView('main');
                    }}
                    operationalAssetId={
                        selectedAssetId ??
                        linkedAsset?.operational_asset_id ??
                        unitLink?.assetId ??
                        currentAsset?.operational_asset_id ??
                        null
                    }
                    selectedAssetId={selectedAssetId}
                />
            ) : activeAppView === 'documents' ? (
                <DocumentsWalletScreen
                    assetCode={documentAssets[0]?.assetCode}
                    assignedAssets={documentAssets}
                    onBack={() => setActiveAppView('main')}
                    operatorName={resolvedOperatorName}
                />
            ) : activeAppView === 'fuel' && user ? (
                <FuelScreen
                    key={user.id}
                    actorId={user.id}
                    context={[user.name, linkedAssetCode]
                        .filter(Boolean)
                        .join(' · ')}
                    apiClient={apiClient}
                    isOnline={isOnline}
                    commandOutbox={commandOutbox}
                    isOutboxReady={isOutboxReady}
                    syncQueue={() => syncQueue(false)}
                    initialRequestId={fuelFocusRequestId}
                    onBack={() => {
                        setFuelFocusRequestId(null);
                        setActiveAppView('main');
                    }}
                />
            ) : activeAppView === 'inspection' ? (
                <MachineProfileScreen
                    assets={
                        activeJob?.asset_assignments?.length
                            ? activeJob.asset_assignments
                            : currentJob?.asset_assignments?.length
                              ? currentJob.asset_assignments
                              : linkedAsset
                                ? [linkedAsset]
                                : currentAsset
                                  ? [currentAsset]
                                  : []
                    }
                    dvirStatus={dvirStatus}
                    onBack={() => setActiveAppView('main')}
                    onOpenDocuments={() => setActiveAppView('documents')}
                    onOpenDvir={() => {
                        setDvirInitialMode('pre_trip');
                        setActiveAppView('dvir');
                    }}
                    onSelectAsset={(id) => setSelectedAssetId(id)}
                    selectedAssetId={selectedAssetId}
                />
            ) : activeAppView === 'rental' ? (
                <RentalHandoverScreen
                    apiClient={apiClient}
                    assignedAssets={preselectedRentalJob?.asset_assignments}
                    actorId={user?.id}
                    assetCode={
                        preselectedRentalJob
                            ? currentAsset?.asset_code || resolvedAssetCode
                            : undefined
                    }
                    assetId={
                        preselectedRentalJob
                            ? currentAsset?.operational_asset_id
                            : undefined
                    }
                    assetName={
                        preselectedRentalJob
                            ? currentAsset?.asset_name || resolvedAssetName
                            : undefined
                    }
                    clientName={preselectedRentalJob?.client}
                    jobId={preselectedRentalJob?.id}
                    onBack={() => setActiveAppView('main')}
                    onCompleteCheckout={handleRentalCheckout}
                    onCompleteReturn={handleRentalReturn}
                    rentalJobs={jobs}
                    reservationId={preselectedRentalJob?.source?.id}
                    reservationReference={
                        preselectedRentalJob
                            ? preselectedRentalJob.source?.reference ||
                              preselectedRentalJob.reference
                            : undefined
                    }
                />
            ) : activeAppView === 'dispatch' ? (
                <DispatchOrdersScreen
                    apiClient={apiClient}
                    unitCode={resolvedAssetCode || undefined}
                    conflictedCommands={outboxCommands?.filter(
                        (command) => command.state === 'conflict',
                    )}
                    isLoading={isLoadingJobs}
                    jobs={jobs}
                    onAcceptAssignment={handleAcceptAssignment}
                    onAcceptServerState={handleAcceptServerState}
                    onBack={() => setActiveAppView('main')}
                    onOpenDvir={() => {
                        setDvirInitialMode('pre_trip');
                        setActiveAppView('dvir');
                    }}
                    onRejectAssignment={handleRejectAssignment}
                    onRetryNewVersion={handleRetryNewVersion}
                    onSelectJob={handleSelectJob}
                    onSubmitDelay={handleReportDelay}
                    onTransitionStatus={handleTransitionStatus}
                    outboxCommands={outboxCommands}
                />
            ) : activeAppView === 'profile' ? (
                <>
                    <ProfileScreen
                        apiClient={apiClient}
                        // The unit the operator is linked to, if any.
                        assignedAssetLabel={
                            linkedAssetCode
                                ? [linkedAssetCode, linkedAsset?.asset_name]
                                      .filter(Boolean)
                                      .join(' · ')
                                : null
                        }
                        isOnline={isOnline}
                        onBack={() => setActiveAppView('main')}
                        onLogout={() => void handleLogout()}
                        onOpenOutboxDetails={() =>
                            setProfileOutboxSheetOpen(true)
                        }
                        onRequestPushPermissions={handleRequestPushPermissions}
                        onSyncNow={() => void syncQueue()}
                        outboxCommands={outboxCommands}
                        pushNotificationsEnabled={pushNotificationsEnabled}
                        queuedCount={outboxCommands?.length ?? 0}
                        userName={user?.name}
                        userRole={user?.role}
                        isAuthenticated={status === 'authenticated'}
                        isCheckingForUpdate={appUpdates.isChecking}
                        isDownloadingUpdate={appUpdates.isDownloading}
                        isUpdatePending={appUpdates.isUpdatePending}
                        lastSuccessfulSyncAt={commandOutbox.getLastSuccessfulSyncAt()}
                        onApplyUpdate={() => void appUpdates.applyUpdate()}
                        onCheckForUpdates={() => void appUpdates.checkNow()}
                        updateDiagnostics={appUpdates.diagnostics}
                        updateStatusMessage={appUpdates.statusMessage}
                    />
                </>
            ) : (
                <View style={{ flex: 1 }}>
                    {sosResponderNotice && (
                        <View
                            testID="sos-responder-notice-banner"
                            style={{
                                backgroundColor: '#FEF2F2',
                                borderColor: '#DC2626',
                                borderWidth: 1,
                                borderRadius: 8,
                                padding: 12,
                                marginHorizontal: 16,
                                marginTop: 8,
                                marginBottom: 4,
                            }}
                        >
                            <Text
                                style={{
                                    fontWeight: 'bold',
                                    color: '#B91C1C',
                                    fontSize: 14,
                                }}
                            >
                                EMERGENCY SOS ALERT
                            </Text>
                            <Text
                                style={{
                                    color: '#7F1D1D',
                                    marginTop: 4,
                                    fontSize: 13,
                                }}
                            >
                                Active incident reported by{' '}
                                {sosResponderNotice.reporterName} (
                                {sosResponderNotice.category}).
                                {sosResponderNotice.dispatchReference
                                    ? ` Dispatch: ${sosResponderNotice.dispatchReference}.`
                                    : ''}
                            </Text>
                            <Text
                                style={{
                                    color: '#991B1B',
                                    marginTop: 4,
                                    fontSize: 12,
                                    fontStyle: 'italic',
                                }}
                            >
                                Please use the Central Web Safety Operations
                                Desk (/operations/sos-incidents) to triage,
                                acknowledge, and resolve this emergency.
                            </Text>
                            <Pressable
                                accessibilityLabel="Dismiss SOS responder notice"
                                accessibilityRole="button"
                                testID="dismiss-sos-responder-notice"
                                onPress={() => setSosResponderNotice(null)}
                                style={{
                                    alignSelf: 'flex-end',
                                    marginTop: 8,
                                    minHeight: 48,
                                    justifyContent: 'center',
                                    paddingHorizontal: 12,
                                    paddingVertical: 8,
                                    backgroundColor: '#DC2626',
                                    borderRadius: 4,
                                }}
                            >
                                <Text
                                    style={{
                                        color: '#FFFFFF',
                                        fontSize: 12,
                                        fontWeight: '600',
                                    }}
                                >
                                    Dismiss Notice
                                </Text>
                            </Pressable>
                        </View>
                    )}
                    <AssignedJobsListScreen
                        apiClient={apiClient}
                        lastServerViewAt={
                            isOnline === true ? null : lastServerViewAt
                        }
                        onSosHoldComplete={handleGlobalSosHold}
                        sosDisabled={isSosActivating}
                        error={jobsError}
                        tapNotice={tapNotice}
                        onDismissTapNotice={() => setTapNotice(null)}
                        isLoading={isLoadingJobs}
                        isOnline={isOnline}
                        jobs={jobs}
                        selectedJobId={selectedJobId ?? linkedJob?.id ?? null}
                        isUnitLinked={unitLink !== null}
                        linkedAssetCode={linkedAssetCode}
                        linkedAssetName={
                            linkedAsset?.asset_name ??
                            unitLink?.assetName ??
                            null
                        }
                        onLinkUnit={(assetCode) =>
                            handleLinkUnit(assetCode || resolvedAssetCode)
                        }
                        dvirStatus={dvirStatus}
                        preTripDefectLockout={dvirStatus === 'defect'}
                        canRequestReplacement={Boolean(currentJob)}
                        onRequestReplacement={handleRequestReplacement}
                        locationSharingActive={locationSharingActive}
                        locationTrackingError={locationTrackingError}
                        onChangeDutyStatus={handleChangeDutyStatus}
                        onDiscardCommand={handleDiscardCommand}
                        onAcknowledgeUnresolved={handleAcknowledgeUnresolved}
                        onRecaptureAttachment={handleRecaptureAttachment}
                        onLogout={() => void handleLogout()}
                        onOpenDocuments={() => setActiveAppView('documents')}
                        onOpenDvir={(mode) => {
                            setDvirInitialMode(mode || 'pre_trip');
                            setActiveAppView('dvir');
                        }}
                        onOpenForms={() => setActiveAppView('dispatch')}
                        onOpenHos={() => setActiveAppView('hos')}
                        onOpenRental={() => setActiveAppView('rental')}
                        onOpenVehicle={() => setActiveAppView('inspection')}
                        onOpenFuel={() => setActiveAppView('fuel')}
                        onOpenProfile={() => setActiveAppView('profile')}
                        onOpenAccountSettings={() =>
                            setActiveAppView('profile')
                        }
                        onRefresh={() => {
                            void fetchJobs();
                            void refreshWeather();
                            void refreshHosClocks();
                            void refreshDvirStatus();
                        }}
                        onRetryCommand={handleRetryCommand}
                        onSelectJob={handleSelectJob}
                        onAcceptAssignment={handleAcceptAssignment}
                        onAcceptServerState={handleAcceptServerState}
                        onRejectAssignment={handleRejectAssignment}
                        onReportDelay={handleReportDelay}
                        onRetryNewVersion={handleRetryNewVersion}
                        onTransitionStatus={handleTransitionStatus}
                        onSyncNow={() => void syncQueue()}
                        onToggleLocationSharing={handleToggleLocationSharing}
                        onReleaseUnit={releaseUnit}
                        outboxCommands={outboxCommands}
                        isAuthenticated={status === 'authenticated'}
                        lastSuccessfulSyncAt={commandOutbox.getLastSuccessfulSyncAt()}
                        shiftInfo={shiftInfo}
                        userName={user?.name}
                        userRole={user?.role.replaceAll('_', ' ')}
                        weather={weather}
                        isLoadingWeather={isLoadingWeather}
                        weatherError={weatherError}
                        onRefreshWeather={() => void refreshWeather()}
                    />
                </View>
            )}
        </>
    );
}
