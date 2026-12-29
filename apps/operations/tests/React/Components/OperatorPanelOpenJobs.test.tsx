import { router } from '@inertiajs/react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperatorRoster } from '@/components/workspace/assign/roster/operator-roster';
import {
    commitment,
    hours,
    operatorRow,
    rosterPage,
} from '../support/operator-roster';

let pageUrl = '/?view=assign&operator_search=Rico';

vi.mock('@inertiajs/react', () => ({
    Link: ({ children, href, ...props }: ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    router: { get: vi.fn(), push: vi.fn(), replace: vi.fn() },
    usePage: () => ({ url: pageUrl, props: {} }),
}));

const rico = operatorRow(14, 'Rico Mendoza', {
    hos_summary: hours(560.1, { is_stale: true }),
    commitments: [commitment(77, 'DSP-77')],
});
const listed = () => rosterPage([rico], { search: 'Rico', roster_total: 5 });
const view = (canViewReports = true) => (
    <OperatorRoster operators={listed()} canViewReports={canViewReports} />
);
const panel = () =>
    within(screen.getByRole('region', { name: 'Rico Mendoza details' }));

const openJob = (id: number, values: Record<string, unknown> = {}) => ({
    id,
    reference: `DSP-${id}`,
    title: `Lift ${id}`,
    client: 'Acme Builders',
    site: 'Pasig yard',
    starts_at: '2027-01-05T08:00:00+08:00',
    ends_at: '2027-01-05T17:00:00+08:00',
    needs: '1 crane operator',
    eligible: true,
    reason: null,
    assignment_type: 'crane_operator',
    ...values,
});

const answer = (status: number, body: unknown) => ({
    ok: status < 400,
    status,
    json: async () => body,
});

describe('Operator panel', () => {
    beforeEach(() => {
        window.innerWidth = 1440;
        window.history.replaceState({}, '', pageUrl);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('states readiness once, then qualifications, hours, the day and the action', () => {
        render(view());
        const text = screen.getByRole('region', {
            name: 'Rico Mendoza details',
        }).textContent as string;
        const order = [
            'Readiness',
            'Qualifications',
            'Hours today',
            'Jobs on',
            'Assign to a job',
        ].map((heading) => text.indexOf(heading));

        expect(order.every((at) => at >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        expect(panel().getAllByText('Ready to assign')).toHaveLength(1);
        expect(
            panel().getByText('Can be assigned as: Crane operator'),
        ).toBeVisible();
        expect(panel().getByText('Verified')).toBeVisible();
        expect(panel().getByText(/Unclosed shift \(>24 h\)/)).toBeVisible();
        expect(text).not.toMatch(/560\.1|#|read-only/i);
        expect(panel().getByRole('link', { name: /DSP-77/ })).toHaveAttribute(
            'href',
            '/operations/dispatch-jobs/77?return_to=%2F%3Fview%3Dassign%26operator_search%3DRico',
        );
        expect(
            panel().getByRole('link', { name: 'All hours for Rico' }),
        ).toHaveAttribute(
            'href',
            '/?view=reports&report=hours&operator_id=14&days=all',
        );
        expect(
            screen.queryByRole('button', { name: 'Open full' }),
        ).not.toBeInTheDocument();
    });

    it('offers no hours link to someone without Reports', () => {
        render(view(false));

        expect(
            panel().queryByRole('link', { name: /All hours/ }),
        ).not.toBeInTheDocument();
    });

    it('opens over the list on a phone, only when a person is picked', () => {
        window.innerWidth = 390;
        render(view());

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Rico Mendoza/ }));

        expect(
            within(screen.getByRole('dialog')).getByRole('button', {
                name: 'Assign to a job',
            }),
        ).toBeVisible();
    });

    it('moves the keyboard to the details, but leaves a mouse where it is', () => {
        render(view());
        const row = screen.getByRole('button', { name: /Rico Mendoza/ });

        row.focus();
        fireEvent.click(row, { detail: 1 });
        expect(row).toHaveFocus();
        fireEvent.click(row, { detail: 0 });
        expect(panel().getByRole('heading', { level: 2 })).toHaveFocus();
    });

    it('gives the phone sheet its own step for Back, and shows it from the address', () => {
        window.innerWidth = 390;
        const first = render(view());
        fireEvent.click(screen.getByRole('button', { name: /Rico Mendoza/ }));

        expect(vi.mocked(router.push).mock.calls[0][0]).toMatchObject({
            url: expect.stringContaining('operator_open=14'),
            preserveState: true,
        });
        first.unmount();

        const before = pageUrl;
        pageUrl = `${before}${before.includes('?') ? '&' : '?'}operator_open=14`;
        render(view());
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /^Close/ }));
        expect(router.replace).toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        pageUrl = before;
    });

    it('keeps the phone sheet open under the jobs dialog', async () => {
        window.innerWidth = 390;
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(answer(200, { data: [], total: 0 })),
        );
        render(view());
        fireEvent.click(screen.getByRole('button', { name: /Rico Mendoza/ }));
        const trigger = screen.getByRole('button', {
            name: 'Assign to a job',
        });
        trigger.focus();
        fireEvent.click(trigger);
        const empty = await screen.findByText('No open job needs this person');
        expect(screen.getAllByRole('dialog')).toHaveLength(2);

        fireEvent.pointerDown(empty);
        fireEvent.click(empty);
        expect(screen.getAllByRole('dialog')).toHaveLength(2);

        fireEvent.keyDown(document.activeElement ?? document.body, {
            key: 'Escape',
        });

        await waitFor(() =>
            expect(screen.getAllByRole('dialog')).toHaveLength(1),
        );
        expect(
            screen.queryByText('No open job needs this person'),
        ).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });

    it('lists open jobs soonest first and opens the picker with this person', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            answer(200, {
                data: [
                    openJob(21),
                    openJob(22, {
                        eligible: false,
                        reason: 'Operator certification expires before this job.',
                    }),
                ],
                total: 25,
            }),
        );
        vi.stubGlobal('fetch', fetchMock);
        render(view());
        const trigger = panel().getByRole('button', {
            name: 'Assign to a job',
        });
        trigger.focus();
        fireEvent.click(trigger);
        const dialog = within(screen.getByRole('dialog'));

        expect(dialog.getByText('Loading open jobs…')).toBeVisible();
        const link = await dialog.findByRole('link', { name: /DSP-21/ });
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/dispatch-resources/operators/14/open-jobs',
            expect.objectContaining({ credentials: 'same-origin' }),
        );
        expect(link).toHaveAttribute(
            'href',
            '/operations/dispatch-jobs/21?assign=1&personnel=14&assignment_type=crane_operator&return_to=%2F%3Fview%3Dassign%26operator_search%3DRico#crew-candidates',
        );
        expect(link).toHaveTextContent('1 crane operator');
        expect(link).toHaveTextContent('Acme Builders');
        expect(link).toHaveTextContent('Pasig yard');
        expect(link).toHaveTextContent(/08:00.*17:00|8:00.*5:00/);
        expect(
            dialog.queryByRole('link', { name: /DSP-22/ }),
        ).not.toBeInTheDocument();
        expect(
            dialog.getByText('Operator certification expires before this job.'),
        ).toBeVisible();
        expect(
            dialog.getByText('DSP-22 · Lift 22').closest('[aria-disabled]'),
        ).toHaveAttribute('aria-disabled', 'true');
        expect(dialog.getByText('2 of 25 open jobs shown')).toBeVisible();

        fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
        await waitFor(() =>
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        );
        expect(trigger).toHaveFocus();
    });

    it('says when no open job needs the person', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(answer(200, { data: [], total: 0 })),
        );
        render(view());
        fireEvent.click(
            panel().getByRole('button', { name: 'Assign to a job' }),
        );
        const dialog = within(screen.getByRole('dialog'));

        expect(
            await dialog.findByText('No open job needs this person'),
        ).toBeVisible();
        expect(
            dialog.getByRole('link', { name: 'Go to Dispatch' }),
        ).toHaveAttribute('href', '/?view=dispatch');
    });

    it('retries a failed load and does not offer a retry without permission', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(answer(500, {}))
            .mockResolvedValueOnce(
                answer(200, { data: [openJob(31)], total: 1 }),
            )
            .mockResolvedValue(answer(403, {}));
        vi.stubGlobal('fetch', fetchMock);
        render(view());
        fireEvent.click(
            panel().getByRole('button', { name: 'Assign to a job' }),
        );
        const dialog = within(screen.getByRole('dialog'));

        fireEvent.click(
            await dialog.findByRole('button', { name: 'Try again' }),
        );
        expect(
            await dialog.findByRole('link', { name: /DSP-31/ }),
        ).toBeVisible();

        fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
        await waitFor(() =>
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        );
        fireEvent.click(
            panel().getByRole('button', { name: 'Assign to a job' }),
        );
        const again = within(screen.getByRole('dialog'));

        expect(
            await again.findByText(
                'You do not have permission to assign people to jobs.',
            ),
        ).toBeVisible();
        expect(
            again.queryByRole('button', { name: 'Try again' }),
        ).not.toBeInTheDocument();
    });
});
