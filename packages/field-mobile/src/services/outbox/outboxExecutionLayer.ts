import type {
    CreateFuelPayload,
    FuelLogCommandPayload,
    WithdrawFuelPayload,
} from '../../types/fuel';
import type {
    ActivateSosIncidentPayload,
    DispatchJob,
    JobReportCommandPayload,
    LocationSharePayload,
    OutboxCommand,
    HosCertifyCommandPayload,
    LinkUnitCommandPayload,
    HosDutyStatusCommandPayload,
    HosStartCommandPayload,
    RentalHandoverCommandPayload,
    ReportDelayPayload,
} from '../../types/index';
import type { FieldApiClient, LocationBatchResult } from '../apiClient';
import { ApiClientError } from '../apiClient';
import { durableAttachmentStorage } from '../durableAttachmentStorage';
import { answersFor } from '../outboxPingBatch';
import { transitionOutboxState } from '../outboxStateMachine';
import { OutboxSettlementLayer } from './outboxSettlementLayer';
import { canRefreshToken, emptyResult } from './outboxShared';
import type { OutboxProcessResult } from './outboxShared';

export class OutboxExecutionLayer extends OutboxSettlementLayer {
    protected async executeCommand(
        command: OutboxCommand,
        apiClient: FieldApiClient,
        result: OutboxProcessResult,
    ): Promise<DispatchJob | unknown | null> {
        transitionOutboxState(command, 'syncing');
        command.nextAttemptAt = null;

        const rawPhotos =
            (command.payload?.photos as unknown[]) ||
            (command.payload?.attachments as unknown[]);
        const photoList = Array.isArray(rawPhotos) ? rawPhotos : [];

        // Check if any referenced local URI-backed attachment (lacking inline base64) is missing
        const attachmentUris = durableAttachmentStorage.extractAttachmentUris(
            command.payload,
            { skipInlineBase64: true },
        );
        const photoCount = photoList.length || attachmentUris.length;

        let missingAttachmentUri: string | null = null;

        for (const uri of attachmentUris) {
            if (
                uri.startsWith('file://') ||
                durableAttachmentStorage.isDurableUri(uri)
            ) {
                const exists =
                    await durableAttachmentStorage.attachmentExists(uri);

                if (!exists) {
                    missingAttachmentUri = uri;
                    break;
                }
            }
        }

        if (missingAttachmentUri) {
            transitionOutboxState(command, 'failed');
            command.stage = null;
            command.stageMessage = null;
            command.nextAttemptAt = null;
            command.error = {
                code: 'MISSING_ATTACHMENTS',
                message: `Required attachment file is missing from device storage (${missingAttachmentUri}). Please recapture or discard.`,
                retryable: false,
                missingAttachmentUri,
            };
            await this.persist(command);
            result.failed += 1;

            return null;
        }

        if (photoCount > 0) {
            command.stage = 'uploading_photos';
            command.stageMessage = `Uploading ${photoCount} photo${photoCount === 1 ? '' : 's'}`;
        } else {
            command.stage = 'submitting_report';
            command.stageMessage = 'Submitting to dispatch';
        }

        await this.persist(command);

        // Count an attempt only once the local preflight has passed and the
        // request is about to cross the network. A missing local file is not a
        // server attempt and must remain safe to replace with a new command.
        command.attempts += 1;
        command.lastAttemptAt = this.now().toISOString();
        await this.persist(command);

        try {
            let response: DispatchJob | unknown = null;

            if (command.type === 'release_maintenance_work_order') {
                transitionOutboxState(command, 'failed');
                command.nextAttemptAt = null;
                command.error = {
                    code: 'LEGACY_RELEASE_DISALLOWED',
                    message:
                        'Offline work order release commands are deprecated and cannot be replayed. A new explicit online release action is required.',
                    retryable: false,
                };
                await this.persist(command);
                result.failed += 1;

                return null;
            } else if (command.type === 'respond_assignment') {
                response = await apiClient.respondAssignment(
                    command.jobId!,
                    command.assignmentId!,
                    command.payload.response as 'accepted' | 'rejected',
                    command.payload.reason as string | undefined,
                    command.expectedVersion ?? 1,
                    command.id,
                );
            } else if (command.type === 'transition_status') {
                response = await apiClient.transitionStatus(
                    command.jobId!,
                    command.payload.status as string,
                    command.expectedVersion ?? 1,
                    command.id,
                );
            } else if (command.type === 'share_location') {
                response = await apiClient.shareLocation(
                    command.payload as unknown as LocationSharePayload,
                    command.id,
                );
            } else if (command.type === 'start_hos_shift') {
                response = await apiClient.startHosShift(
                    command.payload as unknown as HosStartCommandPayload,
                    command.id,
                );
            } else if (command.type === 'change_hos_duty_status') {
                response = await apiClient.updateHosDutyStatus(
                    command.payload as unknown as HosDutyStatusCommandPayload,
                    command.id,
                );
            } else if (command.type === 'certify_hos_shift') {
                response = await apiClient.certifyHosShift(
                    command.payload as unknown as HosCertifyCommandPayload,
                    command.id,
                );
            } else if (command.type === 'activate_sos') {
                response = await apiClient.activateSosIncident(
                    command.payload as unknown as ActivateSosIncidentPayload,
                    command.id,
                );
            } else if (command.type === 'submit_job_report') {
                response = await apiClient.submitJobReport(
                    command.payload as unknown as JobReportCommandPayload,
                    command.id,
                );
            } else if (command.type === 'submit_dvir') {
                response = await apiClient.createDvirInspection(
                    command.payload as unknown as Parameters<
                        typeof apiClient.createDvirInspection
                    >[0],
                    command.id,
                );
            } else if (command.type === 'submit_rental_handover') {
                const payload =
                    command.payload as unknown as RentalHandoverCommandPayload;
                response = await apiClient.submitRentalHandover(
                    payload.reservation_id,
                    payload as unknown as Record<string, unknown>,
                    command.id,
                );
            } else if (
                command.type === ('submit_equipment_inspection' as any)
            ) {
                const payload = command.payload as any;
                response = await apiClient.submitEquipmentInspection(
                    payload.operational_asset_id,
                    payload,
                    command.id,
                );
            } else if (
                command.type === ('submit_maintenance_work_order' as any)
            ) {
                const payload = command.payload as any;
                response = await apiClient.submitMaintenanceWorkOrder(
                    payload.operational_asset_id,
                    payload,
                    command.id,
                );
            } else if (command.type === 'report_delay') {
                const { job_version: legacyJobVersion, ...rest } =
                    command.payload as unknown as ReportDelayPayload;
                const delayPayload: Record<string, unknown> = {
                    ...rest,
                    ...(rest.version !== undefined
                        ? { version: rest.version }
                        : legacyJobVersion !== undefined
                          ? { version: legacyJobVersion }
                          : command.expectedVersion !== null &&
                              command.expectedVersion !== undefined
                            ? { version: command.expectedVersion }
                            : {}),
                };
                response = await apiClient.reportDelay(
                    command.jobId!,
                    delayPayload,
                    command.id,
                );
            } else if (command.type === 'submit_fuel_request') {
                response = await apiClient.createFuelRequest(
                    command.payload as unknown as CreateFuelPayload,
                    command.id,
                );
            } else if (command.type === 'withdraw_fuel_request') {
                const payload =
                    command.payload as unknown as WithdrawFuelPayload;
                response = await apiClient.withdrawFuelRequest(
                    payload.fuel_request_id,
                    payload.reason,
                    command.id,
                );
            } else if (command.type === 'link_unit') {
                response = await apiClient.linkUnit(
                    command.payload as unknown as LinkUnitCommandPayload,
                    command.id,
                );
            } else if (command.type === 'release_unit') {
                response = await apiClient.releaseUnit(command.id);
            } else if (command.type === 'record_fuel_log') {
                const payload =
                    command.payload as unknown as FuelLogCommandPayload;
                response = await apiClient.recordFuel(
                    payload.fuel_request_id,
                    payload.details,
                    payload.receipt,
                    command.id,
                );
            }

            if (
                command.type === 'report_safety_hazard' ||
                command.type === 'issue_work_stoppage'
            ) {
                throw new ApiClientError(
                    'Safety reporting is no longer available in Core-2. Contact your Operations Manager about this unsent record.',
                    422,
                    { errorCode: 'RETIRED_SAFETY_COMMAND' },
                );
            }

            const completedExpectedVersion = command.expectedVersion;
            const returnedJobVersion =
                (command.type === 'respond_assignment' ||
                    command.type === 'transition_status') &&
                command.jobId !== null &&
                command.jobId !== undefined &&
                response !== null &&
                typeof response === 'object' &&
                typeof (response as { version?: unknown }).version === 'number'
                    ? (response as { version: number }).version
                    : null;

            await this.markCompleted(command, result);

            if (
                returnedJobVersion !== null &&
                typeof completedExpectedVersion === 'number' &&
                returnedJobVersion > completedExpectedVersion
            ) {
                await this.advanceChainedJobVersions(
                    command,
                    completedExpectedVersion,
                    returnedJobVersion,
                );
            }

            return response;
        } catch (error: unknown) {
            const isUnauthorized =
                (error instanceof ApiClientError && error.status === 401) ||
                (typeof error === 'object' &&
                    error !== null &&
                    (error as Record<string, unknown>).status === 401);

            const canRefresh = canRefreshToken(apiClient);

            if (
                isUnauthorized &&
                !this.refreshAttemptedCommands.has(command.id) &&
                canRefresh
            ) {
                this.refreshAttemptedCommands.add(command.id);

                try {
                    const refreshedToken = await apiClient.refreshToken();

                    if (refreshedToken) {
                        return await this.executeCommand(
                            command,
                            apiClient,
                            result,
                        );
                    }
                } catch {
                    // Token refresh failed or network down; proceed to auth failure
                }
            }

            await this.handleExecutionFailure(command, error, result);

            return null;
        }
    }

