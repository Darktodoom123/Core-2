import type { LoginChallengeResult } from '../services/apiClient';
import type { User } from '../types/index';
import type { AuthStatus } from './AuthContext';

export type AuthMachineState =
    | { phase: 'uninitialized'; error: string | null }
    | { phase: 'bootstrapping'; token: string | null; error: string | null }
    | {
          phase: 'authenticated';
          user: User;
          token: string;
          isOffline: boolean;
          error: string | null;
      }
    | {
          phase: 'challenging';
          challengeData: LoginChallengeResult;
          error: string | null;
      }
    | {
          phase: 'unauthenticated';
          hasPendingRevocation: boolean;
          error: string | null;
      }
    | {
          phase: 'suspended';
          error: string | null;
      };

export type AuthMachineAction =
    | { type: 'START_BOOTSTRAP'; token: string | null }
    | { type: 'SET_BOOTSTRAP_TOKEN'; token: string }
    | {
          type: 'AUTHENTICATED';
          user: User;
          token: string;
          isOffline: boolean;
      }
    | { type: 'TOKEN_REFRESHED'; token: string }
    | { type: 'CHALLENGE_STARTED'; challengeData: LoginChallengeResult }
    | {
          type: 'CHALLENGE_RESENT';
          challenge_id: string;
          expires_in_seconds: number;
          cooldown_seconds?: number;
      }
    | { type: 'CHALLENGE_CANCELLED' }
    | {
          type: 'UNAUTHENTICATED';
          hasPendingRevocation?: boolean;
          error?: string | null;
      }
    | { type: 'SUSPENDED'; error: string | null }
    | { type: 'SET_ERROR'; error: string | null }
    | { type: 'CLEAR_ERROR' };

export const initialAuthMachineState: AuthMachineState = {
    phase: 'uninitialized',
    error: null,
};

export function authMachineReducer(
    state: AuthMachineState,
    action: AuthMachineAction,
): AuthMachineState {
    switch (action.type) {
        case 'START_BOOTSTRAP':
            return {
                phase: 'bootstrapping',
                token: action.token,
                error: null,
            };

        case 'SET_BOOTSTRAP_TOKEN':
            if (state.phase === 'bootstrapping') {
                return { ...state, token: action.token };
            }

            return state;

        case 'AUTHENTICATED':
            return {
                phase: 'authenticated',
                user: action.user,
                token: action.token,
                isOffline: action.isOffline,
                error: null,
            };

        case 'TOKEN_REFRESHED':
            if (state.phase === 'authenticated') {
                return { ...state, token: action.token };
            }

            if (state.phase === 'bootstrapping') {
                return { ...state, token: action.token };
            }

            return state;

        case 'CHALLENGE_STARTED':
            return {
                phase: 'challenging',
                challengeData: action.challengeData,
                error: null,
            };

        case 'CHALLENGE_RESENT':
            if (state.phase !== 'challenging') {
                return state;
            }

            return {
                ...state,
                error: null,
                challengeData: {
                    ...state.challengeData,
                    challenge_id: action.challenge_id,
                    expires_in_seconds: action.expires_in_seconds,
                    cooldown_seconds:
                        action.cooldown_seconds ??
                        state.challengeData.cooldown_seconds,
                },
            };

        case 'CHALLENGE_CANCELLED':
            if (state.phase !== 'challenging') {
                return state;
            }

            return {
                phase: 'unauthenticated',
                hasPendingRevocation: false,
                error: null,
            };

        case 'UNAUTHENTICATED':
            return {
                phase: 'unauthenticated',
                hasPendingRevocation: action.hasPendingRevocation ?? false,
                error: action.error ?? null,
            };

        case 'SUSPENDED':
            return {
                phase: 'suspended',
                error: action.error,
            };

        case 'SET_ERROR':
            return {
                ...state,
                error: action.error,
            };

        case 'CLEAR_ERROR':
            return {
                ...state,
                error: null,
            };
    }
}

export function projectAuthMachineState(state: AuthMachineState): {
    user: User | null;
    token: string | null;
    status: AuthStatus;
    error: string | null;
    isInitializing: boolean;
    hasPendingRevocation: boolean;
    isChallenging: boolean;
    challengeData: LoginChallengeResult | null;
    isOffline: boolean;
} {
    switch (state.phase) {
        case 'uninitialized':
            return {
                user: null,
                token: null,
                status: 'uninitialized',
                error: state.error,
                isInitializing: true,
                hasPendingRevocation: false,
                isChallenging: false,
                challengeData: null,
                isOffline: false,
            };

        case 'bootstrapping':
            return {
                user: null,
                token: state.token,
                status: 'bootstrapping',
                error: state.error,
                isInitializing: true,
                hasPendingRevocation: false,
                isChallenging: false,
                challengeData: null,
                isOffline: false,
            };

        case 'authenticated':
            return {
                user: state.user,
                token: state.token,
                status: 'authenticated',
                error: state.error,
                isInitializing: false,
                hasPendingRevocation: false,
                isChallenging: false,
                challengeData: null,
                isOffline: state.isOffline,
            };

        case 'challenging':
            return {
                user: null,
                token: null,
                status: 'unauthenticated',
                error: state.error,
                isInitializing: false,
                hasPendingRevocation: false,
                isChallenging: true,
                challengeData: state.challengeData,
                isOffline: false,
            };

        case 'unauthenticated':
            return {
                user: null,
                token: null,
                status: 'unauthenticated',
                error: state.error,
                isInitializing: false,
                hasPendingRevocation: state.hasPendingRevocation,
                isChallenging: false,
                challengeData: null,
                isOffline: false,
            };

        case 'suspended':
            return {
                user: null,
                token: null,
                status: 'suspended',
                error: state.error,
                isInitializing: false,
                hasPendingRevocation: false,
                isChallenging: false,
                challengeData: null,
                isOffline: false,
            };
    }
}
