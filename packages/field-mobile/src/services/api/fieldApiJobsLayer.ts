import type {
    CreateFuelPayload,
    FuelOptions,
    FuelReceiptUpload,
    FuelRequestPage,
    MobileFuelRequest,
    RecordFuelPayload,
} from '../../types/fuel';
import type {
    DispatchJob,
    EquipmentHandoverClaimResponse,
    EquipmentHandoverInitiateResponse,
    JobHistoryDetail,
    JobHistoryPage,
    JobReportCommandPayload,
    LinkUnitCommandPayload,
    LocationSharePayload,
    ServerUnitLink,
    PlaceName,
    WeatherTelemetry,
} from '../../types/index';
import {
    ApiClientError,
    LOCATION_BATCH_TIMEOUT_MS,
    readLocationBatchResults,
} from './apiShared';
import type { AssignedJobsAnswer, LocationBatchResult } from './apiShared';
import { FieldApiAuthLayer } from './fieldApiAuthLayer';

// Fuel requests and logs, unit link, assigned jobs and history, places and weather,
// job detail and status, location sharing, job reports and equipment handover.
export class FieldApiJobsLayer extends FieldApiAuthLayer {
    public async fetchFuelOptions(): Promise<FuelOptions> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/fuel-options`,
            {
                headers: this.getHeaders(),
            },
        );

        return this.handleResponse<FuelOptions>(response);
    }

    public async fetchFuelRequests(page = 1): Promise<FuelRequestPage> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/fuel-requests?page=${page}`,
            {
                headers: this.getHeaders(),
            },
        );

        if (!response.ok) {
            return this.handleResponse<FuelRequestPage>(response);
        }

        const body = (await response.json()) as {
            data: MobileFuelRequest[];
            meta: { current_page: number; last_page: number };
        };

        return {
            items: body.data,
            nextPage:
                body.meta.current_page < body.meta.last_page
                    ? body.meta.current_page + 1
                    : null,
        };
    }

    public async fetchFuelRequest(id: number): Promise<MobileFuelRequest> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/fuel-requests/${id}`,
            {
                headers: this.getHeaders(),
            },
        );

        return this.handleResponse<MobileFuelRequest>(response);
    }

    public async createFuelRequest(
        payload: CreateFuelPayload,
        commandId?: string,
    ): Promise<MobileFuelRequest> {
        const resolvedCommandId = commandId ?? payload.client_request_id;
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/fuel-requests`,
            {
                method: 'POST',
                headers: this.getHeaders(resolvedCommandId),
                body: JSON.stringify(payload),
            },
        );

        return this.handleResponse<MobileFuelRequest>(response);
    }

    public async recordFuel(
        id: number,
        payload: RecordFuelPayload,
        receipt?: FuelReceiptUpload,
        commandId?: string,
    ): Promise<MobileFuelRequest> {
        const body = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                body.append(key, String(value));
            }
        });

        // React Native's FormData accepts a local file descriptor; the DOM type does not.
        if (receipt) {
            body.append('receipt', receipt as unknown as Blob);
        }

        const headers = this.getHeaders(commandId);
        delete headers['Content-Type'];
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/fuel-requests/${id}/logs`,
            {
                method: 'POST',
                headers,
                body,
            },
        );

        return this.handleResponse<MobileFuelRequest>(response);
    }

    public async withdrawFuelRequest(
        id: number,
        reason?: string,
        commandId?: string,
    ): Promise<MobileFuelRequest> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/fuel-requests/${id}/withdraw`,
            {
                method: 'POST',
                headers: this.getHeaders(commandId),
                body: JSON.stringify(reason ? { reason } : {}),
            },
        );

        return this.handleResponse<MobileFuelRequest>(response);
    }

    /** The unit this operator is bound to on the server, or null. */
    public async fetchUnitLink(): Promise<ServerUnitLink | null> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/unit-link`,
            {
                method: 'GET',
                headers: this.getHeaders(),
            },
        );

        return this.handleResponse<ServerUnitLink | null>(response);
    }

    public async linkUnit(
        payload: LinkUnitCommandPayload,
        commandId?: string,
    ): Promise<ServerUnitLink> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/unit-link`,
            {
                method: 'POST',
                headers: this.getHeaders(commandId),
                body: JSON.stringify({
                    operational_asset_id: payload.operational_asset_id,
                    dispatch_job_id: payload.dispatch_job_id ?? null,
                }),
            },
        );

        return this.handleResponse<ServerUnitLink>(response);
    }

    public async releaseUnit(
        commandId?: string,
    ): Promise<ServerUnitLink | null> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/unit-link/release`,
            {
                method: 'POST',
                headers: this.getHeaders(commandId),
                body: JSON.stringify({}),
            },
        );

        return this.handleResponse<ServerUnitLink | null>(response);
    }

    public async fetchAssignedJobs(): Promise<DispatchJob[]> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<DispatchJob[]>(response);
    }

    /**
     * The assigned jobs, or "nothing changed" when `etag` still matches. An
     * unchanged list costs a 304 with no body, which matters on a weak site
     * connection. Pass the ETag only with the list it came with.
     */
    public async fetchAssignedJobsIfChanged(
        etag: string | null,
    ): Promise<AssignedJobsAnswer> {
        const headers = this.getHeaders();

        if (etag) {
            headers['If-None-Match'] = etag;
        }

        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/dispatch-jobs`,
            { method: 'GET', headers },
        );

        // A 304 with no ETag sent is not "unchanged"; let it surface as an error.
        if (response.status === 304 && etag) {
            return { status: 'not_modified' };
        }

        const jobs = await this.handleResponse<DispatchJob[]>(response);

        return {
            status: 'ok',
            jobs: jobs || [],
            etag: response.headers?.get?.('ETag') ?? null,
        };
    }

    /** The operator's finished jobs from the last `days` days, newest first. */
    public async fetchJobHistory(page = 1, days = 30): Promise<JobHistoryPage> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/dispatch-jobs?scope=history&days=${days}&page=${page}`,
            { method: 'GET', headers: this.getHeaders() },
        );

        if (!response.ok) {
            return this.handleResponse<JobHistoryPage>(response);
        }

        const body = (await response.json()) as {
            data: DispatchJob[];
            meta: { current_page: number; last_page: number };
        };

        return {
            items: body.data,
            nextPage:
                body.meta.current_page < body.meta.last_page
                    ? body.meta.current_page + 1
                    : null,
        };
    }

    /** What happened on one of the operator's finished jobs. */
    public async fetchJobHistoryDetail(
        jobId: number,
    ): Promise<JobHistoryDetail> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}/history`,
            { method: 'GET', headers: this.getHeaders() },
        );

        return this.handleResponse<JobHistoryDetail>(response);
    }

    /** Nearest mapped address for a coordinate (server-side geocoding). */
    public async fetchPlace(
        latitude: number,
        longitude: number,
    ): Promise<PlaceName> {
        const url = `${this.baseUrl}/api/v1/places/reverse?latitude=${latitude}&longitude=${longitude}`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<PlaceName>(response);
    }

    public async fetchLocationWeather(
        latitude: number,
        longitude: number,
    ): Promise<WeatherTelemetry> {
        const url = `${this.baseUrl}/api/v1/telemetry/weather?latitude=${latitude}&longitude=${longitude}`;
        const controller =
            typeof AbortController !== 'undefined'
                ? new AbortController()
                : null;
        const timer = controller
            ? setTimeout(() => controller.abort(), 3500)
            : null;

        try {
            const response = await this.fetchFn(url, {
                method: 'GET',
                headers: this.getHeaders(),
                signal: controller?.signal,
            });

            if (timer) {
                clearTimeout(timer);
            }

            const result =
                await this.handleResponse<WeatherTelemetry>(response);

            return result;
        } catch {
            if (timer) {
                clearTimeout(timer);
            }

            // If local server is slow, unreachable (e.g. mobile on cellular), or down,
            // fetch directly from Open-Meteo public API with zero mock data.
            return await this.fetchDirectOpenMeteoWeather(latitude, longitude);
        }
    }

    public async fetchDirectOpenMeteoWeather(
        latitude: number,
        longitude: number,
    ): Promise<WeatherTelemetry> {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m&wind_speed_unit=kmh`;
        const controller =
            typeof AbortController !== 'undefined'
                ? new AbortController()
                : null;
        const timer = controller
            ? setTimeout(() => controller.abort(), 4000)
            : null;

        try {
            const response = await this.fetchFn(url, {
                method: 'GET',
                headers: { Accept: 'application/json' },
                signal: controller?.signal,
            });

            if (timer) {
                clearTimeout(timer);
            }

            if (!response.ok) {
                throw new Error(
                    `Weather service returned HTTP ${response.status}`,
                );
            }

            const json = (await response.json()) as {
                current?: {
                    temperature_2m?: number;
                    relative_humidity_2m?: number;
                    precipitation?: number;
                    weather_code?: number;
                    wind_speed_10m?: number;
                    wind_gusts_10m?: number;
                };
            };

            const current = json.current;

            // A reading without wind or temperature is incomplete. Never fill
            // gaps with defaults: missing wind would read as calm and safe.
            if (
                !current ||
                typeof current.wind_speed_10m !== 'number' ||
                typeof current.temperature_2m !== 'number' ||
                typeof current.relative_humidity_2m !== 'number'
            ) {
                throw new Error('Weather observation is incomplete.');
            }

            const windSpeedKmh = Math.round(current.wind_speed_10m * 10) / 10;
            const windGustsKmh =
                Math.round((current.wind_gusts_10m ?? windSpeedKmh) * 10) / 10;
            const temperature = Math.round(current.temperature_2m * 10) / 10;
            const rainMm = Math.round((current.precipitation ?? 0) * 10) / 10;
            const humidity = Math.round(current.relative_humidity_2m);
            const weatherCode = current.weather_code ?? -1;

            const safety = this.evaluateCraneWeatherSafety(
                windSpeedKmh,
                windGustsKmh,
                rainMm,
            );

            return {
                latitude,
                longitude,
                location_name: null,
                temperature_celsius: temperature,
                wind_speed_kmh: windSpeedKmh,
                wind_gusts_kmh: windGustsKmh,
                rain_intensity_mmh: rainMm,
                humidity_percent: humidity,
                weather_description: this.mapWmoWeatherCode(weatherCode),
                safety_level: safety.level,
                safety_message: safety.message,
                source: 'open_meteo_direct',
                fetched_at: new Date().toISOString(),
            };
        } finally {
            if (timer) {
                clearTimeout(timer);
            }
        }
    }

    private evaluateCraneWeatherSafety(
        windSpeedKmh: number,
        windGustsKmh: number,
        rainMm: number,
    ): {
        level: 'safe_normal' | 'warning_caution' | 'critical_stop_work';
        message: string;
    } {
        const maxWind = Math.max(windSpeedKmh, windGustsKmh);

        if (maxWind >= 45.0) {
            return {
                level: 'critical_stop_work',
                message:
                    'Mandatory Stop Work: Wind exceeds DOLE 45 km/h limit. Engage free-slew immediately.',
            };
        }

        if (maxWind >= 36.0 || rainMm >= 10.0) {
            return {
                level: 'warning_caution',
                message:
                    'High Wind Caution: Restrict large surface area loads (36-44 km/h). Maintain taglines.',
            };
        }

        return {
            level: 'safe_normal',
            message: 'Normal Wind: Standard hoisting permitted (< 36 km/h).',
        };
    }

    private mapWmoWeatherCode(code: number): string {
        if (code === 0) {
            return 'Clear Sky';
        }

        if ([1, 2, 3].includes(code)) {
            return 'Mainly Clear / Overcast';
        }

        if ([45, 48].includes(code)) {
            return 'Fog';
        }

        if ([51, 53, 55].includes(code)) {
            return 'Drizzle';
        }

        if ([61, 63, 65].includes(code)) {
            return 'Rain';
        }

        if ([80, 81, 82].includes(code)) {
            return 'Rain Showers';
        }

        if ([95, 96, 99].includes(code)) {
            return 'Thunderstorm';
        }

        return 'Conditions not reported';
    }

    public async fetchJobDetail(jobId: number): Promise<DispatchJob> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<DispatchJob>(response);
    }

    public async respondAssignment(
        jobId: number,
        assignmentId: number,
        responseStatus: 'accepted' | 'rejected',
        reason: string | undefined,
        version: number,
        commandId: string,
    ): Promise<DispatchJob> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}/assignments/${assignmentId}/response`;
        const payload: Record<string, unknown> = {
            response: responseStatus,
            version,
            command_id: commandId,
        };

        if (reason !== undefined) {
            payload.reason = reason;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<DispatchJob>(response);
    }

    public async transitionStatus(
        jobId: number,
        status: string,
        version: number,
        commandId: string,
    ): Promise<DispatchJob> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}/status`;
        const payload = {
            status,
            version,
            command_id: commandId,
        };

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<DispatchJob>(response);
    }

    public async shareLocation(
        payload: LocationSharePayload,
        commandId: string,
    ): Promise<unknown> {
        const url = `${this.baseUrl}/api/v1/locations`;
        const bodyPayload = {
            ...payload,
            command_id: commandId,
        };

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(bodyPayload),
        });

        return this.handleResponse<unknown>(response);
    }

    /**
     * Sends several pings in one request. Each ping keeps its own command id
     * and gets its own answer, so one refused ping never refuses the others.
     */
    public async shareLocationBatch(
        pings: ReadonlyArray<{
            commandId: string;
            payload: LocationSharePayload;
        }>,
    ): Promise<LocationBatchResult[]> {
        // A hung request would hold the whole outbox, so give up and retry;
        // resending is safe because each ping keeps its command id.
        const controller =
            typeof AbortController !== 'undefined'
                ? new AbortController()
                : null;
        const timer = controller
            ? setTimeout(() => controller.abort(), LOCATION_BATCH_TIMEOUT_MS)
            : null;

        try {
            const response = await this.fetchFn(
                `${this.baseUrl}/api/v1/locations/batch`,
                {
                    method: 'POST',
                    headers: this.getHeaders(),
                    body: JSON.stringify({
                        pings: pings.map(({ commandId, payload }) => ({
                            ...payload,
                            command_id: commandId,
                        })),
                    }),
                    signal: controller?.signal,
                },
            );
            const body = await this.handleResponse<unknown>(response);

            return readLocationBatchResults(body);
        } catch (error: unknown) {
            if (controller?.signal.aborted) {
                throw new ApiClientError('Location batch timed out.', 408, {
                    errorCode: 'TIMEOUT',
                });
            }

            throw error;
        } finally {
            if (timer) {
                clearTimeout(timer);
            }
        }
    }

    public async submitJobReport(
        payload: JobReportCommandPayload,
        commandId: string,
    ): Promise<unknown> {
        const url = `${this.baseUrl}/api/v1/job-reports`;
        const bodyPayload = {
            ...payload,
            command_id: commandId,
        };

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(commandId),
            body: JSON.stringify(bodyPayload),
        });

        return this.handleResponse<unknown>(response);
    }

    public async initiateEquipmentHandover(
        jobId: number,
        reliefUserId?: number,
    ): Promise<EquipmentHandoverInitiateResponse> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}/handover/initiate`;
        const body = reliefUserId ? { relief_user_id: reliefUserId } : {};

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(body),
        });

        return this.handleResponse<EquipmentHandoverInitiateResponse>(response);
    }

    public async claimEquipmentHandover(
        jobId: number,
        pin: string,
        token?: string,
    ): Promise<EquipmentHandoverClaimResponse> {
        const url = `${this.baseUrl}/api/v1/dispatch-jobs/${jobId}/handover/claim`;
        const body: Record<string, string> = { pin };

        if (token) {
            body.handover_token = token;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(body),
        });

        return this.handleResponse<EquipmentHandoverClaimResponse>(response);
    }

    /**
     * A relief operator claims a unit by its code and the outgoing operator's
     * PIN. The server cancels the handover after five wrong PINs.
     */
    public async claimEquipmentHandoverByUnit(
        assetCode: string,
        pin: string,
    ): Promise<EquipmentHandoverClaimResponse> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/v1/equipment-handovers/claim`,
            {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify({ asset_code: assetCode, pin }),
            },
        );

        return this.handleResponse<EquipmentHandoverClaimResponse>(response);
    }
}
