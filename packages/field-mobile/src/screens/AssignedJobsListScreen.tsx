import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { FailedCommandsList } from '../components/cards/FailedCommandsList';
import { Icon } from '../components/common/Icon';
import { AssignmentSummaryCard } from '../components/home/assignment-summary-card';
import { DoleLimitBanner } from '../components/home/dole-limit-banner';
import { HomeSection } from '../components/home/home-section';
import { HomeTopBar } from '../components/home/home-top-bar';
import { LastSentNote } from '../components/home/last-sent-note';
import { ShiftCard } from '../components/home/shift-card';
import { TapNoticeBanner } from '../components/home/tap-notice-banner';
import { WeatherRow } from '../components/home/weather-row';
import { FieldBottomNav } from '../components/layout/field-bottom-nav';
import { HomeTileGrid } from '../components/layout/home-tile-grid';
import { colors } from '../components/nativeStyles';
import { SyncStatusPanel } from '../components/panels/sync-status-panel';
import { isFetchError } from '../connectivity/networkMonitor';
import { styles } from './assigned-jobs/assigned-jobs-styles';
import type { AssignedJobsListScreenProps } from './assigned-jobs/assigned-jobs-types';
import { HomeAssignedUnitSection } from './assigned-jobs/home-assigned-unit-section';
import { HomeBreakPrompt } from './assigned-jobs/home-break-prompt';
import { HomeSheets } from './assigned-jobs/home-sheets';
import { useAssignedJobsScreen } from './assigned-jobs/use-assigned-jobs-screen';
import { DOLE_CAP_HOURS, formatHoursMinutes } from './hos/hos-constants';

export type { AssignedJobsListScreenProps } from './assigned-jobs/assigned-jobs-types';

