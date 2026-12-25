import type {
    CommandErrorDetails,
    OutboxCommandState,
    OutboxCommandType,
} from '../types/index';

export type SyncPillTone =
    'online' | 'offline' | 'checking' | 'attention' | 'failed' | 'syncing';

export interface OutboxItemDisplay {
    id: string;
    type: OutboxCommandType;
    title: string;
    subtitle: string;
    reference: string;
    state: OutboxCommandState;
    stateLabel: string;
    stateTone:
        | 'queued'
        | 'syncing'
        | 'failed'
        | 'conflict'
        | 'completed'
        | 'expired'
        | 'unresolved';
    explanation: string;
    stage?: string | null;
    attempts: number;
    retryable: boolean;
    canDiscard: boolean;
    discardBlockReason?: string;
    canAcknowledgeUnresolved?: boolean;
    hasDependentWarning?: boolean;
    isUncertainOutcome: boolean;
    isQuarantined: boolean;
    isConflict: boolean;
    canRetryWithVersion: boolean;
    serverReference?: string;
    serverStatusLabel?: string;
    isCancelledOnServer: boolean;
    isCompletedOnServer: boolean;
    isMissingAttachments: boolean;
    missingAttachmentUri?: string;
    isAuthenticationRequired: boolean;
    isAuthorizationDenied: boolean;
    isValidationFailed: boolean;
    isEmergency: boolean;
    isTelemetry: boolean;
    attachmentCount: number;
    currentVersion?: number;
    createdAt: string;
    formattedCreatedAt: string;
    lastAttemptAt?: string | null;
    formattedLastAttempt?: string | null;
    nextAttemptAt?: string | null;
    nextRetryDelaySeconds?: number | null;
    completedAt?: string | null;
    formattedCompletedAt?: string | null;
    rawError?: CommandErrorDetails | null;
}

export interface TelemetryGroupSummary {
    count: number;
    oldestTimestamp: string;
    latestTimestamp: string;
    state: 'queued' | 'syncing' | 'failed';
    samplePings: OutboxItemDisplay[];
    /** Why the pings are waiting, in words the operator can act on. */
    detail: string;
}

export interface OutboxProjection {
    isOnline: boolean | null;
    isAuthenticated: boolean;
    isProcessing: boolean;
    lastSuccessfulSyncAt?: string | null;
    headerPill: {
        label: string;
        message: string;
        tone: SyncPillTone;
        accessibilityLabel: string;
        /**
         * Whether home should show the pill. Only when the operator has
         * something to know: offline, signed out, actions waiting or
         * failing. "Synced" and background pings stay in Settings.
         */
        showOnHome: boolean;
    };
    counts: {
        total: number;
        waiting: number; // Queued user actions (excluding telemetry)
        submitting: number; // Syncing user actions
        attention: number; // Failed, conflict, or expired
        completed: number; // Recently completed
        telemetry: number; // Queued/syncing location share samples
        totalActive: number; // Non-completed user actions needing transfer
    };
    sections: {
        attention: OutboxItemDisplay[];
        active: OutboxItemDisplay[];
        telemetry: TelemetryGroupSummary | null;
        recentCompleted: OutboxItemDisplay[];
    };
    canSyncNow: boolean;
    syncGuidance: string;
}
