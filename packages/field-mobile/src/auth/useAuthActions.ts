import { useEffect, useCallback, useMemo, useRef } from 'react';
import { ApiClientError, isLoginChallenge } from '../services/apiClient';
import { WalletService } from '../services/walletService';
import type { AuthProviderInputs } from './AuthContext.inputs';
import { isSuspendedAccountError } from './AuthContext.types';
import type { AuthContextType, LogoutOptions } from './AuthContext.types';
import { isAuthorizedFieldRole } from './fieldRoles';
import type { AuthSessionState } from './useAuthSession';

export function useAuthActions({
    tokenStorage,
    dispatch,
    user,
    status,
    error,
    hasPendingRevocation,
    isChallenging,
    challengeData,
    isOffline,
    tokenRef,
    apiClient,
    clearError,
    discardLocalSession,
    revokeStagedToken,
    stageAndRevokeToken,
    bootstrap,
}: AuthProviderInputs & AuthSessionState) {
    // The code step does not repeat the login it belongs to.
    const loginRef = useRef('');

    /** Gives back a token issued to an account this app does not serve. */
    const rejectFieldRole = useCallback(
        async (issuedToken: string) => {
            let isRevoked = await stageAndRevokeToken(issuedToken);

            if (!isRevoked) {
                const stagedToken = await tokenStorage
                    .getPendingRevocationToken()
                    .catch(() => null);

                if (stagedToken === issuedToken) {
                    dispatch({
                        type: 'UNAUTHENTICATED',
                        hasPendingRevocation: true,
                        error: 'Secure sign-out is pending. Reconnect and retry before signing in again.',
                    });

                    return;
                }

                // Storage would not keep the token for a retry, so this is the
                // only chance to revoke it.
                isRevoked = await revokeStagedToken(issuedToken);
            }

            if (isRevoked) {
                dispatch({
                    type: 'UNAUTHENTICATED',
                    error: 'This account role cannot use the field mobile application.',
                });
            }
        },
        [dispatch, revokeStagedToken, stageAndRevokeToken, tokenStorage],
    );

    const login = useCallback(
        async (username: string, password: string, deviceName?: string) => {
            dispatch({ type: 'UNAUTHENTICATED', error: null });
            loginRef.current = username;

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
                    await rejectFieldRole(result.token);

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
                            await discardLocalSession(loginRef.current);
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
        [
            apiClient,
            discardLocalSession,
            rejectFieldRole,
            revokeStagedToken,
            tokenStorage,
            dispatch,
            tokenRef,
        ],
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
                    await rejectFieldRole(result.token);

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
                            await discardLocalSession(loginRef.current);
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
        [
            apiClient,
            challengeData,
            discardLocalSession,
            rejectFieldRole,
            tokenStorage,
            dispatch,
            tokenRef,
        ],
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
    }, [apiClient, challengeData, dispatch]);

    const cancelChallenge = useCallback(() => {
        dispatch({ type: 'CHALLENGE_CANCELLED' });
    }, [dispatch]);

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

                    if (deviceTrustToken) {
                        await tokenStorage.stageDeviceTrustForForget?.(
                            deviceTrustToken,
                        );
                    }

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
        [
            revokeStagedToken,
            stageAndRevokeToken,
            tokenStorage,
            user,
            dispatch,
            tokenRef,
        ],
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

    return {
        login,
        verifyChallenge,
        resendChallenge,
        cancelChallenge,
        logout,
        value,
    };
}

export type AuthActionsState = ReturnType<typeof useAuthActions>;