export const AssignedJobsListScreen: React.FC<AssignedJobsListScreenProps> = (
    props,
) => {
    const state = useAssignedJobsScreen(props);
    const {
        isLoading,
        isOnline,
        shiftInfo,
        lastServerViewAt,
        locationTrackingError,
        error,
        tapNotice,
        onDismissTapNotice,
        onSosHoldComplete,
        sosDisabled,
        onRefresh,
        onSelectJob,
        onOpenHos,
        isUnitLinked,
        onSyncNow,
        onRetryCommand,
        onDiscardCommand,
        weather,
        isLoadingWeather,
        weatherError,
        onRefreshWeather,
        apiClient,
        isDarkHud,
        setOutboxSheetOpen,
        setDispatchIntakeOpen,
        setReliefHandoverOpen,
        setReliefHandoverMode,
        activeNavItem,
        scrollViewRef,
        queuedCount,
        syncingCount,
        failedCount,
        conflictCount,
        failedCommands,
        jobs,
        totalNotificationCount,
        hasOutboxActivity,
        syncGuidance,
        syncStatusLabel,
        syncStatusMessage,
        syncTone,
        currentDuty,
        getDutyColor,
        getDutyLabel,
        getDutyBadge,
        activeJob,
        effectiveAssetCode,
        hasNoUnit,
        hosCompliance,
        isDoleWarning,
        isDoleCapExceeded,
        shiftStatusNote,
        gridTiles,
        fuelTile,
        handleTilePress,
        handleOpenNotifications,
        handleNavSelect,
    } = state;

    return (
        <View style={[styles.screenRoot, isDarkHud && styles.darkScreenRoot]}>
            <HomeTopBar
                contextLabel={`${effectiveAssetCode || 'No unit'} · ${activeJob?.reference ?? 'No job'}`}
                notificationCount={totalNotificationCount}
                onOpenNotifications={handleOpenNotifications}
                onOpenSyncSheet={() => setOutboxSheetOpen(true)}
                syncLabel={syncStatusLabel}
                syncMessage={syncStatusMessage}
                syncTone={syncTone}
            />
            {tapNotice ? (
                <TapNoticeBanner
                    apiClient={apiClient}
                    notice={tapNotice}
                    onDismiss={() => onDismissTapNotice?.()}
                    onOpenDispatch={() => {
                        onDismissTapNotice?.();
                        setDispatchIntakeOpen(true);
                    }}
                />
            ) : null}
            {/* DOLE 10-Hour Shift Limit Compliance Warning / Hard Stop Banner */}
            {isDoleWarning || isDoleCapExceeded ? (
                <DoleLimitBanner
                    isCapReached={Boolean(isDoleCapExceeded)}
                    onPressHandover={() => {
                        setReliefHandoverMode('outgoing_offer');
                        setReliefHandoverOpen(true);
                    }}
                />
            ) : null}
            <ScrollView
                ref={scrollViewRef}
                contentInsetAdjustmentBehavior="automatic"
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        colors={[colors.primary]}
                        onRefresh={onRefresh}
                        refreshing={isLoading}
                        tintColor={colors.amber}
                    />
                }
                style={styles.scrollView}
                testID="refresh-control"
            >
                {lastServerViewAt ? (
                    <LastSentNote savedAt={lastServerViewAt} />
                ) : null}

                {locationTrackingError ? (
                    <View
                        accessibilityRole="alert"
                        style={[
                            styles.errorBox,
                            isDarkHud && styles.darkErrorBox,
                        ]}
                        testID="location-tracking-error"
                    >
                        <Icon
                            color={isDarkHud ? '#FCA5A5' : colors.red}
                            name="alert"
                            size={16}
                        />
                        <Text
                            style={[
                                styles.errorText,
                                isDarkHud && styles.darkErrorText,
                            ]}
                        >
                            {locationTrackingError}
                        </Text>
                    </View>
                ) : null}

                <HomeBreakPrompt state={state} />

                <HomeAssignedUnitSection state={state} />

                <HomeSection testID="home-shift-section" title="Shift">
                    <ShiftCard
                        capHours={DOLE_CAP_HOURS}
                        dutyBadge={getDutyBadge(currentDuty)}
                        dutyColor={getDutyColor(currentDuty)}
                        dutyLabel={getDutyLabel(currentDuty)}
                        hoursLabel={formatHoursMinutes(
                            hosCompliance.limitCounterHours ?? 0,
                        )}
                        onOpenHos={() => onOpenHos?.()}
                        progress={
                            (hosCompliance.limitCounterHours ?? 0) /
                            DOLE_CAP_HOURS
                        }
                        startedAt={shiftInfo?.startedAt ?? null}
                        statusNote={shiftStatusNote}
                        tone={
                            isDoleCapExceeded
                                ? 'cap'
                                : isDoleWarning
                                  ? 'warning'
                                  : 'normal'
                        }
                    >
                        <WeatherRow
                            canUseCurrentLocation={Boolean(isUnitLinked)}
                            hasNoUnit={hasNoUnit}
                            error={weatherError}
                            isLoading={isLoadingWeather}
                            onRefresh={onRefreshWeather}
                            weather={weather}
                        />
                    </ShiftCard>
                </HomeSection>

                {/* The next job comes before the tiles: it is used more than any tile. */}
                {activeNavItem === 'today' || activeNavItem === 'profile' ? (
                    <AssignmentSummaryCard
                        isLoading={isLoading}
                        jobs={jobs}
                        onOpenJob={(job) => {
                            onSelectJob?.(job.id);
                            setDispatchIntakeOpen(true);
                        }}
                        onViewOrders={() => setDispatchIntakeOpen(true)}
                    />
                ) : null}

                <HomeSection testID="home-tools-section" title="Tools">
                    <HomeTileGrid
                        onPressTile={handleTilePress}
                        tiles={gridTiles}
                        wideTile={fuelTile}
                    />
                </HomeSection>

                {activeNavItem === 'today' || activeNavItem === 'profile' ? (
                    <>
                        {/* Hidden/accessible outbox container to keep the main Today dashboard clean */}
                        <View style={styles.accessibleOutbox}>
                            <SyncStatusPanel
                                conflictCount={conflictCount}
                                failedCount={failedCount}
                                isOnline={isOnline}
                                onOpenDetails={() => setOutboxSheetOpen(true)}
                                onSyncNow={onSyncNow}
                                queuedCount={queuedCount}
                                showDetails={hasOutboxActivity}
                                syncGuidance={syncGuidance}
                                syncingCount={syncingCount}
                            />

                            <FailedCommandsList
                                failedCommands={failedCommands}
                                onDiscardCommand={onDiscardCommand}
                                onRetryCommand={onRetryCommand}
                            />
                        </View>

                        {error && isOnline !== false && !isFetchError(error) ? (
                            <View style={styles.errorBox}>
                                <Icon
                                    name="alert"
                                    size={16}
                                    color={colors.red}
                                />
                                <Text
                                    accessible
                                    accessibilityLiveRegion="assertive"
                                    accessibilityRole="alert"
                                    style={styles.errorText}
                                >
                                    {error}
                                </Text>
                            </View>
                        ) : null}
                    </>
                ) : null}
            </ScrollView>

            <FieldBottomNav
                activeItem={activeNavItem}
                onSosHoldComplete={onSosHoldComplete}
                sosDisabled={sosDisabled}
                onSelect={handleNavSelect}
            />

            <HomeSheets state={state} />
        </View>
    );
};
