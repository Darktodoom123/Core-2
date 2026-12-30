import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetDetailPane } from '@/components/workspace/fleet/fleet-detail-pane';
import { fleetAsset, fleetCapabilities } from '../fixtures/fleet-assets';

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ url: '/?view=assets', props: { auth: {} } }),
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        setData: vi.fn(),
        errors: {},
        processing: false,
        clearErrors: vi.fn(),
        setError: vi.fn(),
        reset: vi.fn(),
        post: vi.fn(),
        transform: vi.fn(),
    }),
    router: { get: vi.fn(), post: vi.fn(), replace: vi.fn(), reload: vi.fn() },
}));

const LOGS_URL = '/operations/equipment/assets/7/tower-crane-shift-logs';

const towerCrane = fleetAsset(7, 'TWR-7', { kind: 'tower_crane' });

function response(status: number, body: unknown): Response {
    return {
        ok: status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

function log(overrides: Record<string, unknown> = {}) {
    return {
        id: 1,
        shift_date: '2026-12-28T00:00:00.000000Z',
        shift_type: 'day',
        pre_climb_passed: true,
        pre_climb_harness_inspected: true,
        pre_climb_ladder_cleared: false,
        anemometer_verified: true,
        operating_hours: 7.5,
        lift_count: 24,
        free_slew_engaged: true,
        notes: 'Wind picked up after 3 pm.',
        operator: { id: 3, name: 'Ramon Cruz' },
        dispatch_job: { id: 31, reference: 'DSP-31' },
        ...overrides,
    };
}

function page(data: unknown[], current = 1, last = 1) {
    return response(200, {
        data,
        current_page: current,
        last_page: last,
        per_page: 25,
        total: last > 1 ? 30 : data.length,
    });
}

describe('Tower crane shift logs', () => {
    let answer: (url: string) => Response;
    let asked: string[];

    beforeEach(() => {
        asked = [];
        answer = () => page([log()]);
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string) => {
                if (url.includes('tower-crane-shift-logs')) {
                    asked.push(url);

                    return answer(url);
                }

                return response(404, {});
            }),
        );
    });

    afterEach(() => vi.unstubAllGlobals());

    function openInspections(asset = towerCrane) {
        render(
            <FleetDetailPane asset={asset} capabilities={fleetCapabilities} />,
        );
        fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));
    }

    const region = () =>
        screen.getByRole('region', { name: 'Tower crane shift logs' });

    it('lists what the operator recorded, only once Inspections is open', async () => {
        render(
            <FleetDetailPane
                asset={towerCrane}
                capabilities={fleetCapabilities}
            />,
        );
        expect(asked).toEqual([]);

        fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));

        const list = await screen.findByRole('list', { name: 'Shift logs' });
        expect(list).toHaveTextContent('Dec 28, 2026');
        expect(list).toHaveTextContent('Ramon Cruz');
        expect(list).toHaveTextContent('Ladder clearNo');
        expect(list).toHaveTextContent('Operating hours7.5');
        expect(list).toHaveTextContent('Lifts24');
        expect(list).toHaveTextContent('Wind picked up after 3 pm.');
        expect(
            within(list).getByRole('link', { name: 'DSP-31' }),
        ).toHaveAttribute('href', '/operations/dispatch-jobs/31');
        expect(asked).toEqual([`${LOGS_URL}?page=1`]);
    });

    it('says Not recorded for missing values', async () => {
        answer = () =>
            page([
                log({
                    operator: null,
                    operating_hours: null,
                    lift_count: null,
                    anemometer_verified: null,
                    dispatch_job: null,
                    notes: null,
                }),
            ]);
        openInspections();

        const list = await screen.findByRole('list', { name: 'Shift logs' });
        expect(list).toHaveTextContent('Operator not recorded');
        expect(list).toHaveTextContent('Operating hoursNot recorded');
        expect(list).toHaveTextContent('LiftsNot recorded');
        expect(list).toHaveTextContent('Wind gauge checkedNot recorded');
    });

    it('pages through older logs', async () => {
        answer = (url) =>
            url.endsWith('page=2')
                ? page([log({ id: 2, lift_count: 3 })], 2, 2)
                : page([log()], 1, 2);
        openInspections();

        await screen.findByRole('list', { name: 'Shift logs' });
        fireEvent.click(
            within(region()).getByRole('button', { name: 'Next page' }),
        );

        await vi.waitFor(() =>
            expect(
                screen.getByRole('list', { name: 'Shift logs' }),
            ).toHaveTextContent('Lifts3'),
        );
        expect(asked.at(-1)).toBe(`${LOGS_URL}?page=2`);
    });

    it('says so when no shift has been logged', async () => {
        answer = () => page([]);
        openInspections();

        expect(
            await screen.findByText(
                'No shift has been logged for this crane yet.',
            ),
        ).toBeInTheDocument();
    });

    it('offers a retry after a failure and names a missing permission', async () => {
        answer = () => response(500, {});
        openInspections();
        const retry = await within(region()).findByRole('button', {
            name: 'Try again',
        });

        answer = () => response(403, {});
        fireEvent.click(retry);

        expect(
            await screen.findByText('Not visible to your role'),
        ).toBeInTheDocument();
    });

    it('has no shift log for a unit that is not a tower crane', () => {
        openInspections(fleetAsset(7, 'TRK-7'));

        expect(
            screen.queryByRole('region', { name: 'Tower crane shift logs' }),
        ).toBeNull();
        expect(asked).toEqual([]);
    });
});
