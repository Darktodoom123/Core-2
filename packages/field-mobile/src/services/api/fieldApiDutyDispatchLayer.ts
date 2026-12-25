import type {
    ActivateSosIncidentPayload,
    CurrentHosShiftResponse,
    HosClocks,
    SosConfiguration,
    SosIncident,
    SosIncidentCategory,
    SosLocationSnapshot,
} from '../../types/index';
import { FieldApiJobsLayer } from './fieldApiJobsLayer';

// Hours of Service shifts, SOS incidents, Dispatch V2 job and offer endpoints, and
// the HoS cycle history.
export class FieldApiDutyDispatchLayer extends FieldApiJobsLayer {
    public async fetchCurrentHosShift(): Promise<CurrentHosShiftResponse> {
        const url = `${this.baseUrl}/api/v1/hos/current-shift`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<CurrentHosShiftResponse>(response);
    }

    public async startHosShift(
        payload: {
            operational_asset_id?: number | null;
            dispatch_job_id?: number | null;
            duty_status?: string | null;
            standby_reason?: string | null;
            occurred_at?: string;
            latitude?: number | null;
            longitude?: number | null;
            accuracy_metres?: number | null;
            location_observed_at?: string | null;
            location_source?: string | null;
            location_name?: string | null;
            remarks?: string | null;
        },
        commandId?: string,
    ): Promise<{ shift: unknown; clocks: HosClocks }> {
        const url = `${this.baseUrl}/api/v1/hos/shifts/start`;
        const body = commandId
            ? { ...payload, command_id: commandId }
            : payload;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<{ shift: unknown; clocks: HosClocks }>(
            response,
        );
    }

    public async updateHosDutyStatus(
        payload: {
            duty_status: string;
            operational_asset_id?: number | null;
            dispatch_job_id?: number | null;
            standby_reason?: string | null;
            occurred_at?: string;
            remarks?: string | null;
            latitude?: number | null;
            longitude?: number | null;
            accuracy_metres?: number | null;
            location_observed_at?: string | null;
            location_source?: string | null;
            location_name?: string | null;
        },
        commandId?: string,
    ): Promise<{ shift: unknown; clocks: HosClocks }> {
        const url = `${this.baseUrl}/api/v1/hos/duty-status`;
        const body = commandId
            ? { ...payload, command_id: commandId }
            : payload;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<{ shift: unknown; clocks: HosClocks }>(
            response,
        );
    }

