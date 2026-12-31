import type { OutboxCommand } from '../types/index';
import {
    isCommandDiscardable,
    isServerOutcomeUncertain,
} from './outboxProjection.discard';
import {
    describeTelemetry,
    formatDateTimeShort,
    formatTimeShort,
    getHumanReadableActionType,
} from './outboxProjection.helpers';
import type {
    OutboxItemDisplay,
    OutboxProjection,
    SyncPillTone,
    TelemetryGroupSummary,
} from './outboxProjection.types';
export type {
    SyncPillTone,
    OutboxItemDisplay,
    TelemetryGroupSummary,
    OutboxProjection,
} from './outboxProjection.types';
export {
    describeTelemetry,
    formatTimeShort,
    formatDateTimeShort,
    getHumanReadableActionType,
    isCommandRetryable,
} from './outboxProjection.helpers';
export {
    isCommandDiscardable,
    isServerOutcomeUncertain,
} from './outboxProjection.discard';

export function projectCommandToDisplay(
    cmd: OutboxCommand,
    isOnline: boolean | null,
    now = Date.now(),
    allCommands?: OutboxCommand[],
): OutboxItemDisplay {
    const meta = getHumanReadableActionType(cmd);
    const errorCode = cmd.error?.code;
    const isQuarantined =
        cmd.type === 'release_maintenance_work_order' ||
        errorCode === 'LEGACY_RELEASE_DISALLOWED' ||
        errorCode === 'MALFORMED_COMMAND' ||
        errorCode === 'UNKNOWN_COMMAND_TYPE' ||
        errorCode === 'QUARANTINED';
    const isConflict =
        cmd.state === 'conflict' || errorCode === 'stale_version';
    const isUnresolved =
        cmd.state === 'unresolved' || errorCode === 'OUTCOME_UNRESOLVED';
    const isMissingAttachments = errorCode === 'MISSING_ATTACHMENTS';
    const missingAttachmentUri = cmd.error?.missingAttachmentUri;
    const isAuthenticationRequired =
        errorCode === 'AUTHENTICATION_REQUIRED' || errorCode === 'AUTH_BLOCKED';
    const isAuthorizationDenied = errorCode === 'AUTHORIZATION_DENIED';
    const isValidationFailed =
        // The server sends this code in lower case.
        errorCode?.toUpperCase() === 'VALIDATION_FAILED' ||
        errorCode === 'UNPROCESSABLE_ENTITY';

    const serverSnapshot = cmd.error?.serverSnapshot;
    const isCancelledOnServer = serverSnapshot?.status?.value === 'cancelled';
    const isCompletedOnServer = serverSnapshot?.status?.value === 'completed';
    const canRetryWithVersion =
        isConflict &&
        !isCancelledOnServer &&
        !isCompletedOnServer &&
        typeof cmd.error?.currentVersion === 'number' &&
        cmd.error.currentVersion > (cmd.expectedVersion ?? 0);
    const serverReference = serverSnapshot?.reference;
    const serverStatusLabel = serverSnapshot?.status?.label;

    const discardCheck = isCommandDiscardable(cmd, allCommands);
    const canDiscard = discardCheck.canDiscard;
    const discardBlockReason = discardCheck.reason;
    const canAcknowledgeUnresolved =
        cmd.state === 'unresolved' && Boolean(cmd.error?.missingAttachmentUri);
    const hasDependentWarning = Boolean(discardCheck.hasDependentWarning);
    const isUncertainOutcome = isServerOutcomeUncertain(cmd);

    let stateLabel = 'Waiting to sync';
    let stateTone: OutboxItemDisplay['stateTone'] = 'queued';
    let explanation = '';
    let retryable = false;

    if (cmd.state === 'completed') {
        stateLabel = 'Synced';
        stateTone = 'completed';
        explanation =
            'Acknowledged and safely stored on central dispatch server.';
        retryable = false;
    } else if (cmd.state === 'syncing') {
        stateLabel = cmd.stage
            ? cmd.stageMessage || 'Submitting to dispatch'
            : 'Syncing';
        stateTone = 'syncing';
        explanation =
            'Transferring action data to server. Taps disabled while in flight.';
        retryable = false;
    } else if (cmd.state === 'conflict' || isConflict) {
        stateLabel = 'Version conflict';
        stateTone = 'conflict';

        if (isCancelledOnServer) {
            explanation =
                'Job was cancelled on central dispatch server. This action cannot be retried.';
        } else if (isCompletedOnServer) {
            explanation =
                'Job was completed on central dispatch server. This action cannot be retried.';
        } else if (!canDiscard && discardBlockReason) {
            const nextAction =
                canRetryWithVersion &&
                typeof cmd.error?.currentVersion === 'number'
                    ? `Retry with server version v${cmd.error.currentVersion} to reconcile submitted evidence.`
                    : 'Evidence is preserved locally. Contact central dispatch to review and reconcile.';
            explanation = `${discardBlockReason} Required next action: ${nextAction}`;
        } else if (serverReference && serverStatusLabel) {
            explanation = `Central dispatch updated this job (${serverReference} — ${serverStatusLabel}). Review it before you go on.`;
        } else {
            explanation =
                'Server state was updated by another operator or dispatcher. Review and reconcile before proceeding.';
        }

        retryable = false;
    } else if (cmd.state === 'expired' || errorCode === 'SOS_EXPIRED') {
        stateLabel = 'Emergency alert expired';
        stateTone = 'expired';
        explanation =
            'SOS delivery timed out without server acknowledgement. Do NOT wait. If you still need help, send a new SOS and contact emergency dispatch or supervisor via radio or phone.';
        retryable = false;
    } else if (isUnresolved) {
        stateLabel = 'Outcome unresolved';
        stateTone = 'unresolved';
        explanation = meta.isEmergency
            ? 'This alert may not have arrived. Do NOT wait. If you still need help, send a new SOS and contact emergency dispatch or supervisor via radio or phone.'
            : cmd.error?.message ||
              'The original request may have reached central dispatch. Reconcile it before changing or discarding its evidence.';
        // Replaying the unchanged payload with the original command ID is the
        // only safe automatic action while the outcome is unresolved.
        retryable = !cmd.error?.missingAttachmentUri;
    } else if (cmd.state === 'failed') {
        stateTone = 'failed';

        if (isQuarantined) {
            stateLabel = 'Quarantined (cannot replay)';
            explanation =
                cmd.error?.message ||
                'Offline work order release commands are deprecated and cannot be replayed. An explicit online release is required.';
            retryable = false;
        } else if (isAuthenticationRequired) {
            stateLabel = 'Sign-in required';
            explanation =
                'Your session has expired. Sign in again under this account to resume syncing.';
            retryable = true;
        } else if (isAuthorizationDenied) {
            stateLabel = 'Unauthorized';
            explanation =
                'This account lacks permission to perform this action. Contact dispatch or discard.';
            retryable = false;
        } else if (
            isValidationFailed &&
            cmd.type === 'submit_equipment_inspection'
        ) {
            stateLabel = 'Inspection not accepted';
            explanation = `${
                cmd.error?.message || 'The server did not accept it.'
            } This inspection is saved only on this phone and does not clear the unit. Tell the Operations Manager so a new inspection can be recorded.`;
            retryable = false;
        } else if (isValidationFailed) {
            stateLabel = 'Submission rejected';
            explanation =
                cmd.error?.message ||
                'The server rejected the submitted form data. Please discard and re-enter valid details.';
            retryable = false;
        } else if (errorCode === 'MISSING_ATTACHMENTS') {
            stateLabel = 'Missing photo files';
            explanation =
                cmd.error?.message ||
                'Required photo attachment is missing from device storage. Please recapture or discard.';
            retryable = false;
        } else if (errorCode === 'RETRY_EXHAUSTED') {
            stateLabel = 'Retry limit reached';
            explanation = `Automatic retry limit reached (${cmd.attempts} attempts). Review connection and retry manually.`;
            retryable = true;
        } else {
            stateLabel = 'Failed';
            explanation =
                cmd.error?.message ||
                'The server rejected this action or the connection timed out.';
            retryable = cmd.error?.retryable === true;
        }
    } else {
        // state === 'queued'
        stateTone = 'queued';

        const nextTime = cmd.nextAttemptAt ? Date.parse(cmd.nextAttemptAt) : 0;
        const remainingMs = nextTime - now;

        if (meta.isEmergency) {
            stateLabel =
                isOnline === false
                    ? 'Offline — SOS unsent'
                    : 'SOS queued (unacknowledged)';
            explanation =
                'Distress signal NOT yet received or acknowledged by responders. If in immediate danger, use emergency voice radio or phone now.';
            retryable = isOnline !== false;
        } else if (errorCode === 'RATE_LIMITED' && remainingMs > 0) {
            stateLabel = `Retry scheduled in ${Math.ceil(remainingMs / 1000)}s`;
            explanation =
                'Server rate limit reached. Waiting for scheduled window before retrying.';
            retryable = false;
        } else if (remainingMs > 0) {
            stateLabel = `Retry in ${Math.ceil(remainingMs / 1000)}s`;
            explanation = `Connection unavailable on attempt ${cmd.attempts}. Scheduled retry in progress.`;
            retryable = false;
        } else if (isOnline === false) {
            stateLabel = 'Waiting for connection';
            stateTone = 'queued';
            explanation = 'Saved on this phone — sends when online';
            retryable = false;
        } else {
            stateLabel = 'Waiting to sync';
            explanation =
                'Saved on this phone and ready to send. It goes on the next sync.';
            retryable = true;
        }
    }

    let nextRetryDelaySeconds: number | null = null;

    if (cmd.nextAttemptAt) {
        const diffMs = Date.parse(cmd.nextAttemptAt) - now;

        if (diffMs > 0) {
            nextRetryDelaySeconds = Math.ceil(diffMs / 1000);
        }
    }

    return {
        id: cmd.id,
        type: cmd.type,
        title: meta.title,
        subtitle: meta.subtitle,
        reference: meta.reference,
        state: cmd.state,
        stateLabel,
        stateTone,
        explanation,
        stage: cmd.stageMessage || cmd.stage,
        attempts: cmd.attempts,
        retryable,
        canDiscard,
        discardBlockReason,
        canAcknowledgeUnresolved,
        hasDependentWarning,
        isUncertainOutcome,
        isQuarantined,
        isConflict,
        canRetryWithVersion,
        serverReference,
        serverStatusLabel,
        isCancelledOnServer,
        isCompletedOnServer,
        isMissingAttachments,
        missingAttachmentUri,
        isAuthenticationRequired,
        isAuthorizationDenied,
        isValidationFailed,
        isEmergency: meta.isEmergency,
        isTelemetry: meta.isTelemetry,
        attachmentCount: meta.attachmentCount,
        currentVersion: cmd.error?.currentVersion,
        createdAt: cmd.createdAt,
        formattedCreatedAt: formatDateTimeShort(cmd.createdAt),
        lastAttemptAt: cmd.lastAttemptAt,
        formattedLastAttempt: formatTimeShort(cmd.lastAttemptAt),
        nextAttemptAt: cmd.nextAttemptAt,
        nextRetryDelaySeconds,
        completedAt: cmd.completedAt,
        formattedCompletedAt: formatTimeShort(cmd.completedAt),
        rawError: cmd.error,
    };
}

