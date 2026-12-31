import type {
    OutboxCommand,
    SosDeliveryState,
    SosIncident,
} from '../types/index';

/** The incident clock has whole seconds; the phone keeps milliseconds. */
const SAME_PRESS_TOLERANCE_MS = 1_000;

export interface SosDeliveryContext {
    activeIncident: SosIncident | null;
    /** The open incident went away on the server and Done is not tapped yet. */
    isResolvedPendingAck: boolean;
    isActivating: boolean;
    latestCommand: OutboxCommand | undefined;
    /** The finished or dismissed alert that no longer shows on the sheet. */
    clearedCommandId: string | null;
    isOnline: boolean | null;
}

export interface SosRepeatPress {
    pressedAt: string;
    state: 'saved' | 'sending' | 'sent' | 'unconfirmed';
}

export function isSosIncidentOpen(
    incident: SosIncident | null | undefined,
): incident is SosIncident {
    return (
        incident != null &&
        incident.status !== 'resolved' &&
        incident.status !== 'cancelled'
    );
}

/** An alert that is still on its way from this phone. */
export function isSosOnItsWay(command: OutboxCommand): boolean {
    return (
        command.type === 'activate_sos' &&
        (command.state === 'queued' || command.state === 'syncing')
    );
}

export function findLatestSosCommand(
    commands: readonly OutboxCommand[],
): OutboxCommand | undefined {
    return commands
        .filter((command) => command.type === 'activate_sos')
        .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt),
        )[0];
}

function commandDeliveryState(
    command: OutboxCommand | undefined,
    clearedCommandId: string | null,
    isOnline: boolean | null,
): SosDeliveryState {
    if (!command) {
        return 'preparing';
    }

    if (command.state === 'expired' || command.error?.code === 'SOS_EXPIRED') {
        return 'expired';
    }

    // Nobody knows whether these reached the server, so the sheet must not
    // look as if nothing was ever sent.
    if (command.state === 'unresolved' || command.state === 'conflict') {
        return 'unresolved';
    }

    if (
        clearedCommandId === command.id &&
        (command.state === 'completed' || command.state === 'failed')
    ) {
        return 'preparing';
    }

    if (command.state === 'completed') {
        return 'delivered';
    }

    const isRetrying = command.error?.code === 'NETWORK_RETRY_SCHEDULED';

    if (command.state === 'failed' && !isRetrying) {
        return 'failed';
    }

    if (isOnline === false) {
        return 'not_delivered_offline';
    }

    return isRetrying ? 'retrying' : 'sending';
}

/** What the SOS sheet says about the operator's newest alert. */
export function deriveSosDeliveryState({
    activeIncident,
    isResolvedPendingAck,
    isActivating,
    latestCommand,
    clearedCommandId,
    isOnline,
}: SosDeliveryContext): SosDeliveryState {
    if (activeIncident) {
        return activeIncident.delivery_state;
    }

    if (isResolvedPendingAck) {
        return 'resolved';
    }

    return isActivating
        ? 'sending'
        : commandDeliveryState(latestCommand, clearedCommandId, isOnline);
}

/**
 * Where the newest press stands when it came after the one that opened the
 * incident; null when the operator has not pressed again.
 */
export function deriveSosRepeatPress(
    activeIncident: SosIncident | null,
    latestCommand: OutboxCommand | undefined,
    isOnline: boolean | null,
): SosRepeatPress | null {
    if (!isSosIncidentOpen(activeIncident) || !latestCommand) {
        return null;
    }

    const pressedAt = latestCommand.payload.device_activated_at;

    if (typeof pressedAt !== 'string') {
        return null;
    }

    const isLaterPress =
        Date.parse(pressedAt) - Date.parse(activeIncident.device_activated_at) >
        SAME_PRESS_TOLERANCE_MS;

    if (!isLaterPress) {
        return null;
    }

    if (latestCommand.state === 'completed') {
        return { pressedAt, state: 'sent' };
    }

    if (isSosOnItsWay(latestCommand)) {
        return { pressedAt, state: isOnline === false ? 'saved' : 'sending' };
    }

    return { pressedAt, state: 'unconfirmed' };
}
