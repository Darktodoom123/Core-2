import type { ReactNode } from 'react';
import type { FieldApiClient, ApiClientError } from '../services/apiClient';
import type { LoginChallengeResult } from '../services/apiClient';
import type { User } from '../types/index';
import type { TokenStorageProvider } from './tokenStorage';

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

export interface AuthProviderProps {
    children: ReactNode;
    baseUrl?: string;
    tokenStorage?: TokenStorageProvider;
    fetchFn?: typeof fetch;
}
