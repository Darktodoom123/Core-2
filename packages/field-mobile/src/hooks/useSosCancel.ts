import { useCallback, useEffect, useRef } from 'react';
import { SOS_CANCEL_WINDOW_MS } from '../components/sos/sos-cancel-window';
import type { FieldApiClient } from '../services/apiClient';
import type { CommandOutboxManager } from '../services/commandOutbox';
import { createCommandId } from '../services/commandOutbox';
import type { SosIncident } from '../types';

export const SOS_FALSE_ALARM_REASON =
    'False alarm: cancelled by the operator within 5 seconds of sending.';
// Slack for the gap between the hold completing and the command being saved.
const WITHDRAW_SLACK_MS = 2_000;

export interface SosCancelDeps {
    apiClient: FieldApiClient;
    commandOutbox: CommandOutboxManager;
    activeIncident: SosIncident | null;
    onIncident: (incident: SosIncident) => void;
    onError: (error: unknown, message: string) => void | Promise<void>;
}

const isCancellable = (incident: SosIncident | null): incident is SosIncident =>
    incident !== null &&
    (incident.status === 'active' || incident.status === 'escalated');

/**
 * Calls off a false alarm during the cancel window. An alert still on the
 * phone is withdrawn from the outbox; one the server has is cancelled there;
 * one in flight is cancelled as soon as the server returns it.
 */
export function useSosCancel({
    apiClient,
    commandOutbox,
    activeIncident,
    onIncident,
    onError,
}: SosCancelDeps): () => Promise<void> {
    const pendingRef = useRef(false);

    const cancelOnServer = useCallback(
        async (incident: SosIncident) => {
            try {
                onIncident(
                    await apiClient.cancelSosIncident(
                        incident.id,
                        SOS_FALSE_ALARM_REASON,
                        await createCommandId(),
                    ),
                );
            } catch (error: unknown) {
                await onError(
                    error,
                    'The alert could not be cancelled and is still active. Tell your manager it was a false alarm.',
                );
            }
        },
        [apiClient, onError, onIncident],
    );

    useEffect(() => {
        if (pendingRef.current && isCancellable(activeIncident)) {
            pendingRef.current = false;
            void cancelOnServer(activeIncident);
        }
    }, [activeIncident, cancelOnServer]);

    return useCallback(async () => {
        if (isCancellable(activeIncident)) {
            await cancelOnServer(activeIncident);

            return;
        }

        const latestSosCommand = commandOutbox
            .getCommands()
            .filter((command) => command.type === 'activate_sos')
            .sort((left, right) =>
                right.createdAt.localeCompare(left.createdAt),
            )[0];

        if (
            latestSosCommand &&
            (await commandOutbox.withdrawQueuedSos(
                latestSosCommand.id,
                SOS_CANCEL_WINDOW_MS + WITHDRAW_SLACK_MS,
            ))
        ) {
            return;
        }

        pendingRef.current = true;
    }, [activeIncident, cancelOnServer, commandOutbox]);
}
