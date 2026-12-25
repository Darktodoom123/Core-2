import React, { createContext, useContext } from 'react';
import type { AuthContextType, AuthProviderProps } from './AuthContext.types';
import { resolveApiBaseUrl } from './config';
import { defaultTokenStorage } from './tokenStorage';
import { useAuthActions } from './useAuthActions';
import { useAuthSession } from './useAuthSession';
export {
    offlineSessionVerificationError,
    isSuspendedAccountError,
} from './AuthContext.types';
export type {
    AuthStatus,
    LogoutOptions,
    AuthState,
    AuthContextType,
    AuthProviderProps,
} from './AuthContext.types';

export { resolveApiBaseUrl } from './config';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<AuthProviderProps> = ({
    children,
    baseUrl = resolveApiBaseUrl(),
    tokenStorage = defaultTokenStorage,
    fetchFn,
}) => {
    const props = {
        children,
        baseUrl,
        tokenStorage,
        fetchFn,
    };
    const authSession = useAuthSession(props);
    const authActions = useAuthActions({ ...props, ...authSession });
    const { value } = { ...authSession, ...authActions };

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