    /**
     * Sends pings in one request and settles each from its own answer, the
     * same way a single ping would be settled.
     */
    protected async sendPingBatch(
        batch: OutboxCommand[],
        apiClient: FieldApiClient,
        result: OutboxProcessResult,
        afterTokenRefresh = false,
    ): Promise<void> {
        const startedAt = this.now().toISOString();

        await this.quietly(async () => {
            for (const command of batch) {
                transitionOutboxState(command, 'syncing');
                command.nextAttemptAt = null;
                command.attempts += 1;
                command.lastAttemptAt = startedAt;
                await this.persist(command);
            }
        });

        let answers: LocationBatchResult[];

        try {
            answers = await apiClient.shareLocationBatch(
                batch.map((command) => ({
                    commandId: command.id,
                    payload: command.payload as unknown as LocationSharePayload,
                })),
            );
        } catch (error: unknown) {
            // Same as a single command: refresh an expired sign-in once.
            if (
                error instanceof ApiClientError &&
                error.status === 401 &&
                !afterTokenRefresh &&
                canRefreshToken(apiClient) &&
                (await apiClient.refreshToken().catch(() => null))
            ) {
                return this.sendPingBatch(batch, apiClient, result, true);
            }

            await this.quietly(async () => {
                for (const command of batch) {
                    await this.handleExecutionFailure(command, error, result);
                }
            });

            return;
        }

        await this.quietly(async () => {
            for (const [command, answer] of answersFor(batch, answers)) {
                if (!answer) {
                    await this.deferRetry(command, result);
                } else if (answer.status >= 200 && answer.status < 300) {
                    await this.markCompleted(command, result);
                } else {
                    await this.handleExecutionFailure(
                        command,
                        new ApiClientError(
                            answer.message ?? 'The server refused this ping.',
                            answer.status,
                        ),
                        result,
                    );
                }
            }
        });
    }

    public async processCommand(
        command: OutboxCommand,
        apiClient: FieldApiClient,
        result: OutboxProcessResult = emptyResult(),
    ): Promise<DispatchJob | unknown | null> {
        return this.executeCommand(command, apiClient, result);
    }
}
