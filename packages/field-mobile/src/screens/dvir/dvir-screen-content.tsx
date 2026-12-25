import { ScrollView, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import {
    DEFECT_ANGLES,
    DvirWalkaroundPhotos,
} from '../../components/inspection';
import { DvirAttestation } from './dvir-attestation';
import { DvirCabPhotoCard } from './dvir-cab-photo-card';
import { DvirDefectsSection } from './dvir-defects-section';
import { DvirHistoryView } from './dvir-history-view';
import { DvirInspectionTypeSection } from './dvir-inspection-type-section';
import { DvirLockoutWarning } from './dvir-lockout-warning';
import { DvirMetersRow } from './dvir-meters-row';
import { DvirMoreDetails } from './dvir-more-details';
import { DvirParkedSecuredChecklist } from './dvir-parked-secured-checklist';
import { DvirRemarksSection } from './dvir-remarks-section';
import { DvirSafetyStatusSection } from './dvir-safety-status-section';
import type { DvirScreenState } from './use-dvir-screen';

export function DvirScreenContent({ screen }: { screen: DvirScreenState }) {
    const {
        apiClient,
        onBack,
        onSwitchToStandby,
        theme,
        styles,
        lastEngineHours,
        localAssetCode,
        setReplacementOpen,
        replacementRequested,
        mode,
        setMode,
        safetyStatus,
        setSafetyStatus,
        selectedDefectIds,
        setIsDefectsModalOpen,
        walkaroundPhotos,
        odometerKm,
        setOdometerKm,
        engineHours,
        setEngineHours,
        remarks,
        setRemarks,
        readings,
        setIsSaved,
        history,
        historyStatus,
        isHistoryLoading,
        olderRecords,
        past7DaysRecords,
        retryHistory,
        syncError,
        todayRecords,
        attested,
        setAttested,
        postTripAnswers,
        setPostTripAnswers,
        presentation,
        selectedDefects,
        postTripChecks,
        isUnsafe,
        needsDefectPhotos,
        handleCapturePhoto,
        handleRemovePhoto,
        handleRemoveDefect,
    } = screen;

    return (
        <>
            {/* Main Content Area */}
            <ScrollView
                contentContainerStyle={styles.contentContainer}
                keyboardShouldPersistTaps="handled"
                style={styles.scrollView}
            >
                {mode === 'history' ? (
                    /* Past DVIR Records Grouped History View */
                    <DvirHistoryView
                        currentAssetCode={localAssetCode || undefined}
                        hasRecords={history.length > 0}
                        historyStatus={historyStatus}
                        isHistoryLoading={isHistoryLoading}
                        olderRecords={olderRecords}
                        onRetry={apiClient ? retryHistory : undefined}
                        past7DaysRecords={past7DaysRecords}
                        syncError={syncError}
                        todayRecords={todayRecords}
                    />
                ) : (
                    /* Create DVIR (Exact Match to Uploaded Screenshots 1, 2 & 3) */
                    <View style={styles.formContainer}>
                        {replacementRequested ? (
                            <View
                                style={[styles.freshInspectionBanner]}
                                testID="replacement-requested-notice"
                            >
                                <Icon
                                    color={theme.textPrimary}
                                    name="clock"
                                    size={16}
                                />
                                <Text style={[styles.freshInspectionText]}>
                                    {`Replacement requested. You stay on ${localAssetCode || 'this unit'} until dispatch reassigns your job.`}
                                </Text>
                            </View>
                        ) : null}

                        {/* Section 1: Choose inspection type (Required) */}
                        <DvirInspectionTypeSection
                            mode={mode}
                            setIsSaved={setIsSaved}
                            setMode={setMode}
                        />
                        {/* Section 2: Take walkaround photos (4 angles: Driver Side, Front, Passenger Side, Back) */}
                        <DvirWalkaroundPhotos
                            onCapturePhoto={handleCapturePhoto}
                            onRemovePhoto={handleRemovePhoto}
                            hint="Front, back and both sides. Sent with the inspection."
                            photos={walkaroundPhotos}
                            requirement="optional"
                            title="Walkaround photos"
                        />
                        <DvirCabPhotoCard
                            onCapturePhoto={handleCapturePhoto}
                            onRemovePhoto={handleRemovePhoto}
                            photo={walkaroundPhotos.cab}
                        />

                        {/* Section 3: Add new defects tailored to designated equipment */}
                        <DvirDefectsSection
                            handleRemoveDefect={handleRemoveDefect}
                            presentation={presentation}
                            selectedDefectIds={selectedDefectIds}
                            selectedDefects={selectedDefects}
                            setIsDefectsModalOpen={setIsDefectsModalOpen}
                        />
                        {needsDefectPhotos ? (
                            <DvirWalkaroundPhotos
                                angles={DEFECT_ANGLES}
                                onCapturePhoto={handleCapturePhoto}
                                onRemovePhoto={handleRemovePhoto}
                                photos={walkaroundPhotos}
                                testID="dvir-defect-photos"
                                title="Defect close-ups · up to 3"
                            />
                        ) : null}
                        {/* Section 4: Choose safety status (Required) */}
                        <DvirSafetyStatusSection
                            isPostTrip={mode === 'post_trip'}
                            presentation={presentation}
                            safetyStatus={safetyStatus}
                            setIsSaved={setIsSaved}
                            setSafetyStatus={setSafetyStatus}
                        />
                        {/* Critical Dispatch Lockout Warning if Unsafe */}
                        {isUnsafe ? (
                            <DvirLockoutWarning
                                mode={mode}
                                onBack={onBack}
                                onSwitchToStandby={onSwitchToStandby}
                                onRequestReplacement={() =>
                                    setReplacementOpen(true)
                                }
                            />
                        ) : null}
                        {/* Inline Meters Input Row (Preserving Test Compatibility) */}
                        <DvirMetersRow
                            engineHours={engineHours}
                            engineHoursError={readings.engineHoursError}
                            lastEngineHours={lastEngineHours}
                            setEngineHours={setEngineHours}
                            setIsSaved={setIsSaved}
                        />
                        {/* Post-Trip Specific: Parked & Secured Verification */}
                        {mode === 'post_trip' ? (
                            <DvirParkedSecuredChecklist
                                answers={postTripAnswers}
                                checks={postTripChecks}
                                onAnswer={(id, answer) => {
                                    setPostTripAnswers((current) => ({
                                        ...current,
                                        [id]: answer,
                                    }));
                                    setIsSaved(false);
                                }}
                            />
                        ) : null}
                        {/* Inspector Remarks */}
                        {needsDefectPhotos ? (
                            <DvirRemarksSection
                                mode={mode}
                                remarks={remarks}
                                required
                                setIsSaved={setIsSaved}
                                setRemarks={setRemarks}
                            />
                        ) : null}
                        <DvirMoreDetails
                            mode={mode}
                            odometerError={readings.odometerError}
                            odometerKm={odometerKm}
                            remarks={remarks}
                            remarksRequired={needsDefectPhotos}
                            setIsSaved={setIsSaved}
                            setOdometerKm={setOdometerKm}
                            setRemarks={setRemarks}
                        />
                        <DvirAttestation
                            attested={attested}
                            onToggle={() => {
                                setAttested((value) => !value);
                                setIsSaved(false);
                            }}
                        />
                    </View>
                )}
            </ScrollView>
        </>
    );
}
