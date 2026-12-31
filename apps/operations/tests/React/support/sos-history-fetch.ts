import { vi } from 'vitest';
import type { SosIncidentViewModel } from '@/types/workspace';

const PER_PAGE = 25;

function outcomeOf(incident: SosIncidentViewModel) {
    return ['resolved', 'cancelled'].includes(incident.status.value)
        ? incident.status.value
        : 'active';
}

/** What the server would answer for one history address. */
export function sosHistoryAnswer(
    incidents: SosIncidentViewModel[],
    address: string,
) {
    const params = new URL(address, 'http://localhost').searchParams;
    const search = (params.get('search') ?? '').toLowerCase();
    const outcome = params.get('outcome') ?? 'all';
    const found = incidents.filter((incident) =>
        incident.worker.name.toLowerCase().includes(search),
    );
    const shown = found.filter(
        (incident) => outcome === 'all' || outcomeOf(incident) === outcome,
    );
    const page = Number(params.get('page') ?? 1);
    const rows = shown.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const count = (value: string) =>
        found.filter((incident) => outcomeOf(incident) === value).length;

    return {
        data: rows,
        meta: {
            current_page: page,
            last_page: Math.max(1, Math.ceil(shown.length / PER_PAGE)),
            per_page: PER_PAGE,
            total: shown.length,
        },
        counts: {
            all: found.length,
            active: count('active'),
            resolved: count('resolved'),
            cancelled: count('cancelled'),
        },
    };
}

export function stubSosHistory(incidents: SosIncidentViewModel[]) {
    const fetchMock = vi.fn(async (address: string) => ({
        ok: true,
        status: 200,
        json: async () => sosHistoryAnswer(incidents, address),
    }));
    vi.stubGlobal('fetch', fetchMock);

    return fetchMock;
}
