import type { OutboxCommand, OutboxCommandState } from '../types/index';

/**
 * Every state change an outbox command may make. A command is created as
 * `queued`; `completed` and `expired` are final.
 *
 * - queued     → syncing (sent), expired (SOS past its deadline),
 *                failed (out of automatic attempts), unresolved (attachment
 *                corrected after an earlier attempt may have reached the server)
 * - syncing    → completed, failed, conflict, unresolved, expired, or back to
 *                queued (retry backoff, or recovery after an interrupted send)
 * - failed     → queued (retry), unresolved (attachment corrected)
 * - unresolved → queued (retry or ping resend)
 * - conflict   → syncing (retry against the server's version),
 *                unresolved (attachment corrected)
 *
 * The SQLite repository changes state only with conditional statements
 * (`WHERE state = 'queued'` / `'syncing'`) that follow this same table.
 */
export const OUTBOX_TRANSITIONS: Readonly<
    Record<OutboxCommandState, readonly OutboxCommandState[]>
> = {
    queued: ['syncing', 'expired', 'failed', 'unresolved'],
    syncing: [
        'completed',
        'failed',
        'conflict',
        'unresolved',
        'expired',
        'queued',
    ],
    failed: ['queued', 'unresolved'],
    unresolved: ['queued'],
    conflict: ['syncing', 'unresolved'],
    completed: [],
    expired: [],
};

export class InvalidOutboxTransitionError extends Error {
    public constructor(
        public readonly commandId: string,
        public readonly from: OutboxCommandState,
        public readonly to: OutboxCommandState,
    ) {
        super(
            `Outbox command "${commandId}" cannot move from ${from} to ${to}.`,
        );
        this.name = 'InvalidOutboxTransitionError';
    }
}

/** Staying in the same state is not a transition and is always allowed. */
export function canTransitionOutboxState(
    from: OutboxCommandState,
    to: OutboxCommandState,
): boolean {
    return from === to || OUTBOX_TRANSITIONS[from].includes(to);
}

/**
 * Moves a command to `to`, or throws without touching it when the table does
 * not allow the move.
 */
export function transitionOutboxState(
    command: OutboxCommand,
    to: OutboxCommandState,
): void {
    if (!canTransitionOutboxState(command.state, to)) {
        throw new InvalidOutboxTransitionError(command.id, command.state, to);
    }

    command.state = to;
}
