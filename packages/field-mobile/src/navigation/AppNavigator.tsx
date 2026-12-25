import {
    ActivityIndicator,
    Pressable,
    StatusBar,
    Text,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isAuthorizedFieldRole } from '../auth/fieldRoles';
import { LoginScreen } from '../auth/LoginScreen';
import { AppUpdateBanner } from '../components/common/AppUpdateBanner';
import { SyncStatusProvider } from '../components/layout/sync-status-context';
import { colors, sharedStyles } from '../components/nativeStyles';
import { OutboxStatusSheet } from '../components/sheets/OutboxStatusSheet';
import { EmergencySosButton, EmergencySosSheet } from '../components/sos';
import { isFetchError } from '../connectivity/networkMonitor';
import { ErrorBoundary } from './AppErrorBoundary';
import { styles } from './appNavigatorStyles';
import type { AppNavigatorProps } from './appNavigatorTypes';
import { AppScreens } from './AppScreens';
import { useAppNavigatorState } from './useAppNavigatorState';

export type { AppNavigatorProps } from './appNavigatorTypes';

export { isAuthorizedFieldRole } from '../auth/fieldRoles';

export const AppNavigator: React.FC<AppNavigatorProps> = (props) => {
    const nav = useAppNavigatorState(props);
    const {
        user,
        status,
        isInitializing,
        authError,
        selectedJobId,
        jobs,
        jobsError,
        outboxCommands,
        isOnline,
        profileOutboxSheetOpen,
        setProfileOutboxSheetOpen,
        sosSheetOpen,
        setSosSheetOpen,
        activeSosIncident,
        setActiveSosIncident,
        setSosResolvedPendingAck,
        setSosClearedCommandId,
        sosConfiguration,
        isSosActivating,
        activeAppView,
        appUpdates,
        handleLogout,
        isCompact,
        commandOutbox,
        getSosLocation,
        syncQueue,
        handleActivateSos,
        handleCancelSos,
        handleClassifySos,
        handleAcceptServerState,
        handleRetryNewVersion,
        handleRetryCommand,
        handleDiscardCommand,
        handleAcknowledgeUnresolved,
        handleRecaptureAttachment,
        handleGlobalSosHold,
        toolSyncStatus,
        latestSosCommand,
        sosDeliveryState,
        emergencyActions,
        statusBar,
    } = nav;

    if (isInitializing) {
        return (
            <SafeAreaView style={styles.fullScreen}>
                <StatusBar
                    barStyle="dark-content"
                    backgroundColor={colors.surface}
                />
                <View
                    accessible
                    accessibilityLiveRegion="polite"
                    accessibilityRole="summary"
                    style={styles.loadingState}
                >
                    <ActivityIndicator color={colors.amber} size="large" />
                    <Text style={styles.loadingText}>Starting Alibaton…</Text>
                </View>
            </SafeAreaView>
        );
    }

    if (status === 'unauthenticated') {
        return <LoginScreen />;
    }

    if (status === 'suspended') {
        return (
            <SafeAreaView style={styles.fullScreen}>
                <View
                    accessibilityLabel="Account suspended"
                    style={styles.centerCard}
                    testID="suspended-screen"
                >
                    <Text style={styles.errorTitle}>Account suspended</Text>
                    <Text style={styles.bodyText}>
                        {authError ||
                            'This account is suspended. Contact a system administrator.'}
                    </Text>
                    <Pressable
                        accessibilityLabel="Back to sign in"
                        accessibilityRole="button"
                        onPress={() => void handleLogout()}
                        style={styles.actionButton}
                    >
                        <Text style={sharedStyles.buttonText}>
                            Back to sign in
                        </Text>
                    </Pressable>
                </View>
            </SafeAreaView>
        );
    }

    if (
        status === 'authenticated' &&
        user &&
        !isAuthorizedFieldRole(user.role)
    ) {
        return (
            <SafeAreaView style={styles.fullScreen}>
                <View
                    accessibilityLabel="Role access restricted"
                    style={styles.centerCard}
                    testID="restricted-role-screen"
                >
                    <Text style={styles.errorTitle}>Access restricted</Text>
                    <Text style={styles.bodyText}>
                        Your user role ({user.role || 'none'}) does not have
                        permission to access the field mobile application.
                    </Text>
                    <Pressable
                        accessibilityLabel="Sign out of field app"
                        accessibilityRole="button"
                        onPress={() => void handleLogout()}
                        style={styles.actionButton}
                        testID="logout-button"
                    >
                        <Text style={sharedStyles.buttonText}>Sign out</Text>
                    </Pressable>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <ErrorBoundary>
            <SafeAreaView
                edges={
                    activeAppView === 'main' || activeAppView === 'profile'
                        ? ['top', 'left', 'right']
                        : ['top', 'left', 'right', 'bottom']
                }
                style={[
                    styles.fullScreen,
                    { backgroundColor: statusBar.backgroundColor },
                ]}
            >
                <StatusBar
                    backgroundColor={statusBar.backgroundColor}
                    barStyle={statusBar.barStyle}
                />
                <View
                    style={styles.appShell}
                    testID={
                        isCompact ? 'compact-app-shell' : 'expanded-app-shell'
                    }
                >
                    <SyncStatusProvider value={toolSyncStatus}>
                        <View
                            style={[
                                styles.mainContent,
                                !isCompact && styles.mainContentExpanded,
                            ]}
                        >
                            {appUpdates.isBannerVisible ? (
                                <AppUpdateBanner
                                    onApply={() =>
                                        void appUpdates.applyUpdate()
                                    }
                                    onDismiss={appUpdates.dismissBanner}
                                />
                            ) : null}
                            {selectedJobId !== null &&
                            jobsError &&
                            isOnline !== false &&
                            !isFetchError(jobsError) ? (
                                <View
                                    accessible
                                    accessibilityLiveRegion="assertive"
                                    accessibilityRole="alert"
                                    style={styles.commandError}
                                    testID="command-error-alert"
                                >
                                    <Text style={styles.commandErrorText}>
                                        {jobsError}
                                    </Text>
                                </View>
                            ) : null}
                            <AppScreens state={nav} />
                        </View>
                    </SyncStatusProvider>
                    {/* Saved actions, opened from Profile or any tool screen's sync chip. */}
                    <OutboxStatusSheet
                        commands={outboxCommands}
                        isAuthenticated={status === 'authenticated'}
                        isOnline={isOnline}
                        lastSuccessfulSyncAt={commandOutbox.getLastSuccessfulSyncAt()}
                        onAcceptServerState={handleAcceptServerState}
                        onAcknowledgeUnresolved={handleAcknowledgeUnresolved}
                        onClose={() => setProfileOutboxSheetOpen(false)}
                        onDiscardCommand={handleDiscardCommand}
                        onRecaptureAttachment={handleRecaptureAttachment}
                        onRetryCommand={handleRetryCommand}
                        onRetryNewVersion={handleRetryNewVersion}
                        onSignIn={() => void handleLogout()}
                        onSyncNow={() => void syncQueue()}
                        userName={user?.name}
                        userRole={user?.role}
                        visible={profileOutboxSheetOpen}
                    />
                    {/* Global floating SOS trigger on all non-Home authenticated screens */}
                    {activeAppView !== 'main' ? (
                        <View
                            pointerEvents="box-none"
                            style={styles.globalSosOverlay}
                            testID="global-sos-overlay"
                        >
                            <EmergencySosButton
                                disabled={isSosActivating}
                                floating
                                onHoldComplete={handleGlobalSosHold}
                            />
                        </View>
                    ) : null}
                </View>
                <EmergencySosSheet
                    actions={emergencyActions}
                    activeIncident={activeSosIncident}
                    deliveryState={sosDeliveryState}
                    errorMessage={
                        latestSosCommand?.state === 'failed'
                            ? (latestSosCommand.error?.message ?? null)
                            : null
                    }
                    isOnline={isOnline}
                    jobs={jobs}
                    onActivate={handleActivateSos}
                    onCancelAlert={handleCancelSos}
                    onClassify={handleClassifySos}
                    onClose={() => setSosSheetOpen(false)}
                    onDismissFailed={() => {
                        if (latestSosCommand) {
                            setSosClearedCommandId(latestSosCommand.id);
                        }

                        setSosSheetOpen(false);
                    }}
                    onDone={() => {
                        setSosResolvedPendingAck(false);
                        setActiveSosIncident(null);

                        if (latestSosCommand?.state === 'completed') {
                            setSosClearedCommandId(latestSosCommand.id);
                        }

                        setSosSheetOpen(false);
                    }}
                    onGetLocation={getSosLocation}
                    onRetryFailed={
                        latestSosCommand?.error?.code === 'SOS_DISABLED'
                            ? undefined
                            : () => {
                                  if (latestSosCommand?.error?.retryable) {
                                      handleRetryCommand(latestSosCommand.id);
                                  } else if (latestSosCommand) {
                                      setSosClearedCommandId(
                                          latestSosCommand.id,
                                      );
                                  }
                              }
                    }
                    sosEnabled={sosConfiguration?.enabled !== false}
                    visible={sosSheetOpen}
                />
            </SafeAreaView>
        </ErrorBoundary>
    );
};
