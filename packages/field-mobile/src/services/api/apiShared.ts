import type { DispatchJob, User } from '../../types/index';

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
