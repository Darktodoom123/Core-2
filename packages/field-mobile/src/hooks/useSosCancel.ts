import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { SOS_CANCEL_WINDOW_MS } from '../components/sos/sos-cancel-window';
import type { FieldApiClient } from '../services/apiClient';
import type { CommandOutboxManager } from '../services/commandOutbox';
import { createCommandId } from '../services/commandOutbox';
import type { OutboxCommand, SosIncident } from '../types';

export const SOS_FALSE_ALARM_REASON =
    'False alarm: cancelled by the operator within 5 seconds of sending.';
// Slack for the gap between the hold completing and the command being saved.
const WITHDRAW_SLACK_MS = 2_000;

export interface SosCancelDeps {
    apiClient: FieldApiClient;
    commandOutbox: CommandOutboxManager;
    activeIncident: SosIncident | null;
    /** The newest press when it only added to an alert that was already out. */
    repeatPressRef: RefObject<Promise<OutboxCommand | null> | null>;
    onIncident: (incident: SosIncident) => void;
    onError: (error: unknown, message: string) => void | Promise<void>;
}

const isCancellable = (incident: SosIncident | null): incident is SosIncident =>
    incident !== null &&
    (incident.status === 'active' || incident.status === 'escalated');

/**
 * Calls off a false alarm during the cancel window. An alert still on the
 * phone is withdrawn from the outbox; one the server has is cancelled there;
 * one in flight is cancelled as soon as the server returns it. A repeat press
 * can only be withdrawn from this phone: the alert it added to stays active.
 */
export function useSosCancel({
    apiClient,
    commandOutbox,
    activeIncident,
    repeatPressRef,
    onIncident,
    onError,
}: SosCancelDeps): () => Promise<void> {
    const pendingCommandIdRef = useRef<string | null>(null);
    const pendingSetAtRef = useRef<number>(0);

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
        const pendingId = pendingCommandIdRef.current;

        if (!pendingId) {
            return;
        }

        const elapsed = Date.now() - pendingSetAtRef.current;
        const commands = commandOutbox.getCommands();
        const trackedCommand =
            pendingId !== '__in_flight__'
                ? commands.find((cmd) => cmd.id === pendingId)
                : undefined;
        const hasNewerSos = commands.some(
            (cmd) =>
                cmd.type === 'activate_sos' &&
                cmd.id !== pendingId &&
                Date.parse(cmd.createdAt) > pendingSetAtRef.current,
        );

        if (
            elapsed > SOS_CANCEL_WINDOW_MS + WITHDRAW_SLACK_MS * 2 ||
            hasNewerSos ||
            (trackedCommand &&
                (trackedCommand.state === 'failed' ||
                    trackedCommand.state === 'expired' ||
                    trackedCommand.state === 'conflict'))
        ) {
            pendingCommandIdRef.current = null;

            return;
        }

        if (isCancellable(activeIncident)) {
            pendingCommandIdRef.current = null;
            void cancelOnServer(activeIncident);
        }
    }, [activeIncident, cancelOnServer, commandOutbox]);

    return useCallback(async () => {
        if (repeatPressRef.current) {
            const repeat = await repeatPressRef.current;
            pendingCommandIdRef.current = null;

            if (
                repeat &&
                (await commandOutbox.withdrawQueuedSos(
                    repeat.id,
                    SOS_CANCEL_WINDOW_MS + WITHDRAW_SLACK_MS,
                ))
            ) {
                return;
            }

            throw new Error(
                'The repeat press already left this phone; the alert is still active.',
            );
        }

        if (isCancellable(activeIncident)) {
            pendingCommandIdRef.current = null;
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
            pendingCommandIdRef.current = null;

            return;
        }

        if (
            !latestSosCommand ||
            latestSosCommand.state === 'queued' ||
            latestSosCommand.state === 'syncing' ||
            latestSosCommand.state === 'completed'
        ) {
            pendingCommandIdRef.current =
                latestSosCommand?.id ?? '__in_flight__';
            pendingSetAtRef.current = Date.now();
        } else {
            pendingCommandIdRef.current = null;
        }
    }, [activeIncident, cancelOnServer, commandOutbox, repeatPressRef]);
}
