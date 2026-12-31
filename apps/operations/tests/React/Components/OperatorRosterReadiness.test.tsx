import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperatorRoster } from '@/components/workspace/assign/roster/operator-roster';
import type { OperatorRosterViewModel } from '@/types/workspace-dispatch';
import {
    commitment,
    hours,
    operatorRow,
    rosterPage,
} from '../support/operator-roster';

const get = vi.fn();
let pageUrl = '/?view=assign';

vi.mock('@inertiajs/react', () => ({
    Link: ({ children, href, ...props }: ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    router: { get: (...args: unknown[]) => get(...args), replace: vi.fn() },
    usePage: () => ({ url: pageUrl, props: {} }),
}));

type Options = {
    only: string[];
    preserveState: boolean;
    preserveScroll: boolean;
    onSuccess: (page: unknown) => void;
    onNetworkError: () => void;
    onHttpException: () => boolean | void;
    onFinish: () => void;
};

const lastRequest = () => {
    const [url, , options] = get.mock.calls.at(-1) as [string, object, Options];

    return { url: new URL(url, 'http://localhost'), options };
};

function goTo(url: string) {
    pageUrl = url;
    window.history.replaceState({}, '', url);
}

const roster = () =>
    within(screen.getByRole('region', { name: 'Operator list' }));
const bodyRows = () => roster().getAllByRole('row').slice(1);
const view = (operators: OperatorRosterViewModel | null | undefined) => (
    <OperatorRoster operators={operators} canViewReports />
);

const mixed = () =>
    rosterPage(
        [
            operatorRow(4, 'Uncertified Person', {
                credential_summaries: [],
                has_credentials: false,
                readiness: {
                    state: 'blocked',
                    reason: 'No operator certification or driver licence recorded',
                    roles: [],
                },
            }),
            operatorRow(1, 'Ready Person', { hos_summary: hours(9.6) }),
            operatorRow(2, 'Unrecorded Person', {
                availability_status: null,
                availability: { value: 'not_recorded', label: 'Not recorded' },
                readiness: {
                    state: 'check',
                    reason: 'Availability not recorded',
                    roles: [],
                },
                hos_summary: hours(10.5),
            }),
            operatorRow(3, 'Leave Person', {
                availability_status: 'on_leave',
                availability: { value: 'on_leave', label: 'On leave' },
                readiness: {
                    state: 'unavailable',
                    reason: 'On leave',
                    roles: [],
                },
            }),
        ],
        { total: 4, roster_total: 4 },
        { all: 4, blocked: 1, ready: 1, check: 1, unavailable: 1 },
    );

describe('Operator roster', () => {
    beforeEach(() => {
        get.mockReset();
        goTo('/?view=assign');
        window.innerWidth = 1440;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('says which role is left when the other one is ruled out', () => {
        const role = (
            type: 'crane_operator' | 'driver',
            label: string,
            eligible: boolean,
        ) => ({
            type,
            label,
            eligible,
            reason: eligible ? null : 'Operator certification has expired',
        });

        render(
            view(
                rosterPage([
                    operatorRow(1, 'Driver Only', {
                        readiness: {
                            state: 'ready',
                            reason: null,
                            roles: [
                                role('crane_operator', 'Crane operator', false),
                                role('driver', 'Driver', true),
                            ],
                        },
                    }),
                    operatorRow(2, 'Both Roles'),
                ]),
            ),
        );

        const row = (name: string) =>
            roster().getByRole('button', { name }).closest('tr');
        expect(row('Driver Only')).toHaveTextContent(
            'Can be assigned as: Driver',
        );
        expect(row('Both Roles')).not.toHaveTextContent('Can be assigned as');
    });

    it('lists operators in the server order with state, reason, certificate and hours', () => {
        render(view(mixed()));
        const rows = bodyRows().filter((row) =>
            within(row).queryByRole('button'),
        );

        expect(rows).toHaveLength(4);
        expect(rows[0]).toHaveTextContent('Uncertified Person');
        expect(rows[0]).toHaveTextContent('Operator');
        expect(rows[0]).toHaveTextContent('Blocked');
        expect(rows[0]).toHaveTextContent(
            'No operator certification or driver licence recorded',
        );
        expect(rows[0]).toHaveTextContent('No certificate recorded');
        expect(rows[1]).toHaveTextContent('Ready to assign');
        expect(rows[1]).toHaveTextContent(
            'TESDA NC II Mobile Crane Operation · valid until',
        );
        expect(rows[1]).toHaveTextContent(
            'Hours today: 9.6 of 10 h · near the limit',
        );
        expect(rows[1]).toHaveTextContent('No jobs this day');
        expect(rows[2]).toHaveTextContent('Check availability first');
        expect(rows[2]).toHaveTextContent('Availability not recorded');
        expect(rows[2]).toHaveTextContent(
            'Hours today: 10.5 of 10 h · limit reached',
        );
        expect(rows[2]).not.toHaveTextContent('Ready to assign');
        expect(rows[3]).toHaveTextContent('On leave or unavailable');
        expect(rows[3]).toHaveTextContent(
            'Availability recorded now: On leave',
        );
        expect(document.body).not.toHaveTextContent('#');
    });

    it('takes every number from the server and names its scope', () => {
        const { rerender } = render(
            view(
                rosterPage(
                    [operatorRow(1, 'Ready Person')],
                    { total: 30, roster_total: 30, last_page: 2, to: 25 },
                    {
                        all: 30,
                        ready: 22,
                        blocked: 3,
                        check: 4,
                        unavailable: 1,
                    },
                ),
            ),
        );

        expect(
            screen.getByRole('button', { name: 'All (30)' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Blocked (3)' }),
        ).toBeVisible();
        expect(
            screen.getByRole('button', { name: 'Ready to assign (22)' }),
        ).toBeVisible();
        expect(screen.getByText('1–25 of 30 operators')).toBeVisible();

        goTo('/?view=assign&operator_state=unavailable');
        rerender(
            view(
                rosterPage(
                    [operatorRow(3, 'Leave Person')],
                    { total: 1, roster_total: 30, state: 'unavailable' },
                    {
                        all: 30,
                        ready: 22,
                        blocked: 3,
                        check: 4,
                        unavailable: 1,
                    },
                ),
            ),
        );

        expect(screen.getByText('1 of 30 operators')).toBeVisible();
        expect(screen.queryByText('30 operators')).not.toBeInTheDocument();
        expect(screen.queryByText(/field operator/)).not.toBeInTheDocument();
    });

    it('asks the server for a state, a page and a debounced search, keeping the last list', () => {
        vi.useFakeTimers();
        const page = rosterPage([operatorRow(1, 'Ready Person')], {
            total: 30,
            roster_total: 30,
            last_page: 2,
        });
        const { rerender } = render(view(page));

        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        expect(lastRequest().url.searchParams.get('operator_page')).toBe('2');
        expect(lastRequest().options).toMatchObject({
            only: ['operators'],
            preserveState: true,
            preserveScroll: true,
        });
        expect(roster().getByText('Ready Person')).toBeVisible();
        expect(screen.getByText(/Refreshing…/)).toBeVisible();

        fireEvent.click(screen.getByRole('button', { name: /^Blocked/ }));
        expect(lastRequest().url.searchParams.get('operator_state')).toBe(
            'blocked',
        );
        expect(lastRequest().url.searchParams.has('operator_page')).toBe(false);

        get.mockClear();
        const box = screen.getByRole('searchbox', { name: 'Search operators' });
        fireEvent.change(box, { target: { value: 'cr' } });
        act(() => void vi.advanceTimersByTime(100));
        fireEvent.change(box, { target: { value: 'crane ' } });
        expect(get).not.toHaveBeenCalled();
        act(() => void vi.advanceTimersByTime(400));

        expect(get).toHaveBeenCalledTimes(1);
        expect(lastRequest().url.searchParams.get('operator_search')).toBe(
            'crane',
        );
        expect(lastRequest().url.searchParams.get('operator_state')).toBe(
            'blocked',
        );
        expect(box).toHaveValue('crane ');
        rerender(view(page));
        expect(roster().getByText('Ready Person')).toBeVisible();
    });

    it('keeps what is still being typed when the earlier search arrives', () => {
        vi.useFakeTimers();
        const all = rosterPage([operatorRow(1, 'Ready Person')]);
        const { rerender } = render(view(all));
        const box = screen.getByRole('searchbox', { name: 'Search operators' });

        fireEvent.change(box, { target: { value: 'rea' } });
        act(() => void vi.advanceTimersByTime(400));
        const request = lastRequest();
        fireEvent.change(box, { target: { value: 'ready' } });
        goTo(request.url.pathname + request.url.search);
        act(() => {
            rerender(
                view(
                    rosterPage([operatorRow(1, 'Ready Person')], {
                        search: 'rea',
                    }),
                ),
            );
            request.options.onFinish();
        });

        expect(box).toHaveValue('ready');
        act(() => void vi.advanceTimersByTime(400));
        expect(lastRequest().url.searchParams.get('operator_search')).toBe(
            'ready',
        );

        // Back, or a link, still moves the box to the address.
        goTo('/?view=assign&operator_search=zed');
        rerender(view(all));
        expect(box).toHaveValue('zed');
    });

    it('never lets an answer for older filters replace the list, and asks again', () => {
        const all = rosterPage([operatorRow(1, 'Ready Person')], {
            total: 1,
            roster_total: 2,
        });
        const { rerender } = render(view(all));

        fireEvent.click(screen.getByRole('button', { name: /^Blocked/ }));
        const blocked = rosterPage(
            [
                operatorRow(4, 'Uncertified Person', {
                    readiness: {
                        state: 'blocked',
                        reason: 'Account is suspended',
                        roles: [],
                    },
                }),
            ],
            { state: 'blocked', roster_total: 2 },
        );
        const filtered = lastRequest();
        goTo(filtered.url.pathname + filtered.url.search);
        act(() => {
            rerender(view(blocked));
            filtered.options.onFinish();
        });
        expect(roster().getByText('Uncertified Person')).toBeVisible();

        get.mockClear();
        rerender(view({ ...all }));

        expect(roster().getByText('Uncertified Person')).toBeVisible();
        expect(roster().queryByText('Ready Person')).not.toBeInTheDocument();
        expect(get).toHaveBeenCalledTimes(1);
        expect(lastRequest().url.searchParams.get('operator_state')).toBe(
            'blocked',
        );
    });

    it('judges the chosen date without snapping the date box back', () => {
        const { rerender } = render(
            view(
                rosterPage([
                    operatorRow(1, 'Ready Person', {
                        hos_summary: hours(9.5),
                        commitments: [commitment(7, 'DSP-7')],
                    }),
                ]),
            ),
        );
        const date = screen.getByLabelText('Roster date');
        expect(date).toHaveValue('2026-12-29');
        expect(roster().getByRole('link', { name: 'DSP-7' })).toHaveAttribute(
            'href',
            '/operations/dispatch-jobs/7?return_to=%2F%3Fview%3Dassign',
        );

        fireEvent.change(date, { target: { value: '2027-01-05' } });

        expect(date).toHaveValue('2027-01-05');
        expect(lastRequest().url.searchParams.get('operator_date')).toBe(
            '2027-01-05',
        );
        // Until the answer arrives the list is still the earlier day's.
        expect(
            roster().getByRole('columnheader', { name: /29 Dec/ }),
        ).toBeVisible();

        const request = lastRequest();
        goTo(request.url.pathname + request.url.search);
        act(() => {
            rerender(
                view(
                    rosterPage(
                        [
                            operatorRow(1, 'Ready Person', {
                                availability_status: 'assigned',
                                availability: {
                                    value: 'assigned',
                                    label: 'Assigned',
                                },
                                readiness: {
                                    state: 'check',
                                    reason: 'Availability recorded as assigned',
                                    roles: [],
                                },
                                hos_summary: hours(9.5),
                            }),
                        ],
                        { date: '2027-01-05', is_today: false },
                    ),
                ),
            );
            request.options.onFinish();
        });

        const row = bodyRows().at(-1) as HTMLElement;
        expect(row).toHaveTextContent('Availability recorded now: Assigned');
        expect(row).toHaveTextContent('No jobs this day');
        expect(row).toHaveTextContent('Hours today: 9.5 of 10 h');
        expect(
            roster().getByRole('columnheader', { name: /5 Jan/ }),
        ).toBeVisible();
        expect(date).toHaveValue('2027-01-05');
    });

    it('reads the filters from the address', () => {
        goTo(
            '/?view=assign&operator_search=Rico&operator_state=ready&operator_date=2027-01-05',
        );
        render(
            view(
                rosterPage([operatorRow(1, 'Rico')], {
                    search: 'Rico',
                    state: 'ready',
                    date: '2027-01-05',
                    is_today: false,
                    roster_total: 9,
                }),
            ),
        );

        expect(
            screen.getByRole('searchbox', { name: 'Search operators' }),
        ).toHaveValue('Rico');
        expect(
            screen.getByRole('button', { name: /^Ready to assign/ }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByLabelText('Roster date')).toHaveValue('2027-01-05');
        expect(screen.getByText('1 of 9 operators')).toBeVisible();
        expect(get).not.toHaveBeenCalled();
    });

    it('shows loading, no permission, empty and filtered-empty as different things', () => {
        const { rerender } = render(view(undefined));
        expect(screen.getByText('Loading operators…')).toBeVisible();

        rerender(view(null));
        expect(
            screen.getByText(
                'You do not have permission to view the operator list.',
            ),
        ).toBeVisible();

        rerender(view(rosterPage([])));
        expect(screen.getByText(/No operators yet/)).toBeVisible();

        goTo('/?view=assign&operator_search=zz');
        rerender(
            view(rosterPage([], { search: 'zz', total: 0, roster_total: 3 })),
        );
        expect(screen.getByText(/No operator matches/)).toBeVisible();
        expect(screen.getByText('0 of 3 operators')).toBeVisible();

        fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
        expect(lastRequest().url.searchParams.has('operator_search')).toBe(
            false,
        );
    });

    it('keeps the list and offers a retry when the server cannot be reached', () => {
        render(
            view(
                rosterPage([operatorRow(1, 'Ready Person')], {
                    total: 1,
                    roster_total: 1,
                }),
            ),
        );
        fireEvent.click(screen.getByRole('button', { name: /^Blocked/ }));

        act(() => {
            lastRequest().options.onNetworkError();
            lastRequest().options.onFinish();
        });

        expect(screen.getByRole('alert')).toHaveTextContent(
            'The operator list could not be updated',
        );
        expect(roster().getByText('Ready Person')).toBeVisible();
        get.mockClear();
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(lastRequest().url.searchParams.get('operator_state')).toBe(
            'blocked',
        );
    });
});
