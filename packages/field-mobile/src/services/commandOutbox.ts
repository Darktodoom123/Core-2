import type { OutboxCommand } from '../types/index';
import type { FieldApiClient } from './apiClient';
import { durableAttachmentStorage } from './durableAttachmentStorage';
import { OutboxQueueProcessor } from './outbox/outboxQueueProcessor';
import { isVerifiedServerRejection } from './outbox/outboxShared';
import { transitionOutboxState } from './outboxStateMachine';

export {
    OutboxCommandError,
    defaultSosRetryWindowMs,
    createCommandId,
} from './outbox/outboxShared';
export type {
    OutboxListener,
    OutboxProcessResult,
    CommandOutboxOptions,
} from './outbox/outboxShared';

export class CommandOutboxManager extends OutboxQueueProcessor {
    public async resolveConflictAcceptServer(commandId: string): Promise<void> {
        const actorId = this.requireActor();
        const command = this.commands.get(commandId);

        if (command) {
            if (command.actorId !== actorId) {
                return;
            }

            // Apply identical command-specific safety and dependency rules as discardCommand.
            // Critical defects, signed submissions, and prerequisites cannot be silently discarded.
            this.assertCommandDiscardable(command);

            // Clean up unreferenced attachments safely across all retained commands
            const otherCommands = this.getCommands().filter(
                (c) => c.id !== commandId,
            );
            await this.cleanupCommandAttachments(command, otherCommands);
        }

        await this.repository.remove(actorId, commandId);

        if (this.activeActorId === actorId) {
            this.commands.delete(commandId);
            this.notify();
        }
    }

    public async resolveConflictWithNewVersion(
        commandId: string,
        newVersion: number,
        apiClient: FieldApiClient,
    ): Promise<OutboxCommand | null> {
        const actorId = this.requireActor();
        const conflicted = this.commands.get(commandId);

        if (!conflicted || conflicted.state !== 'conflict') {
            return null;
        }

        if (conflicted.actorId !== actorId) {
            return null;
        }

        // Require verified current server state
        if (!conflicted.error?.serverSnapshot) {
            throw new Error(
                'Cannot retry action without verified server state. Refresh assignments to reconcile.',
            );
        }

        if (typeof conflicted.error?.currentVersion !== 'number') {
            throw new Error(
                'Cannot retry action without verified current server version.',
            );
        }

        if (
            conflicted.expectedVersion !== null &&
            conflicted.expectedVersion !== undefined &&
            newVersion <= conflicted.expectedVersion
        ) {
            throw new Error(
                `New version (${newVersion}) must be greater than conflicted version (${conflicted.expectedVersion}).`,
            );
        }

        // Prevent blind version increments - newVersion must match the current server version
        if (newVersion !== conflicted.error.currentVersion) {
            throw new Error(
                `New version (${newVersion}) must match verified server version (${conflicted.error.currentVersion}).`,
            );
        }

        const serverStatus = conflicted.error.serverSnapshot.status?.value;

        if (serverStatus === 'cancelled') {
            throw new Error(
                'Cannot retry action: The job was cancelled on the server.',
            );
        }

        if (serverStatus === 'completed') {
            throw new Error(
                'Cannot retry action: The job is already completed on the server.',
            );
        }

        if (
            conflicted.error.serverSnapshot.my_assignment?.response_status ===
            'rejected'
        ) {
            throw new Error(
                'Cannot retry action: Assignment is no longer active on the server.',
            );
        }

        // Lock state immediately to prevent duplicate replacement creation from rapid double-taps
        const previousState = conflicted.state;
        transitionOutboxState(conflicted, 'syncing');

        try {
            const replacement = await this.enqueue(
                conflicted.type,
                conflicted.jobId,
                conflicted.assignmentId,
                conflicted.payload,
                newVersion,
                {
                    priority: conflicted.priority,
                    expiresAt: conflicted.expiresAt,
                },
            );
            await this.repository.remove(actorId, commandId);

            if (this.activeActorId === actorId) {
                this.commands.delete(commandId);
                this.notify();
                await this.retryCommand(replacement.id, apiClient);
            }

            return replacement;
        } catch (err) {
            transitionOutboxState(conflicted, previousState);

            throw err;
        }
    }

