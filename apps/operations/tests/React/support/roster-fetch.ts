import { screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { WorkspaceUserViewModel } from '@/types/workspace';

const NEEDS = ['expired', 'revoked'];

/**
 * Answers `GET /operations/personnel-credentials` from a list of users, on one
 * page. The server's own search, counts and paging are tested in Pest.
 */
export function stubRosterFetch(users: WorkspaceUserViewModel[]) {
    const fetchMock = vi.fn(async (input: string) => {
        const query = new URL(input, 'http://localhost').searchParams;
        const needle = (query.get('search') ?? '').toLowerCase();
        const rows = users.flatMap((user) =>
            (user.credentials?.length ? user.credentials : [null]).map(
                (cred) => ({
                    user,
                    credential_id: cred?.id ?? null,
                    validity: cred ? cred.validity_status : 'missing',
                    text: `${user.name} ${cred?.credential_number ?? ''}`,
                }),
            ),
        );
        const searched = rows.filter((row) =>
            row.text.toLowerCase().includes(needle),
        );
        const group = (validity?: string) =>
            validity === 'missing' || NEEDS.includes(validity ?? '')
                ? 'needs_attention'
                : validity === 'expiring_soon'
                  ? 'expiring_soon'
                  : 'valid';
        const status = query.get('status') ?? 'all';
        const shown = searched.filter(
            (row) => status === 'all' || group(row.validity) === status,
        );
        const tally = (validity: string) =>
            rows.filter((row) => row.validity === validity).length;

        return {
            ok: true,
            json: async () => ({
                data: shown.map(({ user, credential_id }) => ({
                    user,
                    credential_id,
                })),
                meta: {
                    current_page: 1,
                    last_page: 1,
                    per_page: 25,
                    total: shown.length,
                },
                counts: {
                    all: searched.length,
                    needs_attention: searched.filter(
                        (row) => group(row.validity) === 'needs_attention',
                    ).length,
                    expiring_soon: searched.filter(
                        (row) => group(row.validity) === 'expiring_soon',
                    ).length,
                    valid: searched.filter(
                        (row) => group(row.validity) === 'valid',
                    ).length,
                },
                overview: {
                    people: users.length,
                    credentials: rows.length - tally('missing'),
                    expired: tally('expired'),
                    expiring_soon: tally('expiring_soon'),
                    missing: tally('missing'),
                },
                people: users.map((user) => ({
                    id: user.id,
                    name: user.name,
                    role_label: user.role_label ?? null,
                })),
            }),
        } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    return fetchMock;
}

/** The overview appears once the first page has arrived. */
export function rosterLoaded() {
    return screen.findByRole('region', { name: 'Personnel overview' });
}
