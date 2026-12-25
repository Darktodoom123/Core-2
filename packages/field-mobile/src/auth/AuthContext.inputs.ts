import type { AuthProviderProps } from './AuthContext.types';

// The page props as the hook body sees them: renamed bindings, defaults applied.
export interface AuthProviderInputs {
    children: AuthProviderProps['children'];
    baseUrl: Exclude<AuthProviderProps['baseUrl'], undefined>;
    tokenStorage: Exclude<AuthProviderProps['tokenStorage'], undefined>;
    fetchFn: AuthProviderProps['fetchFn'];
}
