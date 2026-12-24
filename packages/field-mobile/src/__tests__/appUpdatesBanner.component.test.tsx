import {
    act,
    cleanup,
    fireEvent,
    render,
    waitFor,
} from '@testing-library/react-native/pure';
import * as Updates from 'expo-updates';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import appConfig from '../../app.json';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import type {
    OfflineSessionData,
    TokenStorageProvider,
} from '../auth/tokenStorage';
import { AppUpdateBanner } from '../components/common/AppUpdateBanner';
import { useAppUpdates } from '../hooks/useAppUpdates';
import type { UseAppUpdatesResult } from '../hooks/useAppUpdates';
import { SettingsSyncTab } from '../screens/profile/components/SettingsSyncTab';
import { FieldApiClient } from '../services/apiClient';
import type {
    AppUpdateDiagnostics,
    AppUpdateSafetyState,
} from '../services/appUpdates';
import { ThemeProvider } from '../theme';

const updatesMock = Updates as unknown as {
    isEnabled: boolean;
    channel: string | null;
    updateId: string | null;
    runtimeVersion: string | null;
    createdAt: Date | null;
    isEmbeddedLaunch: boolean;
    isEmergencyLaunch: boolean;
    checkForUpdateAsync: jest.Mock;
    fetchUpdateAsync: jest.Mock;
    reloadAsync: jest.Mock;
    useUpdates: jest.Mock;
};

const defaultUseUpdatesReturn = () => ({
    currentlyRunning: {
        updateId: undefined,
        channel: undefined,
        createdAt: undefined,
        isEmbeddedLaunch: true,
        isEmergencyLaunch: false,
        emergencyLaunchReason: null,
        runtimeVersion: '1.1.0',
        manifest: {},
    },
    isStartupProcedureRunning: false,
    availableUpdate: undefined,
    downloadedUpdate: undefined,
    isUpdateAvailable: false,
    isUpdatePending: false,
    isChecking: false,
    isDownloading: false,
    isRestarting: false,
    restartCount: 0,
    checkError: undefined,
    downloadError: undefined,
    lastCheckForUpdateTimeSinceRestart: undefined,
    downloadProgress: undefined,
});

const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__;

function resetUpdatesMock(): void {
    (globalThis as { __DEV__?: boolean }).__DEV__ = originalDev;
    updatesMock.isEnabled = false;
    updatesMock.channel = null;
    updatesMock.updateId = null;
    updatesMock.runtimeVersion = '1.1.0';
    updatesMock.createdAt = null;
    updatesMock.isEmbeddedLaunch = true;
    updatesMock.isEmergencyLaunch = false;
    updatesMock.checkForUpdateAsync.mockReset().mockResolvedValue({
        isAvailable: false,
        manifest: undefined,
        isRollBackToEmbedded: false,
        reason: 'noUpdateAvailableOnServer',
    });
    updatesMock.fetchUpdateAsync.mockReset().mockResolvedValue({
        isNew: false,
        manifest: undefined,
        isRollBackToEmbedded: false,
    });
    updatesMock.reloadAsync.mockReset().mockResolvedValue(undefined);
    updatesMock.useUpdates
        .mockReset()
        .mockReturnValue(defaultUseUpdatesReturn());
}

const inTheme = (
    node: React.ReactElement,
    mode: 'light' | 'dark_hud' = 'light',
) => render(<ThemeProvider initialMode={mode}>{node}</ThemeProvider>);

afterEach(async () => {
    await cleanup();
    resetUpdatesMock();
});

