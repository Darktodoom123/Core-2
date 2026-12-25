import type { ApiErrorResponse } from '../../types/index';
import { getAppUpdateDiagnostics } from '../appUpdates';
import { rawAppVersion } from '../appVersion';
import { ApiClientError, withRequestTimeout } from './apiShared';
import type { ApiClientConfig } from './apiShared';

// Base of the FieldApiClient chain: config, token refresh, request headers (including
// Idempotency-Key / X-Command-Id) and response handling (including 429 Retry-After).
export class FieldApiBase {
    protected baseUrl: string;
    private getToken: () => string | null;
    protected fetchFn: typeof fetch;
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

    protected getClientVersionHeaders(): Record<string, string> {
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

    protected async handleResponse<T>(response: Response): Promise<T> {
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
}