    public async certifyHosShift(
        payload?: {
            certification_statement?: string;
            operational_asset_id?: number | null;
            dispatch_job_id?: number | null;
            occurred_at?: string;
            latitude?: number | null;
            longitude?: number | null;
            accuracy_metres?: number | null;
            location_observed_at?: string | null;
            location_source?: string | null;
            location_name?: string | null;
            remarks?: string | null;
        },
        commandId?: string,
    ): Promise<{ shift: unknown; clocks: HosClocks }> {
        const url = `${this.baseUrl}/api/v1/hos/shifts/certify`;
        const body = {
            ...(payload || {}),
            ...(commandId ? { command_id: commandId } : {}),
        };

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(body),
        });

        return this.handleResponse<{ shift: unknown; clocks: HosClocks }>(
            response,
        );
    }

    public async activateSosIncident(
        payload: ActivateSosIncidentPayload,
        commandId: string,
    ): Promise<SosIncident> {
        const url = `${this.baseUrl}/api/v1/sos-incidents`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify({ ...payload, command_id: commandId }),
        });

        return this.handleResponse<SosIncident>(response);
    }

    public async fetchActiveSosIncident(): Promise<SosIncident | null> {
        const url = `${this.baseUrl}/api/v1/sos-incidents/active`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        if (response.status === 404) {
            return null;
        }

        return this.handleResponse<SosIncident | null>(response);
    }

    public async fetchSosIncident(
        incidentId: string,
    ): Promise<SosIncident | null> {
        const url = `${this.baseUrl}/api/v1/sos-incidents/${encodeURIComponent(incidentId)}`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        if (response.status === 404) {
            return null;
        }

        return this.handleResponse<SosIncident | null>(response);
    }

    /** Calls off the operator's own alert (a false alarm becomes `cancelled`, BR-SOS-003). */
    public async cancelSosIncident(
        incidentId: string,
        reason: string,
        commandId: string,
    ): Promise<SosIncident> {
        const url = `${this.baseUrl}/api/v1/sos-incidents/${encodeURIComponent(incidentId)}/cancel`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify({ cancellation_reason: reason }),
        });

        return this.handleResponse<SosIncident>(response);
    }

    public async classifySosIncident(
        incidentId: string,
        category: SosIncidentCategory,
        commandId: string,
        note?: string | null,
        operationalAssetId?: number | null,
    ): Promise<SosIncident> {
        const url = `${this.baseUrl}/api/v1/sos-incidents/${encodeURIComponent(incidentId)}/classification`;
        const response = await this.fetchFn(url, {
            method: 'PATCH',
            headers: this.getHeaders(commandId),
            body: JSON.stringify({
                category,
                command_id: commandId,
                ...(note !== undefined && note !== null
                    ? { note, worker_note: note }
                    : {}),
                ...(operationalAssetId !== undefined &&
                operationalAssetId !== null
                    ? { operational_asset_id: operationalAssetId }
                    : {}),
            }),
        });

        return this.handleResponse<SosIncident>(response);
    }

    public async updateSosLocation(
        incidentId: string,
        location: SosLocationSnapshot,
        commandId: string,
    ): Promise<SosIncident> {
        const url = `${this.baseUrl}/api/v1/sos-incidents/${encodeURIComponent(incidentId)}/location`;
        const response = await this.fetchFn(url, {
            method: 'PATCH',
            headers: this.getHeaders(commandId),
            body: JSON.stringify({ ...location, command_id: commandId }),
        });

        return this.handleResponse<SosIncident>(response);
    }

    public async fetchSosConfiguration(): Promise<SosConfiguration> {
        const url = `${this.baseUrl}/api/v1/sos-configuration`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<SosConfiguration>(response);
    }

    // ==========================================
    // Dispatch V2 API Adapter Methods
    // ==========================================

    public async fetchAssignedJobsV2(): Promise<any[]> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<any[]>(response);
    }

    public async fetchJobDetailV2(jobId: number): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<any>(response);
    }

    public async fetchReadinessV2(jobId: number): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/readiness`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<any>(response);
    }

    public async dispatchJobV2(
        jobId: number,
        version: number,
        commandId?: string,
        reason?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/dispatch`;
        const payload: Record<string, unknown> = { version };

        if (reason !== undefined) {
            payload.reason = reason;
        }

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async progressJobV2(
        jobId: number,
        status: string,
        version: number,
        commandId?: string,
        reason?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/progress`;
        const payload: Record<string, unknown> = { status, version };

        if (reason !== undefined) {
            payload.reason = reason;
        }

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async cancelJobV2(
        jobId: number,
        version: number,
        reason: string,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/cancel`;
        const payload: Record<string, unknown> = { version, reason };

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async reopenJobV2(
        jobId: number,
        version: number,
        reason: string,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/reopen`;
        const payload: Record<string, unknown> = { version, reason };

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async archiveJobV2(
        jobId: number,
        version: number,
        reason?: string,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/archive`;
        const payload: Record<string, unknown> = { version };

        if (reason !== undefined) {
            payload.reason = reason;
        }

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async acceptOfferV2(
        jobId: number,
        offerId: number,
        version: number,
        commandId?: string,
        reason?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/offers/${offerId}/accept`;
        const payload: Record<string, unknown> = { version };

        if (reason !== undefined) {
            payload.reason = reason;
        }

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async rejectOfferV2(
        jobId: number,
        offerId: number,
        version: number,
        reason: string,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/offers/${offerId}/reject`;
        const payload: Record<string, unknown> = { version, reason };

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async withdrawOfferV2(
        jobId: number,
        offerId: number,
        version: number,
        reason: string,
        commandId?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/offers/${offerId}/withdraw`;
        const payload: Record<string, unknown> = { version, reason };

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async designateLeadV2(
        jobId: number,
        offerId: number,
        version: number,
        commandId?: string,
        reason?: string,
    ): Promise<any> {
        const url = `${this.baseUrl}/api/v2/dispatch-jobs/${jobId}/lead`;
        const payload: Record<string, unknown> = { offer_id: offerId, version };

        if (reason !== undefined) {
            payload.reason = reason;
        }

        if (commandId !== undefined) {
            payload.command_id = commandId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<any>(response);
    }

    public async fetchHosCycleHistory(
        days = 8,
    ): Promise<{ days: number; shifts: any[]; logs: any[] }> {
        const url = `${this.baseUrl}/api/v1/hos/cycle-history?days=${days}`;

        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{
            days: number;
            shifts: any[];
            logs: any[];
        }>(response);
    }
}