describe('AppUpdateBanner', () => {
    it('renders accessible controls >= 48dp and invokes apply and dismiss callbacks', async () => {
        const onApply = jest.fn();
        const onDismiss = jest.fn();

        const view = await inTheme(
            <AppUpdateBanner onApply={onApply} onDismiss={onDismiss} />,
            'dark_hud',
        );

        expect(view.getByTestId('app-update-banner')).toBeTruthy();
        expect(view.getByText('Update ready')).toBeTruthy();
        expect(
            view.getByText(
                'Restart when convenient to apply the latest field app update.',
            ),
        ).toBeTruthy();

        const applyBtn = view.getByTestId('btn-apply-app-update');
        const dismissBtn = view.getByTestId('btn-dismiss-app-update');

        expect(
            StyleSheet.flatten(applyBtn.props.style).minHeight,
        ).toBeGreaterThanOrEqual(48);
        expect(
            StyleSheet.flatten(dismissBtn.props.style).minHeight,
        ).toBeGreaterThanOrEqual(48);

        await fireEvent.press(applyBtn);
        await fireEvent.press(dismissBtn);

        expect(onApply).toHaveBeenCalledTimes(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });
});

describe('useAppUpdates safety gating and per-update dismissal', () => {
    let latestHook: UseAppUpdatesResult;

    const Harness: React.FC<{
        isOnline: boolean;
        safetyState: AppUpdateSafetyState;
    }> = ({ isOnline, safetyState }) => {
        latestHook = useAppUpdates({ isOnline, safetyState });

        return (
            <View>
                <Text testID="banner-visible">
                    {latestHook.isBannerVisible ? 'visible' : 'hidden'}
                </Text>
                <Text testID="deferred-by-safety">
                    {latestHook.isDeferredBySafety ? 'deferred' : 'clear'}
                </Text>
                <Text testID="status-message">
                    {latestHook.statusMessage ?? ''}
                </Text>
            </View>
        );
    };

    it('suppresses banner and blocks reload during active SOS, unsaved forms, or syncing outbox', async () => {
        (globalThis as { __DEV__?: boolean }).__DEV__ = false;
        updatesMock.isEnabled = true;
        updatesMock.useUpdates.mockReturnValue({
            ...defaultUseUpdatesReturn(),
            isUpdatePending: true,
            downloadedUpdate: {
                type: 'new',
                updateId: '11111111-aaaa-4bbb-cccc-000000000001',
                createdAt: new Date('2026-12-17T08:00:00.000Z'),
                manifest: {} as any,
            },
        });

        const view = await render(
            <Harness
                isOnline
                safetyState={{
                    hasActiveSos: true,
                    hasUnsavedForm: false,
                    isOutboxSubmitting: false,
                }}
            />,
        );

        expect(view.getByTestId('banner-visible').props.children).toBe(
            'hidden',
        );
        expect(view.getByTestId('deferred-by-safety').props.children).toBe(
            'deferred',
        );

        let applied = true;
        await act(async () => {
            applied = await latestHook.applyUpdate();
        });
        expect(applied).toBe(false);
        expect(updatesMock.reloadAsync).not.toHaveBeenCalled();

        // Unsaved DVIR / handover form still suppresses the banner.
        await view.rerender(
            <Harness
                isOnline
                safetyState={{
                    hasActiveSos: false,
                    hasUnsavedForm: true,
                    isOutboxSubmitting: false,
                }}
            />,
        );
        expect(view.getByTestId('banner-visible').props.children).toBe(
            'hidden',
        );

        // Active outbox sync still suppresses the banner.
        await view.rerender(
            <Harness
                isOnline
                safetyState={{
                    hasActiveSos: false,
                    hasUnsavedForm: false,
                    isOutboxSubmitting: true,
                }}
            />,
        );
        expect(view.getByTestId('banner-visible').props.children).toBe(
            'hidden',
        );

        // Once safe, banner appears and explicit applyUpdate triggers reloadAsync.
        await view.rerender(
            <Harness
                isOnline
                safetyState={{
                    hasActiveSos: false,
                    hasUnsavedForm: false,
                    isOutboxSubmitting: false,
                }}
            />,
        );
        expect(view.getByTestId('banner-visible').props.children).toBe(
            'visible',
        );
        expect(view.getByTestId('deferred-by-safety').props.children).toBe(
            'clear',
        );

        await act(async () => {
            applied = await latestHook.applyUpdate();
        });
        expect(applied).toBe(true);
        expect(updatesMock.reloadAsync).toHaveBeenCalledTimes(1);
    });

    it('dismissing update A does not suppress a newer update B', async () => {
        updatesMock.useUpdates.mockReturnValue({
            ...defaultUseUpdatesReturn(),
            isUpdatePending: true,
            downloadedUpdate: {
                type: 'new',
                updateId: '11111111-aaaa-4bbb-cccc-000000000001',
                createdAt: new Date('2026-12-17T08:00:00.000Z'),
                manifest: {} as any,
            },
        });

        const safe = {
            hasActiveSos: false,
            hasUnsavedForm: false,
            isOutboxSubmitting: false,
        };
        const view = await render(<Harness isOnline safetyState={safe} />);

        expect(view.getByTestId('banner-visible').props.children).toBe(
            'visible',
        );

        await act(async () => {
            latestHook.dismissBanner();
        });
        expect(view.getByTestId('banner-visible').props.children).toBe(
            'hidden',
        );

        // Newer update B arrives -> banner reappears.
        updatesMock.useUpdates.mockReturnValue({
            ...defaultUseUpdatesReturn(),
            isUpdatePending: true,
            downloadedUpdate: {
                type: 'new',
                updateId: '22222222-bbbb-4ccc-dddd-000000000002',
                createdAt: new Date('2026-12-17T08:30:00.000Z'),
                manifest: {} as any,
            },
        });

        await view.rerender(<Harness isOnline safetyState={safe} />);
        expect(view.getByTestId('banner-visible').props.children).toBe(
            'visible',
        );
    });

    it('checkNow downloads quietly without auto-reloading and masks native errors', async () => {
        (globalThis as { __DEV__?: boolean }).__DEV__ = false;
        updatesMock.isEnabled = true;
        updatesMock.checkForUpdateAsync.mockResolvedValueOnce({
            isAvailable: false,
            manifest: undefined,
            isRollBackToEmbedded: false,
            reason: 'noUpdateAvailableOnServer',
        });

        const safe = {
            hasActiveSos: false,
            hasUnsavedForm: false,
            isOutboxSubmitting: false,
        };
        const view = await render(<Harness isOnline safetyState={safe} />);

        await waitFor(() => {
            expect(updatesMock.checkForUpdateAsync).toHaveBeenCalledTimes(1);
        });

        // Manual check finds an update and downloads it quietly (no reload).
        updatesMock.checkForUpdateAsync.mockResolvedValueOnce({
            isAvailable: true,
            manifest: { id: 'abcdef12-3456-4789-abcd-000000000003' },
            isRollBackToEmbedded: false,
            reason: undefined,
        });
        updatesMock.fetchUpdateAsync.mockResolvedValueOnce({
            isNew: true,
            manifest: { id: 'abcdef12-3456-4789-abcd-000000000003' },
            isRollBackToEmbedded: false,
        });

        await act(async () => {
            const res = await latestHook.checkNow();
            expect(res.status).toBe('downloaded');
        });

        expect(updatesMock.reloadAsync).not.toHaveBeenCalled();
        expect(view.getByTestId('banner-visible').props.children).toBe(
            'visible',
        );

        // Raw Java/native errors never leak into operator copy.
        updatesMock.checkForUpdateAsync.mockRejectedValueOnce(
            new Error('java.io.IOException: Failed to connect to u.expo.dev'),
        );

        await act(async () => {
            const res = await latestHook.checkNow();
            expect(res.status).toBe('error');
            expect(res.message).not.toContain('IOException');
        });

        expect(view.getByTestId('status-message').props.children).not.toContain(
            'IOException',
        );
    });
});

describe('SettingsSyncTab OTA diagnostics and controls', () => {
    it('preserves v1.1.0, displays channel/bundle status, emergency warning, and update buttons', async () => {
        const onCheckForUpdates = jest.fn();
        const onApplyUpdate = jest.fn();
        const diagnostics: AppUpdateDiagnostics = {
            isEnabled: true,
            channel: 'production',
            updateId: 'a1b2c3d4-5678-49ab-cdef-1234567890ab',
            shortUpdateId: 'a1b2c3d4',
            runtimeVersion: '1.1.0',
            isEmbeddedLaunch: false,
            isEmergencyLaunch: true,
            createdAt: new Date('2026-12-17T08:00:00.000Z'),
        };

        const view = await inTheme(
            <SettingsSyncTab
                isOnline
                onCheckForUpdates={onCheckForUpdates}
                updateDiagnostics={diagnostics}
                updateStatusMessage="You are on the latest version."
            />,
        );

        expect(view.getByText(`v${appConfig.expo.version}`)).toBeTruthy();
        expect(
            view.getByTestId('app-update-channel-label').props.children,
        ).toBe('production · a1b2c3d4');
        expect(view.getByTestId('app-update-emergency-badge')).toBeTruthy();
        expect(view.getByText('You are on the latest version.')).toBeTruthy();

        const checkBtn = view.getByTestId('settings-check-updates-btn');
        await fireEvent.press(checkBtn);
        expect(onCheckForUpdates).toHaveBeenCalledTimes(1);

        await cleanup();

        // When an update is pending, show Restart to update CTA.
        const pendingView = await inTheme(
            <SettingsSyncTab
                isOnline
                isUpdatePending
                onApplyUpdate={onApplyUpdate}
                onCheckForUpdates={onCheckForUpdates}
                updateDiagnostics={diagnostics}
            />,
        );

        const applyBtn = pendingView.getByTestId('settings-apply-update-btn');
        expect(pendingView.getByText('Restart to update')).toBeTruthy();
        await fireEvent.press(applyBtn);
        expect(onApplyUpdate).toHaveBeenCalledTimes(1);
    });
});

describe('FieldApiClient version headers', () => {
    it('sends X-App-Version and X-App-Update-Id when available', () => {
        updatesMock.updateId = 'deadbeef-1234-4567-89ab-0123456789ab';

        const client = new FieldApiClient({
            baseUrl: 'https://field.example.test',
            getToken: () => 'bearer-token',
        });

        const headers = client.getHeaders();
        expect(headers['X-App-Version']).toBe(appConfig.expo.version);
        expect(headers['X-App-Update-Id']).toBe('deadbeef');
    });
});

describe('AuthContext 426 Upgrade Required bootstrap handling', () => {
    const AuthObserver: React.FC<{
        onMount?: (bootstrap: () => Promise<void>) => void;
    }> = ({ onMount }) => {
        const auth = useAuth();
        const triggeredRef = React.useRef(false);

        React.useEffect(() => {
            if (!triggeredRef.current) {
                triggeredRef.current = true;
                onMount?.(auth.bootstrap);
            }
        }, [auth.bootstrap, onMount]);

        return (
            <View>
                <Text testID="auth-status">{auth.status}</Text>
                <Text testID="auth-offline">
                    {auth.isOffline ? 'offline' : 'online'}
                </Text>
                <Text testID="auth-error">{auth.error ?? ''}</Text>
            </View>
        );
    };

    it('blocks offline fallback on 426 while preserving stored token and offline session', async () => {
        const storedSession: OfflineSessionData = {
            user: {
                id: 11,
                name: 'Jane Operator',
                username: 'operator',
                email: 'operator@example.test',
                role: 'crane_operator',
                is_active: true,
            },
            verifiedAt: Date.now() - 60_000,
            allowanceHours: 24,
            lastObservedTime: Date.now() - 30_000,
        };

        const tokenStorage: TokenStorageProvider = {
            getToken: jest.fn(async () => 'persisted-token-123'),
            setToken: jest.fn(async () => undefined),
            clearToken: jest.fn(async () => undefined),
            getPendingRevocationToken: jest.fn(async () => null),
            stageTokenForRevocation: jest.fn(async () => undefined),
            clearPendingRevocationToken: jest.fn(async () => undefined),
            getOfflineSession: jest.fn(async () => storedSession),
            setOfflineSession: jest.fn(async () => undefined),
            clearOfflineSession: jest.fn(async () => undefined),
        };

        const fetchFn = jest.fn(async () => {
            return new Response(
                JSON.stringify({
                    message: 'Update Alibaton to v1.2.0 to continue.',
                }),
                {
                    status: 426,
                    headers: { 'Content-Type': 'application/json' },
                },
            );
        }) as unknown as typeof fetch;

        const view = await render(
            <AuthProvider
                baseUrl="https://field.example.test"
                fetchFn={fetchFn}
                tokenStorage={tokenStorage}
            >
                <AuthObserver
                    onMount={(bootstrap) => {
                        void bootstrap();
                    }}
                />
            </AuthProvider>,
        );

        await waitFor(() => {
            expect(view.getByTestId('auth-status').props.children).toBe(
                'unauthenticated',
            );
        });

        expect(view.getByTestId('auth-offline').props.children).toBe('online');
        expect(view.getByTestId('auth-error').props.children).toBe(
            'Update Alibaton to v1.2.0 to continue.',
        );
        expect(tokenStorage.clearToken).not.toHaveBeenCalled();
        expect(tokenStorage.clearOfflineSession).not.toHaveBeenCalled();
    });
});
