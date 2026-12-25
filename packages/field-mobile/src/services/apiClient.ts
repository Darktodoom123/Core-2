import type { ComplianceDocument } from '../types/index';
import { FieldApiDutyDispatchLayer } from './api/fieldApiDutyDispatchLayer';

export {
    LOCATION_BATCH_TIMEOUT_MS,
    REQUEST_TIMEOUT_MS,
    UPLOAD_TIMEOUT_MS,
    withRequestTimeout,
    readLocationBatchResults,
    ApiClientError,
    isLoginChallenge,
} from './api/apiShared';
export type {
    LocationBatchResult,
    AssignedJobsAnswer,
    LoginChallengeResult,
    LoginResponse,
    ApiClientConfig,
} from './api/apiShared';

// Public field API client. The layers it extends live in services/api/. This class adds
// DVIR, rental handover, equipment inspections, maintenance, delays, credentials and permits.
export class FieldApiClient extends FieldApiDutyDispatchLayer {
    public async fetchDvirInspections(
        days = 30,
        operationalAssetId?: number,
    ): Promise<{ days: number; inspections: any[] }> {
        const params = new URLSearchParams({ days: String(days) });

        if (operationalAssetId) {
            params.set('operational_asset_id', String(operationalAssetId));
        }

        const url = `${this.baseUrl}/api/v1/dvir/inspections?${params.toString()}`;

        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ days: number; inspections: any[] }>(
            response,
        );
    }

    public async createDvirInspection(
        payload: {
            inspection_type: 'pre_trip' | 'post_trip';
            operational_asset_id?: number;
            dispatch_job_id?: number;
            asset_code?: string;
            asset_name?: string;
            inspector_name?: string;
            starting_odometer_km?: number | null;
            ending_odometer_km?: number | null;
            engine_hours?: number | null;
            has_defects: boolean;
            signature_captured: boolean;
            remarks?: string | null;
            completed_at?: string;
            checks: Array<{
                id?: string;
                category: string;
                label: string;
                status: string;
                status_label?: string | null;
                notes?: string | null;
            }>;
            photos?: Array<{
                angle: string;
                file_name?: string;
                file_size?: number;
                base64?: string;
                uri?: string;
            }>;
        },
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v1/dvir/inspections`;
        const body = commandId
            ? { ...payload, command_id: commandId }
            : payload;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<any>(response);
    }

    public async submitRentalHandover(
        reservationId: number,
        payload: Record<string, unknown>,
        commandId?: string,
    ): Promise<{
        success: boolean;
        evidence_id: number;
        message: string;
        data?: unknown;
    }> {
        const url = `${this.baseUrl}/api/v1/rentals/${reservationId}/handover`;
        const {
            signature: legacySignature,
            photos: rawPhotos,
            ...rest
        } = payload;
        const sanitized: Record<string, unknown> = { ...rest };
        delete sanitized.signature_path;

        if (
            sanitized.signature_base64 === undefined &&
            typeof legacySignature === 'string' &&
            legacySignature.length > 0
        ) {
            sanitized.signature_base64 = legacySignature;
        }

        if (Array.isArray(rawPhotos)) {
            sanitized.photos = rawPhotos
                .filter(
                    (photo): photo is Record<string, unknown> =>
                        Boolean(photo) &&
                        typeof photo === 'object' &&
                        typeof (photo as Record<string, unknown>).base64 ===
                            'string' &&
                        ((photo as Record<string, unknown>).base64 as string)
                            .length > 0,
                )
                .map((photo) => ({
                    base64: photo.base64,
                    ...(typeof photo.label === 'string'
                        ? { label: photo.label }
                        : {}),
                }));
        }

        const body = commandId
            ? { ...sanitized, command_id: commandId }
            : sanitized;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<{
            success: boolean;
            evidence_id: number;
            message: string;
            data?: unknown;
        }>(response);
    }

    public async submitEquipmentInspection(
        assetId: number,
        payload: Record<string, unknown>,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v1/assets/${assetId}/inspections`;
        const body = commandId
            ? { ...payload, command_id: commandId }
            : payload;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<any>(response);
    }

    public async submitMaintenanceWorkOrder(
        assetId: number,
        payload: Record<string, unknown>,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v1/assets/${assetId}/maintenance`;
        const body = commandId
            ? { ...payload, command_id: commandId }
            : payload;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<any>(response);
    }

    public async releaseMaintenanceWorkOrder(
        workOrderId: number,
        payload: Record<string, unknown>,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v1/maintenance/${workOrderId}/release`;
        const body = commandId
            ? { ...payload, command_id: commandId }
            : payload;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<any>(response);
    }

    public async reportDelay(
        jobId: number,
        payload: Record<string, unknown>,
        commandId?: string,
    ): Promise<{ message: string; delay: Record<string, unknown> }> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}/delays`;
        const { job_version: legacyJobVersion, ...rest } = payload;
        const normalized: Record<string, unknown> = { ...rest };

        if (
            normalized.version === undefined &&
            legacyJobVersion !== undefined
        ) {
            normalized.version = legacyJobVersion;
        }

        const body = commandId
            ? { ...normalized, command_id: commandId }
            : normalized;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<{
            message: string;
            delay: Record<string, unknown>;
        }>(response);
    }

    public async fetchPersonnelCredentials(): Promise<ComplianceDocument[]> {
        const url = `${this.baseUrl}/api/v1/personnel/credentials`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<ComplianceDocument[]>(response);
    }

    public async fetchAssetPermits(
        assetCode: string,
    ): Promise<ComplianceDocument[]> {
        const url = `${this.baseUrl}/api/v1/fleet/assets/${encodeURIComponent(assetCode)}/permits`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<ComplianceDocument[]>(response);
    }
}
