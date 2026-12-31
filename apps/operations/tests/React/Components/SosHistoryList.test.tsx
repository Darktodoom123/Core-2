import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatSosTimestamp } from '@/components/sos/sos-helpers';
import { SosHistoryPanel } from '@/components/sos/sos-history-panel';
import { useSosHistory } from '@/components/sos/use-sos-history';
import { REVERSED_DAYS_MESSAGE } from '@/lib/export-copy';
import type { SosIncidentViewModel } from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({ router: { post: vi.fn() } }));
vi.mock('@/components/sos/sos-precise-map', () => ({ default: () => null }));

const PER_PAGE = 25;
const RECEIVED_AT = '2026-12-23T02:15:00Z';
const CLOSED_AT = '2026-12-23T02:17:00Z';

function closedIncident(
    name: string,
    overrides: Partial<SosIncidentViewModel> = {},
): SosIncidentViewModel {
    return {
        id: `sos-${name}`,
        reference: `SOS-${name}`,
        category: { value: 'site_accident', label: 'Site accident' },
        status: { value: 'resolved', label: 'Resolved' },
        note: null,
        worker: { id: 7, name, phone: null },
        received_at: RECEIVED_AT,
        device_activated_at: null,
        escalation_due_at: null,
        escalated_at: null,
        acknowledged_at: null,
        acknowledged_by: null,
        resolved_at: CLOSED_AT,
        resolved_by: null,
        resolution_code: 'worker_safe',
        resolution_code_label: 'Worker safe',
        resolution_notes: null,
        cancelled_at: null,
        cancellation_reason: null,
        dispatch: null,
        asset: null,
        location: null,
        delivery_attempts: [],
        can_acknowledge: false,
        can_resolve: false,
        can_cancel: false,
        ...overrides,
    };
}

interface Reply {
    status?: number;
    names?: string[];
    page?: number;
    lastPage?: number;
    total?: number;
}

function response({
    status = 200,
    names = [],
    page = 1,
    lastPage = 1,
    total = names.length,
}: Reply) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => ({
            data: names.map((name) => closedIncident(name)),
            meta: {
                current_page: page,
                last_page: lastPage,
                per_page: PER_PAGE,
                total,
            },
            counts: { all: total, active: 0, resolved: total, cancelled: 0 },
        }),
    };
}

const fetchMock = vi.fn();

/** What the last request asked for. */
const asked = () =>
    new URL(String(fetchMock.mock.calls.at(-1)![0]), 'http://localhost')
        .searchParams;

const reply = (answer: Reply) =>
    fetchMock.mockImplementationOnce(async () => response(answer));

/** An answer that arrives when the test says so. */
function heldReply() {
    let answer: (value: Reply) => void = () => {};
    fetchMock.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                answer = (value) => resolve(response(value));
            }),
    );

    return (value: Reply) => act(async () => answer(value));
}

function History({ revision = 'r1' }: { revision?: string }) {
    return (
        <SosHistoryPanel history={useSosHistory({ revision })} linked={null} />
    );
}