    public async correctCommandAttachment(
        commandId: string,
        oldAttachmentUri: string,
        newAttachmentUri: string,
        metadata?: { base64?: string; fileName?: string; fileSize?: number },
    ): Promise<OutboxCommand> {
        const actorId = this.requireActor();
        const command = this.commands.get(commandId);

        if (!command) {
            throw new Error(`Command "${commandId}" not found.`);
        }

        if (command.state === 'syncing') {
            throw new Error(
                'Cannot modify an action that is currently syncing.',
            );
        }

        if (command.state === 'completed') {
            throw new Error(
                'This command was already accepted by the server. No authorized attachment correction workflow is available from the mobile outbox.',
            );
        }

        if (command.state === 'expired') {
            throw new Error(
                'This action expired and can no longer be changed. Start a new one if it is still needed.',
            );
        }

        if (oldAttachmentUri === newAttachmentUri) {
            return command;
        }

        // A changed attachment is a changed request. If the original request
        // may have reached the server, keep the original payload and identity
        // intact until a server-side reconciliation result is available.
        if (command.attempts > 0 && !isVerifiedServerRejection(command)) {
            const oldAttachmentIsMissing =
                (oldAttachmentUri.startsWith('file://') ||
                    durableAttachmentStorage.isDurableUri(oldAttachmentUri)) &&
                !(await durableAttachmentStorage.attachmentExists(
                    oldAttachmentUri,
                ));
            const previousError = command.error;

            transitionOutboxState(command, 'unresolved');
            command.nextAttemptAt = null;
            command.error = {
                code: 'OUTCOME_UNRESOLVED',
                message:
                    'The original request may have reached central dispatch. Reconcile the original command before replacing or discarding attachment evidence.',
                retryable: false,
                status: previousError?.status,
                missingAttachmentUri:
                    previousError?.missingAttachmentUri ??
                    (oldAttachmentIsMissing ? oldAttachmentUri : undefined),
            };
            await this.persist(command);

            return command;
        }

        const updatedPayload = JSON.parse(
            JSON.stringify(command.payload),
        ) as Record<string, unknown>;

        let replaced = false;

        const applyAttachmentMetadata = (
            target: Record<string, unknown>,
            isReceipt = false,
        ) => {
            if (!metadata) {
                return;
            }

            if (metadata.base64 !== undefined) {
                target.base64 = metadata.base64;
            }

            if (metadata.fileName !== undefined) {
                if (isReceipt) {
                    target.name = metadata.fileName;

                    if ('file_name' in target) {
                        target.file_name = metadata.fileName;
                    }
                } else {
                    target.file_name = metadata.fileName;

                    if ('name' in target) {
                        target.name = metadata.fileName;
                    }
                }
            }

            if (metadata.fileSize !== undefined) {
                target.file_size = metadata.fileSize;
            }
        };

        if (Array.isArray(updatedPayload.photos)) {
            updatedPayload.photos = updatedPayload.photos.map(
                (item: unknown) => {
                    if (typeof item === 'string' && item === oldAttachmentUri) {
                        replaced = true;

                        return newAttachmentUri;
                    }

                    if (typeof item === 'object' && item !== null) {
                        const obj = { ...(item as Record<string, unknown>) };
                        let entryReplaced = false;

                        if (obj.uri === oldAttachmentUri) {
                            obj.uri = newAttachmentUri;
                            entryReplaced = true;
                        }

                        if (obj.file_path === oldAttachmentUri) {
                            obj.file_path = newAttachmentUri;
                            entryReplaced = true;
                        }

                        if (entryReplaced) {
                            applyAttachmentMetadata(obj);
                            replaced = true;
                        }

                        return obj;
                    }

                    return item;
                },
            );
        }

        if (Array.isArray(updatedPayload.attachments)) {
            updatedPayload.attachments = updatedPayload.attachments.map(
                (item: unknown) => {
                    if (typeof item === 'string' && item === oldAttachmentUri) {
                        replaced = true;

                        return newAttachmentUri;
                    }

                    if (typeof item === 'object' && item !== null) {
                        const obj = { ...(item as Record<string, unknown>) };
                        let entryReplaced = false;

                        if (obj.uri === oldAttachmentUri) {
                            obj.uri = newAttachmentUri;
                            entryReplaced = true;
                        }

                        if (obj.file_path === oldAttachmentUri) {
                            obj.file_path = newAttachmentUri;
                            entryReplaced = true;
                        }

                        if (entryReplaced) {
                            applyAttachmentMetadata(obj);
                            replaced = true;
                        }

                        return obj;
                    }

                    return item;
                },
            );
        }

        if (updatedPayload.signature_image_path === oldAttachmentUri) {
            updatedPayload.signature_image_path = newAttachmentUri;
            replaced = true;
        }

        if (updatedPayload.signature === oldAttachmentUri) {
            updatedPayload.signature = newAttachmentUri;
            replaced = true;
        }

        if (updatedPayload.receipt === oldAttachmentUri) {
            updatedPayload.receipt = newAttachmentUri;
            replaced = true;
        } else if (
            typeof updatedPayload.receipt === 'object' &&
            updatedPayload.receipt !== null
        ) {
            const receiptObj = {
                ...(updatedPayload.receipt as Record<string, unknown>),
            };
            let receiptReplaced = false;

            if (receiptObj.uri === oldAttachmentUri) {
                receiptObj.uri = newAttachmentUri;
                receiptReplaced = true;
            }

            if (receiptObj.file_path === oldAttachmentUri) {
                receiptObj.file_path = newAttachmentUri;
                receiptReplaced = true;
            }

            if (receiptReplaced) {
                applyAttachmentMetadata(receiptObj, true);
                updatedPayload.receipt = receiptObj;
                replaced = true;
            }
        }

        if (!replaced) {
            throw new Error(
                `Attachment "${oldAttachmentUri}" was not found in command payload.`,
            );
        }

        const replacement = await this.enqueue(
            command.type,
            command.jobId,
            command.assignmentId,
            updatedPayload,
            command.expectedVersion,
            {
                priority: command.priority,
                expiresAt: command.expiresAt,
            },
        );

        const otherCommands = this.getCommands().filter(
            (c) => c.id !== commandId && c.id !== replacement.id,
        );

        if (
            durableAttachmentStorage.isDurableUri(oldAttachmentUri) ||
            oldAttachmentUri.startsWith('file://')
        ) {
            await durableAttachmentStorage.deleteAttachment(
                oldAttachmentUri,
                otherCommands,
                commandId,
            );
        }

        await this.repository.remove(actorId, commandId);

        if (this.activeActorId === actorId) {
            this.commands.delete(commandId);
            this.notify();
        }

        return replacement;
    }

