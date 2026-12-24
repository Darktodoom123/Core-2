import type {
    CreateFuelPayload,
    FuelOptions,
    FuelReceiptUpload,
    FuelRequestPage,
    MobileFuelRequest,
    RecordFuelPayload,
} from '../types/fuel';
import type {
    ActivateSosIncidentPayload,
    ApiErrorResponse,
    ComplianceDocument,
    CurrentHosShiftResponse,
    DispatchJob,
    EquipmentHandoverClaimResponse,
    EquipmentHandoverInitiateResponse,
    JobHistoryDetail,
    JobHistoryPage,
    HosClocks,
    JobReportCommandPayload,
    LinkUnitCommandPayload,
    LocationSharePayload,
    ServerUnitLink,
    SosConfiguration,
    SosIncident,
    SosIncidentCategory,
    SosLocationSnapshot,
    User,
    PlaceName,
    WeatherTelemetry,
    AccountDetailsResponse,
    OtpChallengeResponse,
    SecurityActivityResponse,
} from '../types/index';
import { getAppUpdateDiagnostics } from './appUpdates';
import { rawAppVersion } from './appVersion';

/** A ping batch that has not answered by now is given up and retried. */
export const LOCATION_BATCH_TIMEOUT_MS = 45_000;

/**
 * How long any request may go unanswered. Without a limit, one request the
 * server never answers holds the outbox forever and nothing behind it syncs.
 * A timed-out write is retried with the same command id, so the server
 * applies it once.
 */
export const REQUEST_TIMEOUT_MS = 60_000;

/** Photo and file uploads get longer, for slow site connections. */
export const UPLOAD_TIMEOUT_MS = 300_000;

/**
 * Adds the default time limit to every request that does not set its own.
 * A request that runs out fails as a 408 TIMEOUT, which the outbox retries.
 */
export function withRequestTimeout(fetchFn: typeof fetch): typeof fetch {
    return async (input, init = {}) => {
        if (init.signal || typeof AbortController === 'undefined') {
            return fetchFn(input, init);
        }

        const controller = new AbortController();
        const limit =
            typeof FormData !== 'undefined' && init.body instanceof FormData
                ? UPLOAD_TIMEOUT_MS
                : REQUEST_TIMEOUT_MS;
        const timer = setTimeout(() => controller.abort(), limit);

        try {
            return await fetchFn(input, {
                ...init,
                signal: controller.signal,
            });
        } catch (error: unknown) {
            if (controller.signal.aborted) {
                throw new ApiClientError(
                    'The server did not answer in time.',
                    408,
                    { errorCode: 'TIMEOUT' },
                );
            }

            throw error;
        } finally {
            clearTimeout(timer);
        }
    };
}

/** The server's answer for one ping in a batch. */
export interface LocationBatchResult {
    commandId: string;
    status: number;
    message: string | null;
}

/** Keeps only well-formed answers; a missing answer is retried later. */
export function readLocationBatchResults(body: unknown): LocationBatchResult[] {
    // handleResponse already unwraps { data }, but accept either shape.
    const data = Array.isArray(body)
        ? body
        : body && typeof body === 'object' && 'data' in body
          ? (body as { data: unknown }).data
          : null;

    if (!Array.isArray(data)) {
        return [];
    }

    return data.flatMap((item: unknown) => {
        if (!item || typeof item !== 'object') {
            return [];
        }

        const { command_id, status, message } = item as Record<string, unknown>;

        return typeof command_id === 'string' && typeof status === 'number'
            ? [
                  {
                      commandId: command_id,
                      status,
                      message: typeof message === 'string' ? message : null,
                  },
              ]
            : [];
    });
}

/** What the server said about the assigned job list. */
export type AssignedJobsAnswer =
    | { status: 'not_modified' }
    | { status: 'ok'; jobs: DispatchJob[]; etag: string | null };

export class ApiClientError extends Error {
    public status: number;
    public errorCode?: string;
    public currentVersion?: number;
    public serverSnapshot?: DispatchJob | null;
    public validationErrors?: Record<string, string[]>;
    public requestId?: string;
    public retryAfter?: number;
    public isRateLimited: boolean;

    constructor(
        message: string,
        status: number,
        options?: {
            errorCode?: string;
            currentVersion?: number;
            serverSnapshot?: DispatchJob | null;
            validationErrors?: Record<string, string[]>;
            requestId?: string;
            retryAfter?: number;
            isRateLimited?: boolean;
        },
    ) {
        super(message);
        this.name = 'ApiClientError';
        this.status = status;
        this.errorCode = options?.errorCode;
        this.currentVersion = options?.currentVersion;
        this.serverSnapshot = options?.serverSnapshot;
        this.validationErrors = options?.validationErrors;
        this.requestId = options?.requestId;
        this.retryAfter = options?.retryAfter;
        this.isRateLimited =
            options?.isRateLimited ??
            (status === 429 || options?.errorCode === 'rate_limited');
    }
}

