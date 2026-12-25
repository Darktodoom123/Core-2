import type {
    CreateFuelPayload,
    FuelLogCommandPayload,
    WithdrawFuelPayload,
} from '../../types/fuel';
import type {
    ActivateSosIncidentPayload,
    JobReportCommandPayload,
    LocationSharePayload,
    OutboxCommand,
    OutboxCommandPriority,
    OutboxCommandType,
    HosCertifyCommandPayload,
    LinkUnitCommandPayload,
    ReleaseUnitCommandPayload,
    HosDutyStatusCommandPayload,
    HosStartCommandPayload,
    RentalHandoverCommandPayload,
    ReportDelayPayload,
} from '../../types/index';
import { OutboxManagerBase } from './outboxManagerBase';
import {
    OutboxCommandError,
    createCommandId,
    isActionableCommandState,
} from './outboxShared';

export class OutboxEnqueueLayer extends OutboxManagerBase {
    protected async enqueue(
        type: OutboxCommandType,
        jobId: number | null | undefined,
        assignmentId: number | null | undefined,
        payload: Record<string, unknown>,
        expectedVersion?: number | null,
        options?: {
            priority?: OutboxCommandPriority;
            expiresAt?: string | null;
            replaceCommandIds?: ReadonlySet<string>;
        },
    ): Promise<OutboxCommand> {
        const actorId = this.requireActor();
        const payloadHash = await this.payloadHash(
            type,
            jobId,
            assignmentId,
            payload,
            expectedVersion,
        );
        this.requireSameActor(actorId);
        const existing = this.getCommands().find(
            (command) =>
                command.type === type &&
                command.payloadHash === payloadHash &&
                command.state !== 'completed' &&
                !options?.replaceCommandIds?.has(command.id),
        );

        if (existing) {
            return existing;
        }

        const createdAtMs = Math.max(
            this.now().getTime(),
            this.lastCreatedAtMs + 1,
        );
        this.lastCreatedAtMs = createdAtMs;
        const now = new Date(createdAtMs).toISOString();
        const commandId = await createCommandId();
        this.requireSameActor(actorId);
        const command: OutboxCommand = {
            id: commandId,
            actorId,
            type,
            jobId: jobId ?? null,
            assignmentId: assignmentId ?? null,
            payload,
            payloadHash,
            expectedVersion: expectedVersion ?? null,
            priority: options?.priority ?? 'ordinary',
            expiresAt: options?.expiresAt ?? null,
            state: 'queued',
            createdAt: now,
            updatedAt: now,
            attempts: 0,
            lastAttemptAt: null,
            nextAttemptAt: null,
            completedAt: null,
        };

        await this.repository.save(command);

        if (this.activeActorId === actorId) {
            this.commands.set(command.id, command);
            this.notify();
        }

        return command;
    }

