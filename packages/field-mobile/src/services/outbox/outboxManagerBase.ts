import {
    ExpoPayloadHasher,
    MemoryOutboxRepository,
} from '../../storage/outboxRepository';
import type {
    OutboxRepository,
    PayloadHasher,
} from '../../storage/outboxRepository';
import type { OutboxCommand, OutboxCommandType } from '../../types/index';
import { durableAttachmentStorage } from '../durableAttachmentStorage';
import { isCommandDiscardable } from '../outboxProjection';
import { completedRetentionMs, defaultSosRetryWindowMs } from './outboxShared';
import type { CommandOutboxOptions, OutboxListener } from './outboxShared';

export class OutboxManagerBase {
    protected commands = new Map<string, OutboxCommand>();
    private listeners = new Set<OutboxListener>();
    private quietDepth = 0;
    private notifyPending = false;
    protected processingActors = new Set<number>();
    protected refreshAttemptedCommands = new Set<string>();
    protected activeActorId: number | null = null;
    private activationSequence = 0;
    protected lastCreatedAtMs = 0;
    protected lastSuccessfulSyncAt: string | null = null;
    protected readonly repository: OutboxRepository;
    private readonly hasher: PayloadHasher;
    protected readonly now: () => Date;
    protected readonly maxAutomaticAttempts: number;
    protected readonly baseRetryDelayMs: number;
    protected sosRetryWindowMs: number;

    constructor(options: CommandOutboxOptions = {}) {
        this.repository = options.repository ?? new MemoryOutboxRepository();
        this.hasher = options.hasher ?? new ExpoPayloadHasher();
        this.now = options.now ?? (() => new Date());
        this.maxAutomaticAttempts = options.maxAutomaticAttempts ?? 5;
        this.baseRetryDelayMs = options.baseRetryDelayMs ?? 1_000;
        this.sosRetryWindowMs =
            options.sosRetryWindowMs ?? defaultSosRetryWindowMs;
    }

    public setSosRetryWindowMs(milliseconds: number): void {
        if (Number.isFinite(milliseconds) && milliseconds >= 60_000) {
            this.sosRetryWindowMs = milliseconds;
        }
    }

    public subscribe(listener: OutboxListener): () => void {
        this.listeners.add(listener);
        listener(this.getCommands());

        return () => this.listeners.delete(listener);
    }

    protected notify(): void {
        if (this.quietDepth > 0) {
            this.notifyPending = true;

            return;
        }

        const list = this.getCommands();

        for (const listener of this.listeners) {
            listener(list);
        }
    }

    /**
     * Saves made inside `work` tell listeners once at the end instead of
     * once each; a batch of pings would otherwise re-render the app per ping.
     */
    protected async quietly<T>(work: () => Promise<T>): Promise<T> {
        this.quietDepth += 1;

        try {
            return await work();
        } finally {
            this.quietDepth -= 1;

            if (this.quietDepth === 0 && this.notifyPending) {
                this.notifyPending = false;
                this.notify();
            }
        }
    }

    public async activateActor(actorId: number): Promise<void> {
        const sequence = ++this.activationSequence;
        const now = this.now().toISOString();
        await this.repository.initialize();
        await this.repository.recoverInterrupted(actorId, now);
        await this.repository.clearCompletedBefore(
            actorId,
            new Date(this.now().getTime() - completedRetentionMs).toISOString(),
        );
        const restored = await this.repository.listForActor(actorId);

        if (sequence !== this.activationSequence) {
            return;
        }

        this.activeActorId = actorId;
        this.refreshAttemptedCommands = new Set(
            restored
                .filter((command) => command.error?.code === 'AUTH_BLOCKED')
                .map((command) => command.id),
        );
        this.commands = new Map(
            restored.map((command) => [command.id, command]),
        );
        this.lastCreatedAtMs = restored.reduce(
            (latest, command) =>
                Math.max(latest, Date.parse(command.createdAt) || 0),
            0,
        );
        this.notify();
    }

    public deactivateActor(): void {
        this.activationSequence += 1;
        this.activeActorId = null;
        this.lastCreatedAtMs = 0;
        this.commands.clear();
        this.refreshAttemptedCommands.clear();
        this.notify();
    }

    protected requireActor(): number {
        if (this.activeActorId === null) {
            throw new Error(
                'An authenticated actor is required for the outbox.',
            );
        }

        return this.activeActorId;
    }

    protected requireSameActor(actorId: number): void {
        if (this.activeActorId !== actorId) {
            throw new Error(
                'The authenticated actor changed while queueing the command.',
            );
        }
    }