export function projectOutbox(
    commands: OutboxCommand[],
    isOnline: boolean | null,
    isAuthenticated = true,
    now?: number,
    lastSuccessfulSyncAt?: string | null,
): OutboxProjection {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const displays = commands.map((c) =>
        projectCommandToDisplay(c, isOnline, currentNow, commands),
    );

    const attentionItems: OutboxItemDisplay[] = [];
    const activeItems: OutboxItemDisplay[] = [];
    const telemetryItems: OutboxItemDisplay[] = [];
    const completedItems: OutboxItemDisplay[] = [];

    for (const item of displays) {
        if (item.state === 'completed') {
            completedItems.push(item);
        } else if (item.isTelemetry) {
            // Background pings, even rejected ones, are not the operator's
            // to fix: they stay in the telemetry group, never in attention.
            telemetryItems.push(item);
        } else if (
            item.state === 'failed' ||
            item.state === 'conflict' ||
            item.state === 'expired' ||
            item.state === 'unresolved'
        ) {
            attentionItems.push(item);
        } else {
            activeItems.push(item);
        }
    }

    // Sort active items: emergency first, then oldest created
    activeItems.sort((a, b) => {
        const prioA = a.isEmergency ? 0 : 1;
        const prioB = b.isEmergency ? 0 : 1;

        if (prioA !== prioB) {
            return prioA - prioB;
        }

        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    });

    // Sort attention items: emergency first, then latest updated
    attentionItems.sort((a, b) => {
        const prioA = a.isEmergency ? 0 : 1;
        const prioB = b.isEmergency ? 0 : 1;

        if (prioA !== prioB) {
            return prioA - prioB;
        }

        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });

    // Sort completed items: latest completed first, bounded to 5 items
    completedItems.sort((a, b) => {
        const timeA = a.completedAt ? Date.parse(a.completedAt) : 0;
        const timeB = b.completedAt ? Date.parse(b.completedAt) : 0;

        return timeB - timeA;
    });
    const boundedCompleted = completedItems.slice(0, 5);

    // Group telemetry
    let telemetrySummary: TelemetryGroupSummary | null = null;

    if (telemetryItems.length > 0) {
        const oldest = telemetryItems[0]?.formattedCreatedAt || '';
        const latest =
            telemetryItems[telemetryItems.length - 1]?.formattedCreatedAt || '';
        const hasSyncing = telemetryItems.some((t) => t.state === 'syncing');
        const hasFailed = telemetryItems.some((t) => t.state === 'failed');
        const state = hasSyncing ? 'syncing' : hasFailed ? 'failed' : 'queued';

        telemetrySummary = {
            count: telemetryItems.length,
            oldestTimestamp: oldest,
            latestTimestamp: latest,
            state,
            samplePings: telemetryItems.slice(0, 3),
            detail: describeTelemetry(telemetryItems, isOnline),
        };
    }

    const waitingUserActions = activeItems.filter(
        (i) => i.state === 'queued',
    ).length;
    const submittingUserActions = activeItems.filter(
        (i) => i.state === 'syncing',
    ).length;
    const attentionCount = attentionItems.length;
    // Critical: the server rejected an action that cannot be retried, or an
    // SOS expired undelivered. Conflicts, unresolved outcomes, and retryable
    // failures stay at the warning-level 'attention' tone.
    const hasCriticalAttention = attentionItems.some(
        (item) =>
            item.state === 'expired' ||
            (item.state === 'failed' && !item.retryable),
    );
    const attentionTone: SyncPillTone = hasCriticalAttention
        ? 'failed'
        : 'attention';
    const completedCount = completedItems.length;
    const telemetryCount = telemetryItems.length;
    const totalActive =
        waitingUserActions + submittingUserActions + attentionCount;
    const isProcessing =
        submittingUserActions > 0 || telemetrySummary?.state === 'syncing';

    // Truthful header pill computation:
    // Priority 1: Attention required (failures, conflicts, expired)
    // Priority 2: Submitting / Syncing
    // Priority 3: Waiting to sync / Scheduled retry
    // Priority 4: All synced or Offline
    let pillLabel = 'Synced';
    let pillMessage = 'Just now';
    let pillTone: SyncPillTone = 'online';

    if (!isAuthenticated) {
        pillLabel =
            attentionCount > 0
                ? `${attentionCount} need${attentionCount === 1 ? 's' : ''} attention`
                : 'Sign in required';
        pillMessage = 'Session expired';
        pillTone = attentionTone;
    } else if (attentionCount > 0) {
        pillLabel = `${attentionCount} need${attentionCount === 1 ? 's' : ''} attention`;
        pillMessage = 'Tap to review';
        pillTone = attentionTone;
    } else if (submittingUserActions > 0) {
        const totalSubmittingAndWaiting =
            submittingUserActions + waitingUserActions;
        pillLabel =
            totalSubmittingAndWaiting > 1
                ? `Syncing 1 of ${totalSubmittingAndWaiting}`
                : 'Syncing action';
        pillMessage =
            activeItems.find((i) => i.state === 'syncing')?.stage ||
            'Submitting to dispatch';
        pillTone = 'syncing';
    } else if (waitingUserActions > 0) {
        if (isOnline === false) {
            pillLabel = `Offline (${waitingUserActions} waiting)`;
            pillMessage = 'Reconnect to sync';
            pillTone = 'offline';
        } else {
            pillLabel = `${waitingUserActions} waiting to sync`;
            pillMessage = 'Actions queued locally';
            pillTone = 'checking';
        }
    } else if (telemetryCount > 0) {
        if (isOnline === false) {
            pillLabel = 'Offline';
            pillMessage = `${telemetryCount} GPS ping${telemetryCount === 1 ? '' : 's'} saved`;
            pillTone = 'offline';
        } else {
            pillLabel = `${telemetryCount} GPS ping${telemetryCount === 1 ? '' : 's'} queued`;
            pillMessage = 'Background telemetry';
            pillTone = 'checking';
        }
    } else {
        // Zero active items
        if (isOnline === false) {
            pillLabel = 'Offline';
            pillMessage = 'Reconnect to sync';
            pillTone = 'offline';
        } else if (isOnline === null) {
            pillLabel = 'Checking connection';
            pillMessage = 'Checking…';
            pillTone = 'checking';
        } else if (lastSuccessfulSyncAt) {
            const syncTime = Date.parse(lastSuccessfulSyncAt);
            const diffMs = !Number.isNaN(syncTime)
                ? Math.max(0, currentNow - syncTime)
                : 0;

            if (diffMs < 60_000) {
                pillLabel = 'Synced';
                pillMessage = 'Just now';
            } else if (diffMs < 3_600_000) {
                const mins = Math.floor(diffMs / 60_000);
                pillLabel = 'Synced';
                pillMessage = `${mins}m ago`;
            } else {
                pillLabel = 'Synced';
                pillMessage = formatDateTimeShort(lastSuccessfulSyncAt);
            }

            pillTone = 'online';
        } else {
            pillLabel = 'Synced';
            pillMessage = 'Up to date';
            pillTone = 'online';
        }
    }

    const accessibilityLabel = `Sync status: ${pillLabel}, ${pillMessage}`;

    // Guidance text
    let syncGuidance = 'Actions sync automatically when there is a connection.';

    if (!isAuthenticated) {
        syncGuidance = 'Sign-in required to sync saved actions with dispatch.';
    } else if (attentionCount > 0) {
        const conflicts = attentionItems.filter((i) => i.isConflict).length;
        const unresolved = attentionItems.filter(
            (i) => i.state === 'unresolved',
        ).length;
        const failed = attentionItems.filter(
            (i) => !i.isConflict && i.state !== 'unresolved',
        ).length;
        const otherAttention = failed + unresolved;

        if (conflicts > 0 && otherAttention > 0) {
            if (unresolved === 0) {
                syncGuidance = `${conflicts} conflict${conflicts === 1 ? '' : 's'} and ${failed} failed action${failed === 1 ? '' : 's'} need attention.`;
            } else if (failed > 0) {
                syncGuidance = `${conflicts} conflict${conflicts === 1 ? '' : 's'}, ${failed} failed action${failed === 1 ? '' : 's'} and ${unresolved} unresolved outcome${unresolved === 1 ? '' : 's'} need attention.`;
            } else {
                syncGuidance = `${conflicts} conflict${conflicts === 1 ? '' : 's'} and ${unresolved} unresolved outcome${unresolved === 1 ? '' : 's'} need attention.`;
            }
        } else if (conflicts > 0) {
            syncGuidance = `${conflicts} saved action${conflicts === 1 ? ' needs' : 's need'} conflict review.`;
        } else if (unresolved > 0 && failed > 0) {
            syncGuidance = `${failed} failed action${failed === 1 ? '' : 's'} and ${unresolved} unresolved outcome${unresolved === 1 ? '' : 's'} need attention.`;
        } else if (unresolved > 0) {
            syncGuidance = `${unresolved} unresolved outcome${unresolved === 1 ? '' : 's'} need reconciliation before changing or discarding evidence.`;
        } else {
            syncGuidance = `${failed} saved action${failed === 1 ? '' : 's'} failed. Tap to review and retry.`;
        }
    } else if (submittingUserActions > 0) {
        syncGuidance = 'Saved actions are uploading to dispatch server now.';
    } else if (waitingUserActions > 0) {
        if (isOnline === false) {
            syncGuidance = `${waitingUserActions} action${waitingUserActions === 1 ? '' : 's'} saved on this phone. Reconnect to send.`;
        } else {
            syncGuidance = `${waitingUserActions} action${waitingUserActions === 1 ? '' : 's'} waiting to sync.`;
        }
    } else if (isOnline === false) {
        syncGuidance = 'Offline — actions are saved safely on this device.';
    }

    const canSyncNow =
        isOnline === true &&
        isAuthenticated &&
        !isProcessing &&
        (waitingUserActions > 0 || attentionItems.some((i) => i.retryable));

    return {
        isOnline,
        isAuthenticated,
        isProcessing,
        lastSuccessfulSyncAt: lastSuccessfulSyncAt ?? null,
        headerPill: {
            label: pillLabel,
            message: pillMessage,
            tone: pillTone,
            accessibilityLabel,
            showOnHome:
                !isAuthenticated ||
                attentionCount > 0 ||
                submittingUserActions > 0 ||
                waitingUserActions > 0 ||
                isOnline === false,
        },
        counts: {
            total: commands.length,
            waiting: waitingUserActions,
            submitting: submittingUserActions,
            attention: attentionCount,
            completed: completedCount,
            telemetry: telemetryCount,
            totalActive,
        },
        sections: {
            attention: attentionItems,
            active: activeItems,
            telemetry: telemetrySummary,
            recentCompleted: boundedCompleted,
        },
        canSyncNow,
        syncGuidance,
    };
}
