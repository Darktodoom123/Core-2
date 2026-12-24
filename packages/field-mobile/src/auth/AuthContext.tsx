import type { ReactNode } from 'react';
import React, {
    createContext,
    useContext,
    useReducer,
    useRef,
    useEffect,
    useCallback,
    useMemo,
} from 'react';
import {
    FieldApiClient,
    ApiClientError,
    isLoginChallenge,
} from '../services/apiClient';
import type { LoginChallengeResult } from '../services/apiClient';
import { getInstallationId } from '../services/notificationService';
import { WalletService } from '../services/walletService';
import type { User } from '../types/index';
import {
    authMachineReducer,
    initialAuthMachineState,
    projectAuthMachineState,
} from './authMachine';
import { resolveApiBaseUrl } from './config';
import { isAuthorizedFieldRole } from './fieldRoles';
import type { TokenStorageProvider } from './tokenStorage';
import { defaultTokenStorage } from './tokenStorage';

export { resolveApiBaseUrl } from './config';

export type AuthStatus =
    | 'uninitialized'
    | 'bootstrapping'
    | 'authenticated'
    | 'unauthenticated'
    | 'suspended';

export const offlineSessionVerificationError =
    'Unable to verify your session. Check your connection and try again.';

const SUSPENDED_ERROR_CODES = new Set([
    'account_suspended',
    'suspended',
    'user_suspended',
    'account_inactive',
]);

export function isSuspendedAccountError(err: ApiClientError): boolean {
    if (err.status !== 403) {
        return false;
    }

    const code = err.errorCode?.trim().toLowerCase();

    if (code && SUSPENDED_ERROR_CODES.has(code)) {
        return true;
    }

    return /\b(suspend(ed)?|deactivat(ed)?|disabled)\b/i.test(
        err.message || '',
    );
}

export interface LogoutOptions {
    forgetDevice?: boolean;
    deviceTrustToken?: string | null;
    installationId?: string | null;
    registeredBefore?: string | null;
}

export interface AuthState {
    user: User | null;
    token?: string | null;
    status: AuthStatus;
    error: string | null;
    isInitializing: boolean;
    hasPendingRevocation: boolean;
    isChallenging: boolean;
    challengeData: LoginChallengeResult | null;
    isOffline: boolean;
}