    public enqueueRespondAssignment(
        jobId: number,
        assignmentId: number,
        responseStatus: 'accepted' | 'rejected',
        reason: string | undefined,
        expectedVersion: number,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'respond_assignment',
            jobId,
            assignmentId,
            { response: responseStatus, reason },
            expectedVersion,
        );
    }

    public enqueueTransitionStatus(
        jobId: number,
        status: string,
        expectedVersion: number,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'transition_status',
            jobId,
            null,
            { status },
            expectedVersion,
        );
    }

    public enqueueShareLocation(
        payload: LocationSharePayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'share_location',
            payload.dispatch_job_id ?? null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public enqueueActivateSos(
        payload: ActivateSosIncidentPayload,
    ): Promise<OutboxCommand> {
        const activatedAt = Date.parse(payload.device_activated_at);
        const baseTime = Number.isNaN(activatedAt)
            ? this.now().getTime()
            : activatedAt;

        return this.enqueue(
            'activate_sos',
            null,
            null,
            payload as unknown as Record<string, unknown>,
            null,
            {
                priority: 'emergency',
                expiresAt: new Date(
                    baseTime + this.sosRetryWindowMs,
                ).toISOString(),
            },
        );
    }

    public enqueueSubmitJobReport(
        jobId: number,
        payload: JobReportCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'submit_job_report',
            jobId,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public enqueueSubmitFuelRequest(
        payload: CreateFuelPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'submit_fuel_request',
            null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public async enqueueRecordFuelLog(
        payload: FuelLogCommandPayload,
    ): Promise<OutboxCommand> {
        const actorId = this.requireActor();
        const payloadRecord = payload as unknown as Record<string, unknown>;
        const payloadHash = await this.payloadHash(
            'record_fuel_log',
            null,
            null,
            payloadRecord,
        );
        this.requireSameActor(actorId);

        const existingForRequest = this.getCommands().filter(
            (command) =>
                command.type === 'record_fuel_log' &&
                command.payload.fuel_request_id === payload.fuel_request_id &&
                command.state !== 'completed',
        );
        const activeExisting = existingForRequest.find(
            (command) => !isActionableCommandState(command.state),
        );

        if (activeExisting) {
            if (activeExisting.payloadHash === payloadHash) {
                return activeExisting;
            }

            throw new OutboxCommandError(
                'A fuel log is already queued for this request. Sync or resolve it before changing the details.',
            );
        }

        if (existingForRequest.length === 0) {
            return this.enqueue('record_fuel_log', null, null, payloadRecord);
        }

        const staleIds = new Set(
            existingForRequest.map((command) => command.id),
        );

        return this.quietly(async () => {
            const replacement = await this.enqueue(
                'record_fuel_log',
                null,
                null,
                payloadRecord,
                null,
                { replaceCommandIds: staleIds },
            );

            for (const stale of existingForRequest) {
                await this.repository.remove(actorId, stale.id);

                if (this.activeActorId === actorId) {
                    this.commands.delete(stale.id);
                    this.refreshAttemptedCommands.delete(stale.id);
                    this.notify();
                }
            }

            if (this.activeActorId === actorId) {
                const retainedCommands = this.getCommands();

                for (const stale of existingForRequest) {
                    await this.cleanupCommandAttachments(
                        stale,
                        retainedCommands,
                    );
                }
            }

            return replacement;
        });
    }

    public enqueueLinkUnit(
        payload: LinkUnitCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'link_unit',
            payload.dispatch_job_id ?? null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public enqueueReleaseUnit(
        payload: ReleaseUnitCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'release_unit',
            null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public async enqueueWithdrawFuelRequest(
        payload: WithdrawFuelPayload,
    ): Promise<OutboxCommand> {
        const actorId = this.requireActor();
        const payloadRecord = payload as unknown as Record<string, unknown>;
        const existingForRequest = this.getCommands().filter(
            (command) =>
                command.type === 'withdraw_fuel_request' &&
                command.payload.fuel_request_id === payload.fuel_request_id &&
                command.state !== 'completed',
        );
        const activeExisting = existingForRequest.find(
            (command) => !isActionableCommandState(command.state),
        );

        if (activeExisting) {
            return activeExisting;
        }

        if (existingForRequest.length === 0) {
            return this.enqueue(
                'withdraw_fuel_request',
                null,
                null,
                payloadRecord,
            );
        }

        const staleIds = new Set(
            existingForRequest.map((command) => command.id),
        );

        return this.quietly(async () => {
            const replacement = await this.enqueue(
                'withdraw_fuel_request',
                null,
                null,
                payloadRecord,
                null,
                { replaceCommandIds: staleIds },
            );

            for (const stale of existingForRequest) {
                await this.repository.remove(actorId, stale.id);

                if (this.activeActorId === actorId) {
                    this.commands.delete(stale.id);
                    this.refreshAttemptedCommands.delete(stale.id);
                    this.notify();
                }
            }

            return replacement;
        });
    }

    public enqueueSubmitDvir(
        payload: Record<string, unknown>,
        jobId?: number | null,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'submit_dvir',
            jobId ?? (payload.dispatch_job_id as number) ?? null,
            null,
            payload,
        );
    }

    public enqueueSubmitRentalHandover(
        payload: RentalHandoverCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'submit_rental_handover',
            payload.dispatch_job_id ?? null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public enqueueSubmitEquipmentInspection(
        payload: Record<string, unknown>,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'submit_equipment_inspection' as OutboxCommandType,
            (payload.dispatch_job_id as number) ?? null,
            null,
            payload,
        );
    }

    public enqueueSubmitMaintenanceWorkOrder(
        payload: Record<string, unknown>,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'submit_maintenance_work_order' as OutboxCommandType,
            (payload.dispatch_job_id as number) ?? null,
            null,
            payload,
        );
    }

    public enqueueReportDelay(
        payload: ReportDelayPayload,
        expectedVersion?: number,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'report_delay',
            payload.dispatch_job_id,
            null,
            payload as unknown as Record<string, unknown>,
            expectedVersion,
        );
    }

    public enqueueStartHosShift(
        payload: HosStartCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'start_hos_shift',
            payload.dispatch_job_id ?? null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public enqueueChangeHosDutyStatus(
        payload: HosDutyStatusCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'change_hos_duty_status',
            payload.dispatch_job_id ?? null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }

    public enqueueCertifyHosShift(
        payload: HosCertifyCommandPayload,
    ): Promise<OutboxCommand> {
        return this.enqueue(
            'certify_hos_shift',
            payload.dispatch_job_id ?? null,
            null,
            payload as unknown as Record<string, unknown>,
        );
    }
}
