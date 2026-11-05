import type { FieldApiClient } from '../services/apiClient';
import type { OutboxProcessResult } from '../services/commandOutbox';

/** The background task sends at most once in this long. */
export const BACKGROUND_DRAIN_MIN_INTERVAL_MS = 60_000;

export type BackgroundDrainOutcome =
    | { status: 'ran'; result: OutboxProcessResult }
    | {
          status: 'skipped';
          reason: 'offline' | 'no_token' | 'throttled' | 'busy';
      }
    | { status: 'failed'; error: unknown };

export interface BackgroundOutboxDrainDependencies {
    getToken: () => Promise<string | null>;
    isOnline: () => Promise<boolean>;
    createClient: (token: string) => FieldApiClient;
    outbox: {
        processQueue: (client: FieldApiClient) => Promise<OutboxProcessResult>;
    };
    now?: () => number;
    minIntervalMs?: number;
}

/**
 * Sends saved actions while the screen is not running the sync, using the
 * stored sign-in. It never signs the user out: an expired sign-in leaves the
 * actions saved, and the screen asks for a new sign-in when it opens.
 */
export function createBackgroundOutboxDrain(
    dependencies: BackgroundOutboxDrainDependencies,
): () => Promise<BackgroundDrainOutcome> {
    const now = dependencies.now ?? Date.now;
    const minIntervalMs =
        dependencies.minIntervalMs ?? BACKGROUND_DRAIN_MIN_INTERVAL_MS;
    let running = false;
    let lastStartedAt: number | null = null;

    return async (): Promise<BackgroundDrainOutcome> => {
        if (running) {
            return { status: 'skipped', reason: 'busy' };
        }

        running = true;

        try {
            if (
                lastStartedAt !== null &&
                now() - lastStartedAt < minIntervalMs
            ) {
                return { status: 'skipped', reason: 'throttled' };
            }

            if (!(await dependencies.isOnline())) {
                return { status: 'skipped', reason: 'offline' };
            }

            const token = await dependencies.getToken();

            if (!token) {
                return { status: 'skipped', reason: 'no_token' };
            }

            lastStartedAt = now();

            const result = await dependencies.outbox.processQueue(
                dependencies.createClient(token),
            );

            return { status: 'ran', result };
        } catch (error: unknown) {
            return { status: 'failed', error };
        } finally {
            running = false;
        }
    };
}
