import type { FuelDraft } from '../../storage/fuelDraftStore';
import type { CreateFuelPayload } from '../../types/fuel';
import type { OutboxCommand } from '../../types/index';
import type {
    FailedFuelCommand,
    QueuedFuelRequest,
} from './fuel-management-types';

export function isActionableOutboxState(
    state: OutboxCommand['state'] | undefined,
) {
    return (
        state === 'failed' ||
        state === 'conflict' ||
        state === 'unresolved' ||
        state === 'expired'
    );
}

export const FUEL_COMMAND_TYPES = new Set<OutboxCommand['type']>([
    'submit_fuel_request',
    'record_fuel_log',
    'withdraw_fuel_request',
]);

export const DEVICE_QUEUE_NOTICE_MARKER = 'on this device';

export function hasDraftContent(draft: FuelDraft): boolean {
    return Boolean(draft.quantity || draft.purpose || draft.pending);
}

export function queuedFromCommands(
    commands: OutboxCommand[],
): QueuedFuelRequest[] {
    return commands
        .filter(
            (command) =>
                command.type === 'submit_fuel_request' &&
                command.state !== 'completed',
        )
        .map((command) => ({
            commandId: command.id,
            state: command.state,
            payload: command.payload as unknown as CreateFuelPayload,
            error: command.error?.message ?? null,
            createdAt: command.createdAt,
        }));
}

export function pendingIdsFor(
    commands: OutboxCommand[],
    type: OutboxCommand['type'],
): number[] {
    return commands
        .filter(
            (command) =>
                command.type === type &&
                command.state !== 'completed' &&
                !isActionableOutboxState(command.state),
        )
        .map((command) => Number(command.payload.fuel_request_id))
        .filter((id) => Number.isFinite(id));
}

export function failedCommandsByRequestId(
    commands: OutboxCommand[],
    type: OutboxCommand['type'],
): Record<number, FailedFuelCommand> {
    const result: Record<number, FailedFuelCommand> = {};

    for (const command of commands) {
        if (command.type !== type || !isActionableOutboxState(command.state)) {
            continue;
        }

        const id = Number(command.payload.fuel_request_id);

        if (!Number.isFinite(id)) {
            continue;
        }

        result[id] = {
            commandId: command.id,
            state: command.state,
            error: command.error?.message ?? null,
        };
    }

    return result;
}
