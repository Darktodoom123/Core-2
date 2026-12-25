import type { OutboxCommand } from '../types/index';
import { hasLaterDependent } from './outboxDependencies';
import {
    hasPermanentServerRejection,
    isCommandRetryable,
    isUnretryableConflict,
} from './outboxProjection.helpers';

export function isCommandDiscardable(
    command: OutboxCommand,
    allCommands?: OutboxCommand[],
    options?: {
        allowCompleted?: boolean;
        forceUnresolved?: boolean;
        variant?: 'manager' | 'display';
    },
): {
    canDiscard: boolean;
    reason?: string;
    hasDependentWarning?: boolean;
} {
    if (command.state === 'completed' && !options?.allowCompleted) {
        return {
            canDiscard: false,
            reason: 'Completed actions have already been synced to dispatch.',
        };
    }

    if (command.state === 'syncing') {
        return {
            canDiscard: false,
            reason:
                options?.variant === 'manager'
                    ? 'Cannot discard an action that is currently syncing.'
                    : 'Cannot discard an action while it is syncing.',
        };
    }

    if (command.state === 'unresolved') {
        if (
            options?.forceUnresolved &&
            Boolean(command.error?.missingAttachmentUri)
        ) {
            return { canDiscard: true };
        }

        return {
            canDiscard: false,
            reason: 'This action has an unresolved server outcome. Preserve its evidence until central dispatch reconciles the original command.',
        };
    }

    const isPermanentlyRejected = hasPermanentServerRejection(command);
    const isTerminalConflict = isUnretryableConflict(command);

    const isAuthBlocked =
        command.error?.code === 'AUTHENTICATION_REQUIRED' ||
        command.error?.code === 'AUTH_BLOCKED' ||
        command.error?.status === 401;

    if (
        command.type === 'activate_sos' &&
        !(
            command.state === 'expired' ||
            (command.state === 'failed' &&
                !isAuthBlocked &&
                !isCommandRetryable(command, { allowAuthRequired: true }))
        )
    ) {
        return {
            canDiscard: false,
            reason: 'Active emergency SOS cannot be discarded.',
        };
    }

    const payload = (command.payload || {}) as Record<string, unknown>;

    if (
        command.state !== 'completed' &&
        !isPermanentlyRejected &&
        !isTerminalConflict
    ) {
        // Safety DVIR inspection with critical defects / lockout cannot be discarded
        if (
            command.type === 'submit_dvir' &&
            (payload.has_defects === true ||
                payload.hasDefects === true ||
                payload.safety_status === 'unsafe' ||
                payload.status === 'unsafe' ||
                payload.defect_severity === 'critical' ||
                payload.has_critical_defects === true ||
                (Array.isArray(payload.defects) && payload.defects.length > 0))
        ) {
            return {
                canDiscard: false,
                reason:
                    options?.variant === 'manager'
                        ? 'Safety DVIR inspections reporting critical defects cannot be discarded locally.'
                        : 'Safety DVIR inspections reporting defects cannot be discarded locally.',
            };
        }

        // Failed equipment inspection cannot be discarded
        if (
            command.type === 'submit_equipment_inspection' &&
            (payload.result === 'failed' ||
                payload.status === 'failed' ||
                payload.passed === false ||
                payload.has_defects === true ||
                payload.hasDefects === true ||
                payload.defect_severity === 'critical' ||
                (Array.isArray(payload.defects) && payload.defects.length > 0))
        ) {
            return {
                canDiscard: false,
                reason: 'Equipment inspections with defects cannot be discarded locally.',
            };
        }

        // Maintenance work order cannot be discarded
        if (command.type === 'submit_maintenance_work_order') {
            return {
                canDiscard: false,
                reason: 'Maintenance work orders cannot be discarded locally.',
            };
        }

        // Signed customer handovers cannot be discarded
        if (
            command.type === 'submit_rental_handover' &&
            Boolean(
                payload.signee_name ||
                payload.signature_image_path ||
                payload.signature_base64 ||
                payload.signature,
            )
        ) {
            return {
                canDiscard: false,
                reason: 'Signed custody handovers cannot be discarded.',
            };
        }
    }

    // Check for later commands that still depend on this one
    if (command.state !== 'completed' && allCommands) {
        const hasDependent = hasLaterDependent(command, allCommands);

        if (hasDependent) {
            if (isPermanentlyRejected || isTerminalConflict) {
                return { canDiscard: true, hasDependentWarning: true };
            }

            return {
                canDiscard: false,
                reason: 'Cannot discard this action because subsequent dependent actions exist for this job.',
            };
        }
    }

    return { canDiscard: true };
}

export function isServerOutcomeUncertain(command: OutboxCommand): boolean {
    if (command.state === 'unresolved') {
        return true;
    }

    if (command.attempts <= 0) {
        return false;
    }

    if (command.state === 'completed') {
        return false;
    }

    const error = command.error;

    if (!error) {
        return false;
    }

    if (
        error.code === 'TIMEOUT' ||
        error.code === 'GATEWAY_TIMEOUT' ||
        error.code === 'NETWORK_ERROR' ||
        error.code === 'NETWORK_TIMEOUT' ||
        error.code === 'NETWORK_RETRY_SCHEDULED' ||
        error.code === 'OUTCOME_UNRESOLVED' ||
        error.code === 'UNKNOWN_ERROR'
    ) {
        return true;
    }

    if (error.code === 'SOS_DISABLED') {
        return false;
    }

    if (
        typeof error.status === 'number' &&
        [408, 502, 503, 504].includes(error.status)
    ) {
        return true;
    }

    if (typeof error.message === 'string') {
        const msg = error.message.toLowerCase();

        if (
            msg.includes('timeout') ||
            msg.includes('timed out') ||
            msg.includes('gateway') ||
            msg.includes('network request failed') ||
            msg.includes('econnreset') ||
            msg.includes('uncertain')
        ) {
            return true;
        }
    }

    return false;
}
