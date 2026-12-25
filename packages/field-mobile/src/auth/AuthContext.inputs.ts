import type { AuthProviderProps } from './AuthContext.types';

// The provider props as the hook bodies see them, with defaults applied.
export interface AuthProviderInputs {
    children: AuthProviderProps['children'];
    baseUrl: Exclude<AuthProviderProps['baseUrl'], undefined>;
    tokenStorage: Exclude<AuthProviderProps['tokenStorage'], undefined>;
    fetchFn: AuthProviderProps['fetchFn'];
}