export interface LoginChallengeResult {
    requires_verification: true;
    challenge_id: string;
    email_obfuscated: string;
    expires_in_seconds: number;
    cooldown_seconds: number;
}

export type LoginResponse = {
    requires_verification?: boolean;
    token: string;
    user: User;
    trust_token?: string | null;
    challenge_id?: string;
    email_obfuscated?: string;
    expires_in_seconds?: number;
    cooldown_seconds?: number;
};

export function isLoginChallenge(
    response: unknown,
): response is LoginChallengeResult {
    return Boolean(
        response &&
        typeof response === 'object' &&
        (response as any).requires_verification === true &&
        typeof (response as any).challenge_id === 'string',
    );
}

export interface ApiClientConfig {
    baseUrl: string;
    getToken: () => string | null;
    fetchFn?: typeof fetch;
    refreshToken?: () => Promise<string | null>;
    onTokenRefreshed?: (newToken: string) => void | Promise<void>;
}

export class FieldApiClient {
    private baseUrl: string;
    private getToken: () => string | null;
    private fetchFn: typeof fetch;
    private refreshTokenFn?: () => Promise<string | null>;
    private onTokenRefreshedFn?: (newToken: string) => void | Promise<void>;
    private refreshPromise: Promise<string | null> | null = null;

    constructor(config: ApiClientConfig) {
        this.baseUrl = config.baseUrl.replace(/\/+$/, '');
        this.getToken = config.getToken;
        this.fetchFn = withRequestTimeout(config.fetchFn ?? globalThis.fetch);
        this.refreshTokenFn = config.refreshToken;
        this.onTokenRefreshedFn = config.onTokenRefreshed;
    }

    public setTokenRefreshHandler(
        handler: () => Promise<string | null>,
        onRefreshed?: (newToken: string) => void | Promise<void>,
    ): void {
        this.refreshTokenFn = handler;

        if (onRefreshed) {
            this.onTokenRefreshedFn = onRefreshed;
        }
    }

    public canRefreshToken(): boolean {
        return typeof this.refreshTokenFn === 'function';
    }

    public async refreshToken(): Promise<string | null> {
        if (!this.refreshTokenFn) {
            return null;
        }

        if (this.refreshPromise) {
            return this.refreshPromise;
        }

        this.refreshPromise = (async () => {
            try {
                const newToken = await this.refreshTokenFn!();

                if (newToken && this.onTokenRefreshedFn) {
                    await this.onTokenRefreshedFn(newToken);
                }

                return newToken;
            } catch {
                return null;
            } finally {
                this.refreshPromise = null;
            }
        })();

        return this.refreshPromise;
    }

    private getClientVersionHeaders(): Record<string, string> {
        const headers: Record<string, string> = {};
        const appVersion = rawAppVersion();

        if (appVersion) {
            headers['X-App-Version'] = appVersion;
        }

        const updateDiagnostics = getAppUpdateDiagnostics();

        if (updateDiagnostics.shortUpdateId) {
            headers['X-App-Update-Id'] = updateDiagnostics.shortUpdateId;
        }

        return headers;
    }

