import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { HomeSection } from '../../components/home/home-section';
import { NoUnitCard } from '../../components/home/no-unit-card';
import { UnitActions } from '../../components/home/unit-actions';
import { UnitCard } from '../../components/home/unit-card';
import { styles } from './assigned-jobs-styles';
import type { AssignedJobsScreenState } from './use-assigned-jobs-screen';

export function HomeAssignedUnitSection({
    state,
}: {
    state: AssignedJobsScreenState;
}) {
    const {
        shiftInfo,
        locationSharingActive,
        onChangeDutyStatus,
        onOpenDvir,
        onOpenVehicle,
        onReleaseUnit,
        linkedAssetName,
        onToggleLocationSharing,
        isDarkHud,
        setOnSiteConfirmationOpen,
        setReplacementOpen,
        replacementRequested,
        setDefectFallbackModalOpen,
        setIsLinkedLocal,
        jobs,
        setOverriddenDutyStatus,
        activeJob,
        primaryAsset,
        isAssignmentPending,
        canStartUnit,
        isLinked,
        effectiveAssetCode,
        unitLabel,
        hasNoUnit,
        openReliefClaim,
        currentDvirStatus,
        isDefectLockout,
    } = state;

    return (
        <HomeSection
            actionAccessibilityHint={
                !hasNoUnit && !isDefectLockout && !isLinked
                    ? 'Opens the relief handover to take over a running unit'
                    : undefined
            }
            actionAccessibilityLabel={
                !hasNoUnit && !isDefectLockout && !isLinked
                    ? effectiveAssetCode
                        ? `Claim equipment handover for ${effectiveAssetCode}`
                        : 'Claim equipment handover for relief'
                    : undefined
            }
            actionLabel={
                !hasNoUnit && !isDefectLockout && !isLinked
                    ? 'Relief handover'
                    : undefined
            }
            actionTestID={
                !hasNoUnit && !isDefectLockout && !isLinked
                    ? 'incoming-handover-claim-btn'
                    : undefined
            }
            onPressAction={
                !hasNoUnit && !isDefectLockout && !isLinked
                    ? openReliefClaim
                    : undefined
            }
            testID="home-unit-section"
            title="Your unit"
        >
            {/* Assigned Vehicle & Rigging Hero Card */}
            {hasNoUnit && !isDefectLockout ? (
                <NoUnitCard onClaimRelief={openReliefClaim} />
            ) : (
                <UnitCard
                    assetCode={effectiveAssetCode || unitLabel}
                    assetName={
                        primaryAsset?.asset_name ||
                        (isLinked && linkedAssetName
                            ? linkedAssetName
                            : null) ||
                        (activeJob
                            ? 'Assigned unit'
                            : isLinked
                              ? 'Linked unit'
                              : 'No unit assigned')
                    }
                    dvirStatus={
                        isDefectLockout
                            ? 'defect'
                            : currentDvirStatus === 'cleared' ||
                                currentDvirStatus === 'passed'
                              ? 'cleared'
                              : 'pending'
                    }
                    engineHours={primaryAsset?.engine_hours ?? null}
                    onPress={onOpenVehicle}
                    ratedCapacity={primaryAsset?.rated_capacity || undefined}
                >
                    {isDefectLockout ? null : (
                        <UnitActions
                            assetCode={effectiveAssetCode}
                            assignmentPending={isAssignmentPending}
                            canStartUnit={canStartUnit}
                            hasWork={jobs.length > 0}
                            hideReliefAction={!isLinked}
                            locationSharing={Boolean(locationSharingActive)}
                            onClaimRelief={openReliefClaim}
                            onPostTrip={() => onOpenDvir?.('post_trip')}
                            onReleaseUnit={() => {
                                setIsLinkedLocal(false);
                                onReleaseUnit?.(effectiveAssetCode);
                            }}
                            onStartPreTrip={() => onOpenDvir?.('pre_trip')}
                            onStartUnit={() => setOnSiteConfirmationOpen(true)}
                            onToggleLocationSharing={onToggleLocationSharing}
                            stage={
                                !isLinked
                                    ? 'not_started'
                                    : currentDvirStatus === 'cleared' ||
                                        currentDvirStatus === 'passed'
                                      ? 'in_service'
                                      : 'pre_trip_due'
                            }
                            unitLabel={unitLabel}
                        />
                    )}
                </UnitCard>
            )}

            {/* Safety lockout: the defect fallback stays under the card. */}
            {isDefectLockout ? (
                <View
                    style={[
                        styles.defectLockoutBanner,
                        isDarkHud && styles.darkDefectLockoutBanner,
                    ]}
                    testID="pre-trip-defect-lockout-banner"
                >
                    <Pressable
                        accessibilityLabel="View safety lockout fallback details"
                        accessibilityRole="button"
                        onPress={() => setDefectFallbackModalOpen(true)}
                        style={styles.defectLockoutHeaderRow}
                        testID="view-defect-lockout-details-btn"
                    >
                        <View style={styles.defectLockoutBadge}>
                            <Icon color="#FFFFFF" name="alert" size={14} />
                            <Text style={styles.defectLockoutBadgeText}>
                                SAFETY LOCKOUT
                            </Text>
                        </View>
                        <Text
                            style={[
                                styles.defectUnitCode,
                                isDarkHud && styles.darkDefectUnitCode,
                            ]}
                        >
                            {unitLabel}
                        </Text>
                    </Pressable>
                    <Text
                        style={[
                            styles.defectLockoutNotice,
                            isDarkHud && styles.darkDefectLockoutNotice,
                        ]}
                    >
                        {replacementRequested
                            ? 'Replacement requested. You stay on this unit until dispatch reassigns your job.'
                            : 'Your pre-trip inspection reported a defect. You remain On Duty.'}
                    </Text>
                    <View style={styles.fallbackActionsRow}>
                        <Pressable
                            accessibilityLabel="Ask dispatch for a replacement unit"
                            accessibilityRole="button"
                            onPress={() => setReplacementOpen(true)}
                            style={({ pressed }) => [
                                styles.fallbackSwapBtn,
                                isDarkHud && styles.darkFallbackSwapBtn,
                                pressed && styles.pressed,
                            ]}
                            testID="home-request-replacement-btn"
                        >
                            <Icon color="#FFFFFF" name="message" size={14} />
                            <Text style={styles.fallbackSwapBtnText}>
                                Ask for replacement
                            </Text>
                        </Pressable>
                        <Pressable
                            accessibilityLabel="Switch to standby and await dispatch"
                            accessibilityRole="button"
                            onPress={() => {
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
                            style={({ pressed }) => [
                                styles.fallbackStandbyBtn,
                                isDarkHud && styles.darkFallbackStandbyBtn,
                                pressed && styles.pressed,
                            ]}
                            testID="fallback-standby-btn"
                        >
                            <Icon
                                color={isDarkHud ? '#FFBF00' : '#806000'}
                                name="clock"
                                size={14}
                            />
                            <Text
                                style={[
                                    styles.fallbackStandbyBtnText,
                                    isDarkHud &&
                                        styles.darkFallbackStandbyBtnText,
                                ]}
                            >
                                Standby / Await Dispatch
                            </Text>
                        </Pressable>
                    </View>
                </View>
            ) : null}
        </HomeSection>
    );
}