const list = () => screen.findByRole('list', { name: 'Past SOS incidents' });
const row = async (name: string) =>
    within(await list()).findByRole('button', { name: new RegExp(name) });

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('SOS history list', () => {
    it('names the time on a row as the time it was closed', async () => {
        reply({ names: ['Ana'] });
        render(<History />);

        expect(await row('Ana')).toHaveTextContent(
            `Closed ${formatSosTimestamp(CLOSED_AT)}`,
        );
    });

    it('explains days that are back to front and does not ask the server for them', async () => {
        fetchMock.mockImplementation(async () => response({ names: ['Ana'] }));
        render(<History />);
        await row('Ana');

        fireEvent.change(screen.getByLabelText('Received from'), {
            target: { value: '2026-12-20' },
        });
        await waitFor(() => expect(asked().get('from')).toBe('2026-12-20'));
        const requests = fetchMock.mock.calls.length;
        const to = screen.getByLabelText('Received to');
        fireEvent.change(to, { target: { value: '2026-12-10' } });

        expect(screen.getByRole('alert')).toHaveTextContent(
            REVERSED_DAYS_MESSAGE,
        );
        expect(to).toHaveAttribute('aria-invalid', 'true');
        expect(fetchMock).toHaveBeenCalledTimes(requests);

        fireEvent.change(to, { target: { value: '2026-12-24' } });
        await waitFor(() => expect(asked().get('to')).toBe('2026-12-24'));
        expect(asked().get('from')).toBe('2026-12-20');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        await row('Ana');
    });

    it('offers Try again after a server error and shows the list when that works', async () => {
        reply({ status: 500 });
        reply({ names: ['Ana'] });
        render(<History />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'SOS history could not be loaded',
        );
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        await row('Ana');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('offers Try again when there is no connection', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        render(<History />);

        expect(
            await screen.findByRole('button', { name: 'Try again' }),
        ).toBeVisible();
    });

    it('says so without Try again when the person has no access', async () => {
        reply({ status: 403 });
        render(<History />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'You do not have access to SOS history',
        );
        expect(
            screen.queryByRole('button', { name: 'Try again' }),
        ).not.toBeInTheDocument();
    });

    it('drops an answer that arrives after the filter changed', async () => {
        const answerFirst = heldReply();
        reply({ names: ['Newest'] });
        render(<History />);

        fireEvent.click(screen.getByRole('button', { name: /^Resolved/ }));
        await row('Newest');
        expect(asked().get('outcome')).toBe('resolved');
        await answerFirst({ names: ['Outdated'] });

        expect(await list()).toHaveTextContent('Newest');
        expect(await list()).not.toHaveTextContent('Outdated');
    });

    it('goes to the next page and back', async () => {
        const first = { names: ['Ana'], lastPage: 2, total: 26 };
        reply(first);
        reply({ names: ['Zed'], page: 2, lastPage: 2, total: 26 });
        reply(first);
        render(<History />);
        await row('Ana');
        expect(screen.getByText('1–25 of 26 incidents')).toBeVisible();
        expect(
            screen.getByRole('button', { name: 'Previous page' }),
        ).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        await row('Zed');
        expect(asked().get('page')).toBe('2');
        expect(screen.getByText('26–26 of 26 incidents')).toBeVisible();
        expect(
            screen.getByRole('button', { name: 'Next page' }),
        ).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
        await row('Ana');
        expect(asked().get('page')).toBeNull();
    });

    it('shows the last page that is left when the open page became empty', async () => {
        const first = { names: ['Ana'], lastPage: 2, total: 26 };
        reply(first);
        reply({ names: ['Zed'], page: 2, lastPage: 2, total: 26 });
        const { rerender } = render(<History />);
        await row('Ana');
        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        await row('Zed');

        reply({ names: [], page: 2, lastPage: 1, total: 25 });
        reply({ names: ['Ana'], total: 25 });
        rerender(<History revision="r2" />);

        await row('Ana');
        expect(asked().get('page')).toBeNull();
        expect(screen.getByText('25 incidents')).toBeVisible();
        expect(
            screen.queryByText('No past SOS incidents recorded'),
        ).not.toBeInTheDocument();
    });

    it('asks again when an incident changes and keeps the rows until the answer', async () => {
        reply({ names: ['Ana'] });
        const { rerender } = render(<History />);
        await row('Ana');

        const answer = heldReply();
        rerender(<History revision="r2" />);
        expect(await list()).toHaveAttribute('aria-busy', 'true');
        expect(await list()).toHaveTextContent('Ana');

        await answer({ names: ['Ben', 'Ana'] });
        await row('Ben');
        expect(await list()).not.toHaveAttribute('aria-busy');
        expect(within(await list()).getAllByRole('listitem')).toHaveLength(2);
    });
});
