import type { HttpResponse } from '@inertiajs/core';

const UNAUTHENTICATED = 401;

/**
 * For checks the app makes by itself. A failed one leaves the page, unsaved
 * work and the SOS strip alone: without this, Inertia lays the server's error
 * over them. Only a lost session goes on, to the sign-in page.
 */
export const keepPageOnFailure = {
    onHttpException: ({ status }: Pick<HttpResponse, 'status'>) =>
        status === UNAUTHENTICATED ? undefined : (false as const),
    onNetworkError: () => false as const,
};
