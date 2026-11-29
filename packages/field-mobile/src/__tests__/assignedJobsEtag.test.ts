import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ApiClientError, FieldApiClient } from '../services/apiClient';
import { JobsEtagTracker } from '../services/jobsEtag';
import type { DispatchJob } from '../types/index';

function clientAnswering(
    respond: (request: Headers) => Response,
    seen: { url?: string; headers?: Headers } = {},
): FieldApiClient {
    return new FieldApiClient({
        baseUrl: 'http://localhost:8000',
        getToken: () => 'field-token',
        fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
            seen.url = String(input);
            seen.headers = new Headers(init?.headers);

            return respond(seen.headers);
        }) as typeof fetch,
    });
}

const job = { id: 7, reference: 'DISP-007' } as DispatchJob;

describe('fetchAssignedJobsIfChanged', () => {
    test('asks for the full list when it holds no ETag', async () => {
        const seen: { url?: string; headers?: Headers } = {};
        const client = clientAnswering(
            () =>
                new Response(JSON.stringify({ data: [job] }), {
                    status: 200,
                    headers: { ETag: '"abc"' },
                }),
            seen,
        );

        const answer = await client.fetchAssignedJobsIfChanged(null);

        assert.equal(seen.url, 'http://localhost:8000/api/v1/dispatch-jobs');
        assert.equal(seen.headers?.get('if-none-match'), null);
        assert.deepEqual(answer, {
            status: 'ok',
            jobs: [job],
            etag: '"abc"',
        });
    });

    test('sends the ETag it holds and reads 304 as "nothing changed"', async () => {
        const seen: { url?: string; headers?: Headers } = {};
        const client = clientAnswering(
            () => new Response(null, { status: 304 }),
            seen,
        );

        const answer = await client.fetchAssignedJobsIfChanged('"abc"');

        assert.equal(seen.headers?.get('if-none-match'), '"abc"');
        assert.deepEqual(answer, { status: 'not_modified' });
    });

    test('takes the new list and ETag when the server sends one', async () => {
        const client = clientAnswering(
            () =>
                new Response(JSON.stringify({ data: [job] }), {
                    status: 200,
                    headers: { ETag: '"new"' },
                }),
        );

        assert.deepEqual(await client.fetchAssignedJobsIfChanged('"old"'), {
            status: 'ok',
            jobs: [job],
            etag: '"new"',
        });
    });

    test('works against a server that sends no ETag', async () => {
        const client = clientAnswering(
            () =>
                new Response(JSON.stringify({ data: [job] }), { status: 200 }),
        );

        assert.deepEqual(await client.fetchAssignedJobsIfChanged('"old"'), {
            status: 'ok',
            jobs: [job],
            etag: null,
        });
    });

    test('a 304 nobody asked for is an error, not an empty list', async () => {
        const client = clientAnswering(
            () => new Response(null, { status: 304 }),
        );

        await assert.rejects(
            client.fetchAssignedJobsIfChanged(null),
            (error: unknown) =>
                error instanceof ApiClientError && error.status === 304,
        );
    });

    test('still reports a rejected sign-in', async () => {
        const client = clientAnswering(
            () =>
                new Response(JSON.stringify({ message: 'Unauthenticated.' }), {
                    status: 401,
                }),
        );

        await assert.rejects(
            client.fetchAssignedJobsIfChanged('"abc"'),
            (error: unknown) =>
                error instanceof ApiClientError && error.status === 401,
        );
    });
});

describe('JobsEtagTracker', () => {
    test('gives the ETag back only for the very list it was learned with', () => {
        const tracker = new JobsEtagTracker();
        const fetched = [job];

        tracker.remember(fetched, '"abc"');

        assert.equal(tracker.etagFor(fetched), '"abc"');
    });

    test('gives no ETag for a list the app has since changed or replaced', () => {
        const tracker = new JobsEtagTracker();
        const fetched = [job];
        tracker.remember(fetched, '"abc"');

        assert.equal(tracker.etagFor([...fetched]), null);
        assert.equal(tracker.etagFor([]), null);
    });

    test('does not remember a missing ETag', () => {
        const tracker = new JobsEtagTracker();
        const fetched = [job];

        tracker.remember(fetched, null);

        assert.equal(tracker.etagFor(fetched), null);
    });
});