    /**
     * Withdraws an SOS that has not left the phone, only within the short
     * cancel window after sending. An alert already syncing or older than the
     * window cannot be withdrawn here; it is cancelled on the server instead.
     */
    public async withdrawQueuedSos(
        commandId: string,
        windowMs: number,
    ): Promise<boolean> {
        const command = this.commands.get(commandId);
        const age = command
            ? this.now().getTime() - Date.parse(command.createdAt)
            : Infinity;

        if (
            !command ||
            command.type !== 'activate_sos' ||
            (command.state !== 'queued' && command.state !== 'failed') ||
            !(age <= windowMs)
        ) {
            return false;
        }

        const actorId = this.requireActor();
        await this.repository.remove(actorId, commandId);

        if (this.activeActorId === actorId) {
            this.commands.delete(commandId);
            this.notify();
        }

        return true;
    }

    public async discardCommand(
        commandId: string,
        options?: { forceUnresolved?: boolean },
    ): Promise<void> {
        const actorId = this.requireActor();
        const command = this.commands.get(commandId);

        if (command) {
            this.assertCommandDiscardable(command, options);

            // Clean up unreferenced attachments safely across all retained commands
            const otherCommands = this.getCommands().filter(
                (c) => c.id !== commandId,
            );
            await this.cleanupCommandAttachments(command, otherCommands);
        }

        await this.repository.remove(actorId, commandId);

        if (this.activeActorId === actorId) {
            this.commands.delete(commandId);
            this.notify();
        }
    }

    /**
     * Explicit acknowledgement & local removal for an unresolved command whose
     * local attachment evidence is already missing and cannot be replayed.
     */
    public async acknowledgeUnresolvedCommand(
        commandId: string,
    ): Promise<void> {
        return this.discardCommand(commandId, { forceUnresolved: true });
    }

    public async clearCompleted(): Promise<void> {
        const actorId = this.requireActor();

        for (const command of this.getCommands()) {
            if (command.state === 'completed') {
                await this.repository.remove(actorId, command.id);
                this.commands.delete(command.id);
            }
        }

        this.notify();
    }

    public async clearActiveActorCommands(): Promise<void> {
        const actorId = this.requireActor();
        await this.repository.clearActor(actorId);
        await durableAttachmentStorage.cleanupActorAttachments(actorId);

        if (this.activeActorId === actorId) {
            this.commands.clear();
            this.notify();
        }
    }
}
