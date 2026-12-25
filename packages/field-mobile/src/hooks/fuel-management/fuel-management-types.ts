import { ApiClientError } from '../../services/apiClient';
import { OutboxCommandError } from '../../services/commandOutbox';
import { AttachmentStorageError } from '../../services/durableAttachmentStorage';
import type {
    CreateFuelPayload,
    FuelLogCommandPayload,
    FuelOptions,
    MobileFuelRequest,
    WithdrawFuelPayload,
} from '../../types/fuel';
import type { OutboxCommand } from '../../types/index';

export interface FuelCommandQueue {
    enqueueSubmitFuelRequest(
        payload: CreateFuelPayload,
    ): Promise<OutboxCommand>;
    enqueueRecordFuelLog(
        payload: FuelLogCommandPayload,
    ): Promise<OutboxCommand>;
    enqueueWithdrawFuelRequest?(
        payload: WithdrawFuelPayload,
    ): Promise<OutboxCommand>;
    getCommand(id: string): OutboxCommand | undefined;
    getCommands(): OutboxCommand[];
    subscribe(listener: (commands: OutboxCommand[]) => void): () => void;
}

export interface FuelSubmitResult {
    status: 'queued';
    commandId: string;
    request: MobileFuelRequest | null;
}

/** A request that is still in the on-device outbox and not yet on the server. */
export interface QueuedFuelRequest {
    commandId: string;
    state: OutboxCommand['state'];
    payload: CreateFuelPayload;
    error: string | null;
    createdAt: string;
}

export interface FailedFuelCommand {
    commandId: string;
    state: OutboxCommand['state'];
    error: string | null;
}

export interface FuelFieldErrors {
    quantity?: string;
    purpose?: string;
}

export const FUEL_PURPOSE_MAX_LENGTH = 2000;

export function fuelErrorMessage(error: unknown): string {
    if (error instanceof ApiClientError) {
        const details = Object.values(error.validationErrors ?? {})
            .flat()
            .join('\n');

        return (
            details ||
            (error.status === 401
                ? 'Your session expired. Sign in again to continue.'
                : error.message)
        );
    }

    if (
        error instanceof AttachmentStorageError ||
        error instanceof OutboxCommandError
    ) {
        return error.message;
    }

    return 'Could not reach the server. Check your connection and retry.';
}

/**
 * Picks the operator's current unit and job: the server-resolved active
 * assignment first, otherwise the only assigned unit/job.
 */
export function defaultFuelContext(options: FuelOptions | null): {
    assetId: number | null;
    jobId: number | null;
} {
    if (!options) {
        return { assetId: null, jobId: null };
    }

    const assetIds = options.assets.map((asset) => asset.id);
    const serverAsset = options.defaults?.operational_asset_id ?? null;
    const assetId =
        serverAsset !== null && assetIds.includes(serverAsset)
            ? serverAsset
            : assetIds.length === 1
              ? assetIds[0]
              : null;
    const jobs = options.jobs.filter(
        (job) =>
            assetId === null || job.operational_asset_ids.includes(assetId),
    );
    const serverJob = options.defaults?.dispatch_job_id ?? null;
    const jobId =
        serverJob !== null && jobs.some((job) => job.id === serverJob)
            ? serverJob
            : jobs.length === 1
              ? jobs[0].id
              : null;

    return { assetId, jobId };
}