export interface AuthContextType extends AuthState {
    login: (
        username: string,
        password: string,
        deviceName?: string,
    ) => Promise<void>;
    verifyChallenge: (
        code: string,
        trustDevice?: boolean,
        deviceName?: string,
    ) => Promise<void>;
    resendChallenge: () => Promise<void>;
    cancelChallenge: () => void;
    logout: (options?: LogoutOptions) => Promise<boolean>;
    bootstrap: () => Promise<void>;
    clearError: () => void;
    apiClient: FieldApiClient;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export interface AuthProviderProps {
    children: ReactNode;
    baseUrl?: string;
    tokenStorage?: TokenStorageProvider;
    fetchFn?: typeof fetch;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
    children,
    baseUrl = resolveApiBaseUrl(),
    tokenStorage = defaultTokenStorage,
    fetchFn,
}) => {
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

    const login = useCallback(
        async (username: string, password: string, deviceName?: string) => {
            dispatch({ type: 'UNAUTHENTICATED', error: null });

            try {
                const pendingToken =
                    await tokenStorage.getPendingRevocationToken();

                if (pendingToken && !(await revokeStagedToken(pendingToken))) {
                    return;
                }

                const deviceTrustToken = tokenStorage.getDeviceTrustToken
                    ? await tokenStorage.getDeviceTrustToken()
                    : null;

                const result = await apiClient.login(
                    username,
                    password,
                    deviceName,
                    deviceTrustToken,
                );

                if (isLoginChallenge(result)) {
                    dispatch({
                        type: 'CHALLENGE_STARTED',
                        challengeData: result,
                    });

                    return;
                }

                if (!isAuthorizedFieldRole(result.user.role)) {
                    if (await stageAndRevokeToken(result.token)) {
                        dispatch({
                            type: 'SET_ERROR',
                            error: 'This account role cannot use the field mobile application.',
                        });
                    }

                    return;
                }

                if (result.trust_token && tokenStorage.setDeviceTrustToken) {
                    await tokenStorage.setDeviceTrustToken(result.trust_token);
                }

                const now = Date.now();

                if (tokenStorage.setOfflineSession) {
                    await tokenStorage.setOfflineSession({
                        user: result.user,
                        verifiedAt: now,
                        allowanceHours: 24,
                        lastObservedTime: now,
                    });
                }

                await tokenStorage.setToken(result.token);
                await tokenStorage.clearPendingRevocationToken();
                tokenRef.current = result.token;
                dispatch({
                    type: 'AUTHENTICATED',
                    user: result.user,
                    token: result.token,
                    isOffline: false,
                });
            } catch (err: unknown) {
                if (err instanceof ApiClientError) {
                    if (err.status === 403) {
                        if (isSuspendedAccountError(err)) {
                            dispatch({
                                type: 'SUSPENDED',
                                error:
                                    err.message ||
                                    'This account is suspended. Contact a system administrator.',
                            });
                        } else {
                            dispatch({
                                type: 'SET_ERROR',
                                error: err.message || 'Access denied.',
                            });
                        }

                        return;
                    }

                    if (err.status === 429) {
                        dispatch({
                            type: 'SET_ERROR',
                            error: 'Too many login attempts. Please wait before trying again.',
                        });

                        return;
                    }

                    dispatch({
                        type: 'SET_ERROR',
                        error:
                            err.message ||
                            'The provided credentials are invalid.',
                    });

                    return;
                }

                dispatch({
                    type: 'SET_ERROR',
                    error:
                        err instanceof Error &&
                        /fetch failed|network request failed|network error|connectexception|failed to connect/i.test(
                            err.message,
                        )
                            ? 'Unable to reach the server. Check your internet connection and try again.'
                            : err instanceof Error
                              ? err.message
                              : 'An unexpected error occurred during sign in.',
                });
            }
        },
        [apiClient, revokeStagedToken, stageAndRevokeToken, tokenStorage],
    );

    const verifyChallenge = useCallback(
        async (code: string, trustDevice = false, deviceName?: string) => {
            if (!challengeData) {
                dispatch({
                    type: 'SET_ERROR',
                    error: 'No active verification challenge.',
                });

                return;
            }

            dispatch({ type: 'CLEAR_ERROR' });

            try {
                const result = await apiClient.verifyLoginChallenge(
                    challengeData.challenge_id,
                    code,
                    trustDevice,
                    deviceName,
                );

                if (!isAuthorizedFieldRole(result.user.role)) {
                    if (await stageAndRevokeToken(result.token)) {
                        dispatch({
                            type: 'UNAUTHENTICATED',
                            error: 'This account role cannot use the field mobile application.',
                        });
                    } else {
                        dispatch({ type: 'CHALLENGE_CANCELLED' });
                    }

                    return;
                }

                if (result.trust_token && tokenStorage.setDeviceTrustToken) {
                    await tokenStorage.setDeviceTrustToken(result.trust_token);
                }

                const now = Date.now();

                if (tokenStorage.setOfflineSession) {
                    await tokenStorage.setOfflineSession({
                        user: result.user,
                        verifiedAt: now,
                        allowanceHours: 24,
                        lastObservedTime: now,
                    });
                }

                await tokenStorage.setToken(result.token);
                await tokenStorage.clearPendingRevocationToken();
                tokenRef.current = result.token;
                dispatch({
                    type: 'AUTHENTICATED',
                    user: result.user,
                    token: result.token,
                    isOffline: false,
                });
            } catch (err: unknown) {
                if (err instanceof ApiClientError) {
                    if (err.status === 403) {
                        if (isSuspendedAccountError(err)) {
                            dispatch({
                                type: 'SUSPENDED',
                                error:
                                    err.message ||
                                    'This account is suspended. Contact a system administrator.',
                            });
                        } else {
                            dispatch({
                                type: 'SET_ERROR',
                                error: err.message || 'Access denied.',
                            });
                        }

                        return;
                    }

                    if (err.status === 429) {
                        dispatch({
                            type: 'SET_ERROR',
                            error: 'Too many verification attempts. Please wait before trying again.',
                        });

                        return;
                    }

                    dispatch({
                        type: 'SET_ERROR',
                        error:
                            err.message ||
                            'Invalid verification code. Please try again.',
                    });

                    return;
                }

                dispatch({
                    type: 'SET_ERROR',
                    error:
                        err instanceof Error
                            ? err.message
                            : 'An unexpected error occurred during verification.',
                });
            }
        },
        [apiClient, challengeData, stageAndRevokeToken, tokenStorage],
    );

    const resendChallenge = useCallback(async () => {
        if (!challengeData) {
            dispatch({
                type: 'SET_ERROR',
                error: 'No active verification challenge.',
            });

            return;
        }

        dispatch({ type: 'CLEAR_ERROR' });

        try {
            const result = await apiClient.resendLoginChallenge(
                challengeData.challenge_id,
            );

            dispatch({
                type: 'CHALLENGE_RESENT',
                challenge_id: result.challenge_id,
                expires_in_seconds: result.expires_in_seconds,
                cooldown_seconds: result.cooldown_seconds,
            });
        } catch (err: unknown) {
            if (err instanceof ApiClientError) {
                if (err.status === 429) {
                    dispatch({
                        type: 'SET_ERROR',
                        error: 'Please wait before requesting another verification code.',
                    });

                    return;
                }

                dispatch({
                    type: 'SET_ERROR',
                    error:
                        err.message ||
                        'Unable to resend code. Please try again.',
                });

                return;
            }

            dispatch({
                type: 'SET_ERROR',
                error: 'An unexpected error occurred while resending the code.',
            });
        }
    }, [apiClient, challengeData]);

    const cancelChallenge = useCallback(() => {
        dispatch({ type: 'CHALLENGE_CANCELLED' });
    }, []);

    const logout = useCallback(
        async (options?: LogoutOptions): Promise<boolean> => {
            dispatch({ type: 'CLEAR_ERROR' });

            try {
                if (tokenStorage.clearOfflineSession) {
                    await tokenStorage.clearOfflineSession();
                }

                if (user?.id) {
                    await WalletService.clearWalletCache(user.id).catch(
                        () => {},
                    );
                }

                let deviceTrustToken: string | null = null;

                if (options?.forgetDevice && tokenStorage.getDeviceTrustToken) {
                    deviceTrustToken = await tokenStorage.getDeviceTrustToken();

                    if (tokenStorage.clearDeviceTrustToken) {
                        await tokenStorage.clearDeviceTrustToken();
                    }
                }

                const pendingToken =
                    await tokenStorage.getPendingRevocationToken();
                const currentToken = tokenRef.current;
                const tokenToRevoke = currentToken ?? pendingToken;

                if (!tokenToRevoke) {
                    await tokenStorage.clearToken();
                    tokenRef.current = null;
                    dispatch({
                        type: 'UNAUTHENTICATED',
                        hasPendingRevocation: false,
                        error: null,
                    });

                    return true;
                }

                const logoutOptions: LogoutOptions = {
                    forgetDevice: options?.forgetDevice,
                    deviceTrustToken,
                    installationId: options?.installationId,
                    registeredBefore: options?.registeredBefore,
                };

                if (pendingToken && !currentToken) {
                    tokenRef.current = null;
                    dispatch({
                        type: 'UNAUTHENTICATED',
                        hasPendingRevocation: true,
                    });

                    return revokeStagedToken(pendingToken, logoutOptions);
                }

                return stageAndRevokeToken(tokenToRevoke, logoutOptions);
            } catch {
                dispatch({
                    type: 'SET_ERROR',
                    error: 'Secure sign-out could not access protected storage. Try again before leaving the app.',
                });

                return false;
            }
        },
        [revokeStagedToken, stageAndRevokeToken, tokenStorage, user],
    );

    useEffect(() => {
        if (status === 'uninitialized') {
            queueMicrotask(() => {
                void bootstrap();
            });
        }
    }, [status, bootstrap]);

    const value: AuthContextType = useMemo(
        () => ({
            user,
            status,
            error,
            hasPendingRevocation,
            isChallenging,
            challengeData,
            isOffline,
            isInitializing:
                status === 'uninitialized' || status === 'bootstrapping',
            login,
            verifyChallenge,
            resendChallenge,
            cancelChallenge,
            logout,
            bootstrap,
            clearError,
            apiClient,
        }),
        [
            user,
            status,
            error,
            hasPendingRevocation,
            isChallenging,
            challengeData,
            isOffline,
            login,
            verifyChallenge,
            resendChallenge,
            cancelChallenge,
            logout,
            bootstrap,
            clearError,
            apiClient,
        ],
    );

    return (
        <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
    );
};

export const useAuth = (): AuthContextType => {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }

    return context;
};
