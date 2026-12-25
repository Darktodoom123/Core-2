import { useReducer, useRef, useEffect, useCallback, useMemo } from 'react';
import { FieldApiClient, ApiClientError } from '../services/apiClient';
import { getInstallationId } from '../services/notificationService';
import type { AuthProviderInputs } from './AuthContext.inputs';
import {
    isSuspendedAccountError,
    offlineSessionVerificationError,
} from './AuthContext.types';
import type { LogoutOptions } from './AuthContext.types';
import {
    authMachineReducer,
    initialAuthMachineState,
    projectAuthMachineState,
} from './authMachine';
import { isAuthorizedFieldRole } from './fieldRoles';

export function useAuthSession({
    baseUrl,
    tokenStorage,
    fetchFn,
}: AuthProviderInputs) {
    const [machineState, dispatch] = useReducer(
        authMachineReducer,
        initialAuthMachineState,
    );
    const projected = projectAuthMachineState(machineState);
    const {
        user,
        token,
        status,
        error,
        hasPendingRevocation,
        isChallenging,
        challengeData,
        isOffline,
    } = projected;

    const tokenRef = useRef<string | null>(token);

    useEffect(() => {
        tokenRef.current = token;
    }, [token]);

    const handleTokenRefreshed = useCallback(
        async (newToken: string) => {
            await tokenStorage.setToken(newToken);
            dispatch({ type: 'TOKEN_REFRESHED', token: newToken });
        },
        [tokenStorage],
    );

    const apiClient = useMemo(() => {
        return new FieldApiClient({
            baseUrl,
            getToken: () => token,
            fetchFn,
            onTokenRefreshed: handleTokenRefreshed,
        });
    }, [baseUrl, fetchFn, handleTokenRefreshed, token]);

    const clearError = useCallback(() => {
        dispatch({ type: 'CLEAR_ERROR' });
    }, []);

    const revokeStagedToken = useCallback(
        async (
            tokenToRevoke: string,
            logoutOptions?: LogoutOptions,
        ): Promise<boolean> => {
            const revocationClient = new FieldApiClient({
                baseUrl,
                getToken: () => tokenToRevoke,
                fetchFn,
            });

            try {
                let instId = logoutOptions?.installationId;

                if (!instId) {
                    try {
                        instId = await getInstallationId();
                    } catch {
                        instId = undefined;
                    }
                }

                await revocationClient.logout({
                    ...logoutOptions,
                    installationId: instId,
                    registeredBefore:
                        logoutOptions?.registeredBefore ??
                        new Date().toISOString(),
                });
            } catch (err: unknown) {
                if (!(err instanceof ApiClientError && err.status === 401)) {
                    dispatch({
                        type: 'UNAUTHENTICATED',
                        hasPendingRevocation: true,
                        error: 'Secure sign-out is pending. Reconnect and retry before signing in again.',
                    });

                    return false;
                }
            }

            try {
                await tokenStorage.clearToken();
                await tokenStorage.clearPendingRevocationToken();
            } catch {
                dispatch({
                    type: 'UNAUTHENTICATED',
                    hasPendingRevocation: true,
                    error: 'The server rejected the previous token, but secure local cleanup is pending. Retry before signing in again.',
                });

                return false;
            }

            dispatch({
                type: 'UNAUTHENTICATED',
                hasPendingRevocation: false,
                error: null,
            });

            return true;
        },
        [baseUrl, fetchFn, tokenStorage],
    );

    const stageAndRevokeToken = useCallback(
        async (
            tokenToRevoke: string,
            logoutOptions?: LogoutOptions,
        ): Promise<boolean> => {
            try {
                if (tokenStorage.clearOfflineSession) {
                    await tokenStorage.clearOfflineSession();
                }

                await tokenStorage.stageTokenForRevocation(tokenToRevoke);
                await tokenStorage.clearToken();
            } catch {
                dispatch({
                    type: 'SET_ERROR',
                    error: 'Secure sign-out could not be prepared. Try again before leaving the app.',
                });

                return false;
            }

            tokenRef.current = null;
            dispatch({
                type: 'UNAUTHENTICATED',
                hasPendingRevocation: true,
                error: null,
            });

            return revokeStagedToken(tokenToRevoke, logoutOptions);
        },
        [revokeStagedToken, tokenStorage],
    );

    const bootstrap = useCallback(async () => {
        dispatch({ type: 'START_BOOTSTRAP', token: tokenRef.current });

        try {
            const pendingToken = await tokenStorage.getPendingRevocationToken();

            if (pendingToken) {
                tokenRef.current = null;
                dispatch({
                    type: 'UNAUTHENTICATED',
                    hasPendingRevocation: true,
                });

                if (!(await revokeStagedToken(pendingToken))) {
                    return;
                }
            }

            let activeToken = tokenRef.current;

            if (!activeToken) {
                activeToken = await tokenStorage.getToken();
            }

            if (!activeToken) {
                tokenRef.current = null;
                dispatch({
                    type: 'UNAUTHENTICATED',
                    hasPendingRevocation: false,
                    error: null,
                });

                return;
            }

            tokenRef.current = activeToken;
            dispatch({ type: 'SET_BOOTSTRAP_TOKEN', token: activeToken });

            const verifyClient = new FieldApiClient({
                baseUrl,
                getToken: () => activeToken,
                fetchFn,
            });

            try {
                const meUser = await verifyClient.fetchMe();

                if (!meUser.is_active) {
                    await tokenStorage.clearToken();

                    if (tokenStorage.clearOfflineSession) {
                        await tokenStorage.clearOfflineSession();
                    }

                    tokenRef.current = null;
                    dispatch({
                        type: 'SUSPENDED',
                        error: 'This account is suspended. Contact a system administrator.',
                    });

                    return;
                }

                if (!isAuthorizedFieldRole(meUser.role)) {
                    if (tokenStorage.clearOfflineSession) {
                        await tokenStorage.clearOfflineSession();
                    }

                    if (await stageAndRevokeToken(activeToken)) {
                        dispatch({
                            type: 'SET_ERROR',
                            error: 'This account role cannot use the field mobile application.',
                        });
                    }

                    return;
                }

                const now = Date.now();

                if (tokenStorage.setOfflineSession) {
                    await tokenStorage.setOfflineSession({
                        user: meUser,
                        verifiedAt: now,
                        allowanceHours: 24,
                        lastObservedTime: now,
                    });
                }

                dispatch({
                    type: 'AUTHENTICATED',
                    user: meUser,
                    token: activeToken,
                    isOffline: false,
                });
            } catch (err: unknown) {
                if (err instanceof ApiClientError) {
                    if (err.status === 426) {
                        // Do NOT clear stored token or outbox so unsynced offline work
                        // is preserved until the operator updates the app.
                        dispatch({
                            type: 'UNAUTHENTICATED',
                            hasPendingRevocation: false,
                            error:
                                err.message ||
                                'This app version is no longer supported. Update Alibaton to continue.',
                        });

                        return;
                    }

                    if (err.status === 403) {
                        await tokenStorage.clearToken();

                        if (tokenStorage.clearOfflineSession) {
                            await tokenStorage.clearOfflineSession();
                        }

                        tokenRef.current = null;

                        if (isSuspendedAccountError(err)) {
                            dispatch({
                                type: 'SUSPENDED',
                                error:
                                    err.message ||
                                    'This account is suspended. Contact a system administrator.',
                            });
                        } else {
                            dispatch({
                                type: 'UNAUTHENTICATED',
                                hasPendingRevocation: false,
                                error:
                                    err.message ||
                                    'Account access is forbidden.',
                            });
                        }

                        return;
                    }

                    if (err.status === 401) {
                        await tokenStorage.clearToken();

                        if (tokenStorage.clearOfflineSession) {
                            await tokenStorage.clearOfflineSession();
                        }

                        tokenRef.current = null;
                        dispatch({
                            type: 'UNAUTHENTICATED',
                            hasPendingRevocation: false,
                            error: 'Your session has expired. Please sign in again.',
                        });

                        return;
                    }
                }

                // Network or server availability error: inspect bounded offline session
                const offlineSession = tokenStorage.getOfflineSession
                    ? await tokenStorage.getOfflineSession()
                    : null;

                if (offlineSession) {
                    const now = Date.now();

                    // Anti-tamper check: reject clock rollback
                    if (
                        now < offlineSession.verifiedAt ||
                        now < offlineSession.lastObservedTime
                    ) {
                        dispatch({
                            type: 'UNAUTHENTICATED',
                            error: 'Clock tampering detected. Please connect to the internet to verify your identity.',
                        });

                        return;
                    }

                    // 24-hour allowance check
                    const allowanceMs =
                        (offlineSession.allowanceHours || 24) * 60 * 60 * 1000;

                    if (now - offlineSession.verifiedAt > allowanceMs) {
                        // Allowance expired: do NOT clear stored token or outbox, but require online sign-in
                        dispatch({
                            type: 'UNAUTHENTICATED',
                            error: 'Offline access expired. Connect to internet to verify identity.',
                        });

                        return;
                    }

                    // Valid offline session: record lastObservedTime without rolling verifiedAt forward
                    if (tokenStorage.setOfflineSession) {
                        await tokenStorage.setOfflineSession({
                            ...offlineSession,
                            lastObservedTime: now,
                        });
                    }

                    dispatch({
                        type: 'AUTHENTICATED',
                        user: offlineSession.user,
                        token: activeToken,
                        isOffline: true,
                    });

                    return;
                }

                // Preserve a stored token when identity verification failed because the
                // device is offline or the API is temporarily unavailable. The next
                // bootstrap can retry without forcing the worker to sign in again.
                dispatch({
                    type: 'UNAUTHENTICATED',
                    error: offlineSessionVerificationError,
                });
            }
        } catch {
            dispatch({
                type: 'UNAUTHENTICATED',
                error: offlineSessionVerificationError,
            });
        }
    }, [
        baseUrl,
        fetchFn,
        revokeStagedToken,
        stageAndRevokeToken,
        tokenStorage,
    ]);

    return {
        machineState,
        dispatch,
        projected,
        user,
        token,
        status,
        error,
        hasPendingRevocation,
        isChallenging,
        challengeData,
        isOffline,
        tokenRef,
        handleTokenRefreshed,
        apiClient,
        clearError,
        revokeStagedToken,
        stageAndRevokeToken,
        bootstrap,
    };
}

export type AuthSessionState = ReturnType<typeof useAuthSession>;