    public getHeaders(commandId?: string): Record<string, string> {
        const token = this.getToken();
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...this.getClientVersionHeaders(),
        };

        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }

        if (commandId) {
            headers['Idempotency-Key'] = commandId;
            headers['X-Command-Id'] = commandId;
        }

        return headers;
    }

    private async handleResponse<T>(response: Response): Promise<T> {
        const text = await response.text();
        let body: ApiErrorResponse | { data: T } = {} as any;

        if (text) {
            try {
                body = JSON.parse(text);
            } catch {
                // Non-JSON response fallback
            }
        }

        if (!response.ok) {
            const errBody = body as ApiErrorResponse;
            const requestId =
                errBody.request_id ||
                response.headers?.get?.('X-Request-Id') ||
                undefined;

            let retryAfter: number | undefined;
            const isRateLimited =
                response.status === 429 || errBody.error === 'rate_limited';

            if (isRateLimited) {
                const retryAfterHeader = response.headers?.get?.('Retry-After');

                if (
                    retryAfterHeader !== null &&
                    retryAfterHeader !== undefined &&
                    retryAfterHeader.trim() !== ''
                ) {
                    const parsed = parseInt(retryAfterHeader.trim(), 10);

                    if (!Number.isNaN(parsed)) {
                        retryAfter = parsed;
                    }
                }

                if (
                    retryAfter === undefined &&
                    errBody.retry_after !== undefined &&
                    errBody.retry_after !== null
                ) {
                    const parsed =
                        typeof errBody.retry_after === 'number'
                            ? errBody.retry_after
                            : parseInt(String(errBody.retry_after).trim(), 10);

                    if (!Number.isNaN(parsed)) {
                        retryAfter = parsed;
                    }
                }
            }

            throw new ApiClientError(
                errBody.message ||
                    `Request failed with status ${response.status}`,
                response.status,
                {
                    errorCode: errBody.error,
                    currentVersion: errBody.current_version,
                    serverSnapshot: errBody.data,
                    validationErrors: errBody.errors,
                    requestId,
                    retryAfter,
                    isRateLimited,
                },
            );
        }

        if ('data' in body && body.data !== undefined) {
            return body.data as T;
        }

        return body as T;
    }

    public async login(
        username: string,
        password: string,
        deviceName?: string,
        deviceTrustToken?: string | null,
    ): Promise<LoginResponse> {
        const url = `${this.baseUrl}/api/v1/auth/login`;
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...this.getClientVersionHeaders(),
        };

        if (deviceTrustToken) {
            headers['X-Device-Trust'] = deviceTrustToken;
        }

        const payload: Record<string, unknown> = {
            username,
            password,
            device_name: deviceName ?? 'React Native Field Mobile',
        };

        if (deviceTrustToken) {
            payload.device_trust_token = deviceTrustToken;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
        });

        return this.handleResponse<LoginResponse>(response);
    }

    public async verifyLoginChallenge(
        challengeId: string,
        code: string,
        trustDevice?: boolean,
        deviceName?: string,
    ): Promise<{ token: string; user: User; trust_token?: string | null }> {
        const url = `${this.baseUrl}/api/v1/auth/challenge/verify`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                ...this.getClientVersionHeaders(),
            },
            body: JSON.stringify({
                challenge_id: challengeId,
                code,
                trust_device: trustDevice ?? false,
                device_name: deviceName ?? 'React Native Field Mobile',
            }),
        });

        return this.handleResponse<{
            token: string;
            user: User;
            trust_token?: string | null;
        }>(response);
    }

    public async resendLoginChallenge(challengeId: string): Promise<{
        message: string;
        challenge_id: string;
        expires_in_seconds: number;
        cooldown_seconds: number;
    }> {
        const url = `${this.baseUrl}/api/v1/auth/challenge/resend`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                ...this.getClientVersionHeaders(),
            },
            body: JSON.stringify({
                challenge_id: challengeId,
            }),
        });

        return this.handleResponse<{
            message: string;
            challenge_id: string;
            expires_in_seconds: number;
            cooldown_seconds: number;
        }>(response);
    }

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

    public async fetchMe(): Promise<User> {
        const url = `${this.baseUrl}/api/v1/auth/me`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<User>(response);
    }

    public async logout(options?: {
        forgetDevice?: boolean;
        deviceTrustToken?: string | null;
        installationId?: string | null;
        token?: string | null;
        registeredBefore?: string | null;
    }): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/auth/logout`;
        const headers = this.getHeaders();

        if (options?.forgetDevice) {
            headers['X-Forget-Device'] = 'true';
        }

        if (options?.deviceTrustToken) {
            headers['X-Device-Trust'] = options.deviceTrustToken;
        }

        if (options?.installationId) {
            headers['X-Installation-Id'] = options.installationId;
        }

        const payload: Record<string, unknown> = {};

        if (options?.forgetDevice) {
            payload.forget_device = true;
            payload.device_trust_token = options.deviceTrustToken;
        }

        if (options?.installationId) {
            payload.installation_id = options.installationId;
        }

        if (options?.token) {
            payload.token = options.token;
        }

        if (options?.registeredBefore) {
            payload.registered_before = options.registeredBefore;
        }

        const body =
            Object.keys(payload).length > 0
                ? JSON.stringify(payload)
                : undefined;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers,
            body,
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async registerDeviceToken(payload: {
        token: string;
        installation_id: string;
        platform: 'android' | 'ios';
        provider?: 'expo' | 'fcm';
        app_version?: string;
    }): Promise<{ status: string; installation_id: string }> {
        const url = `${this.baseUrl}/api/v1/auth/device-tokens`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ status: string; installation_id: string }>(
            response,
        );
    }

    public async revokeDeviceToken(
        installationId: string,
        token?: string | null,
        registeredBefore?: string | null,
    ): Promise<{ status: string }> {
        const url = `${this.baseUrl}/api/v1/auth/device-tokens`;
        const headers = this.getHeaders();
        headers['X-Installation-Id'] = installationId;
        const payload: Record<string, unknown> = {
            installation_id: installationId,
        };

        if (token) {
            payload.token = token;
        }

        if (registeredBefore) {
            payload.registered_before = registeredBefore;
        }

        const response = await this.fetchFn(url, {
            method: 'DELETE',
            headers,
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ status: string }>(response);
    }

    public async recordPushOpened(
        ticketOrDeliveryId: string,
        deliveryId?: number,
    ): Promise<{ status: string }> {
        const url = `${this.baseUrl}/api/v1/push-deliveries/opened`;
        const payload: Record<string, unknown> = {};

        if (ticketOrDeliveryId) {
            payload.ticket_id = ticketOrDeliveryId;
        }

        if (deliveryId) {
            payload.delivery_id = deliveryId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ status: string }>(response);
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

    public async getAccountDetails(): Promise<AccountDetailsResponse> {
        const url = `${this.baseUrl}/api/v1/account`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<AccountDetailsResponse>(response);
    }

    public async updateAccountProfile(payload: {
        phone?: string | null;
    }): Promise<{ message: string; phone?: string | null }> {
        const url = `${this.baseUrl}/api/v1/account/profile`;
        const response = await this.fetchFn(url, {
            method: 'PATCH',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ message: string; phone?: string | null }>(
            response,
        );
    }

    public async requestEmailChange(payload: {
        currentPassword: string;
        newEmail: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/email/request`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
                email: payload.newEmail,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async verifyEmailChange(payload: {
        challengeId: string;
        code: string;
    }): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/email/verify`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                code: payload.code,
            }),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async updatePassword(payload: {
        currentPassword: string;
        newPassword: string;
        confirmation: string;
    }): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/password`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
                password: payload.newPassword,
                password_confirmation: payload.confirmation,
            }),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async requestEnableOtp(payload: {
        currentPassword: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/request-enable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async confirmEnableOtp(payload: {
        challengeId: string;
        code: string;
    }): Promise<{ message: string; email_otp_enabled: boolean }> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/confirm-enable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                code: payload.code,
            }),
        });

        return this.handleResponse<{
            message: string;
            email_otp_enabled: boolean;
        }>(response);
    }

    public async requestDisableOtp(payload: {
        currentPassword: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/request-disable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async confirmDisableOtp(payload: {
        challengeId: string;
        code: string;
    }): Promise<{ message: string; email_otp_enabled: boolean }> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/confirm-disable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                code: payload.code,
            }),
        });

        return this.handleResponse<{
            message: string;
            email_otp_enabled: boolean;
        }>(response);
    }

    public async resendSecurityOtp(payload: {
        challengeId: string;
        purpose: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/resend`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                purpose: payload.purpose,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async revokeSession(
        sessionId: string,
    ): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/sessions/${encodeURIComponent(sessionId)}`;
        const response = await this.fetchFn(url, {
            method: 'DELETE',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async revokeOtherSessions(payload: {
        currentPassword: string;
    }): Promise<{ message: string; revoked_count?: number }> {
        const url = `${this.baseUrl}/api/v1/account/sessions/revoke-others`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
            }),
        });

        return this.handleResponse<{
            message: string;
            revoked_count?: number;
        }>(response);
    }

    public async revokeTrustedDevice(
        deviceId: string,
    ): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/trusted-devices/${encodeURIComponent(deviceId)}`;
        const response = await this.fetchFn(url, {
            method: 'DELETE',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async markDeviceLost(
        deviceId: string,
    ): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/trusted-devices/${encodeURIComponent(deviceId)}/lost`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async revokeAllTrustedDevices(): Promise<{
        message: string;
        revoked_count?: number;
    }> {
        const url = `${this.baseUrl}/api/v1/account/trusted-devices/revoke-all`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{
            message: string;
            revoked_count?: number;
        }>(response);
    }

    public async getAccountActivity(params?: {
        page?: number;
        perPage?: number;
    }): Promise<SecurityActivityResponse> {
        const searchParams = new URLSearchParams();

        if (params?.page) {
            searchParams.set('page', String(params.page));
        }

        if (params?.perPage) {
            searchParams.set('per_page', String(params.perPage));
        }

        const qs = searchParams.toString();
        const url = `${this.baseUrl}/api/v1/account/activity${qs ? `?${qs}` : ''}`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        if (!response.ok) {
            return this.handleResponse<SecurityActivityResponse>(response);
        }

        const body = (await response.json()) as any;

        if (Array.isArray(body)) {
            return {
                data: body,
                current_page: params?.page ?? 1,
                last_page: 1,
                prev_page_url: null,
                next_page_url: null,
                total: body.length,
            };
        }

        return {
            data: Array.isArray(body?.data) ? body.data : [],
            current_page: Number(body?.current_page) || 1,
            last_page: Number(body?.last_page) || 1,
            prev_page_url: body?.prev_page_url ?? null,
            next_page_url: body?.next_page_url ?? null,
            total: Number(body?.total) || 0,
        };
    }
}