    public getCommands(): OutboxCommand[] {
        return Array.from(this.commands.values()).sort(
            (a, b) =>
                new Date(a.createdAt).getTime() -
                    new Date(b.createdAt).getTime() || a.id.localeCompare(b.id),
        );
    }

    public getCommand(id: string): OutboxCommand | undefined {
        return this.commands.get(id);
    }

    public getCommandsForJob(jobId: number): OutboxCommand[] {
        return this.getCommands().filter((command) => command.jobId === jobId);
    }

    public getNextRetryAt(): string | null {
        return (
            this.getCommands()
                .filter(
                    (command) =>
                        command.state === 'queued' && command.nextAttemptAt,
                )
                .map((command) => command.nextAttemptAt!)
                .sort()[0] ?? null
        );
    }

    /** When the next SOS still waiting on this phone runs out of time. */
    public getNextSosExpiryAt(): string | null {
        return (
            this.getCommands()
                .filter(
                    (command) =>
                        command.type === 'activate_sos' &&
                        command.state === 'queued' &&
                        command.expiresAt,
                )
                .map((command) => command.expiresAt!)
                .sort()[0] ?? null
        );
    }

    public getLastSuccessfulSyncAt(): string | null {
        return this.lastSuccessfulSyncAt;
    }

    protected async payloadHash(
        type: OutboxCommandType,
        jobId: number | null | undefined,
        assignmentId: number | null | undefined,
        payload: Record<string, unknown>,
        expectedVersion?: number | null,
    ): Promise<string> {
        return this.hasher.hash({
            type,
            jobId: jobId ?? null,
            assignmentId: assignmentId ?? null,
            payload,
            expectedVersion: expectedVersion ?? null,
        });
    }

    protected async persist(command: OutboxCommand): Promise<void> {
        command.updatedAt = this.now().toISOString();
        await this.repository.save(command);

        if (this.activeActorId === command.actorId) {
            this.commands.set(command.id, command);
            this.notify();
        }
    }

    /**
     * Pulls in what another instance on the same store (the screen or the
     * background task) saved or changed. Only adds and updates: a command is
     * replaced when the stored copy is newer, never dropped.
     *
     * @returns the ids present in the store
     */
    protected async mergeFromStore(): Promise<Set<string>> {
        const actorId = this.activeActorId;

        if (actorId === null) {
            return new Set();
        }

        const stored = await this.repository.listForActor(actorId);

        if (this.activeActorId !== actorId) {
            return new Set();
        }

        let changed = false;

        for (const row of stored) {
            const local = this.commands.get(row.id);

            if (!local || row.updatedAt > local.updatedAt) {
                this.commands.set(row.id, row);
                changed = true;
            }
        }

        if (changed) {
            this.notify();
        }

        return new Set(stored.map((row) => row.id));
    }

    public async refreshFromStore(): Promise<void> {
        await this.mergeFromStore();
    }

    /**
     * Takes each command in the batch for sending. A command someone else
     * already took, sent or deleted is left alone, and forgotten here if it
     * is gone from the store.
     */
    protected async claimBatch(
        actorId: number,
        batch: OutboxCommand[],
    ): Promise<OutboxCommand[]> {
        const claimed: OutboxCommand[] = [];
        const lost: OutboxCommand[] = [];

        for (const command of batch) {
            const won = await this.repository.claimForSending(
                actorId,
                command.id,
                this.now().toISOString(),
            );

            (won ? claimed : lost).push(command);
        }

        if (lost.length > 0) {
            const stored = await this.mergeFromStore();
            const gone = lost.filter((command) => !stored.has(command.id));

            gone.forEach((command) => this.commands.delete(command.id));

            if (gone.length > 0) {
                this.notify();
            }
        }

        return claimed;
    }

    protected assertCommandDiscardable(
        command: OutboxCommand,
        options?: { forceUnresolved?: boolean },
    ): void {
        const check = isCommandDiscardable(command, this.getCommands(), {
            allowCompleted: true,
            forceUnresolved: options?.forceUnresolved,
            variant: 'manager',
        });

        if (!check.canDiscard) {
            throw new Error(check.reason ?? 'This action cannot be discarded.');
        }
    }

    protected async cleanupCommandAttachments(
        command: OutboxCommand,
        otherCommands: OutboxCommand[],
    ): Promise<void> {
        const urisToDelete = durableAttachmentStorage.extractAttachmentUris(
            command.payload,
        );

        for (const uri of urisToDelete) {
            if (
                durableAttachmentStorage.isDurableUri(uri) ||
                uri.startsWith('file://')
            ) {
                await durableAttachmentStorage.deleteAttachment(
                    uri,
                    otherCommands,
                    command.id,
                );
            }
        }
    }
}
