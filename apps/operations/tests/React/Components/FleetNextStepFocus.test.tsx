import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetChecklistFields } from '@/components/workspace/fleet/fleet-checklist-fields';
import { FleetDetailPane } from '@/components/workspace/fleet/fleet-detail-pane';
import type { AssetViewModel, InspectionViewModel } from '@/types/workspace';
import { fleetAsset, fleetCapabilities } from '../fixtures/fleet-assets';

/** What the server sends back after the next save. */
let answer: AssetViewModel;
const page: { showAnswer: () => void } = vi.hoisted(() => ({
    showAnswer: () => {},
}));
const sent = vi.fn();

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ url: '/?view=assets', props: { auth: {} } }),
    useForm: (initial: any) => {
        const [data, setData] = useState(initial);
        const change = React.useRef((value: any) => value);

        return {
            data,
            errors: {},
            processing: false,
            setData: (key: any, value?: any) =>
                setData((current: any) =>
                    typeof key === 'string'
                        ? { ...current, [key]: value }
                        : key,
                ),
            setError: vi.fn(),
            clearErrors: vi.fn(),
            reset: () => setData(initial),
            setDefaults: vi.fn(),
            transform: (callback: any) => {
                change.current = callback;
            },
            post: (url: string, options: any) => {
                sent(url, change.current(data), options);
                page.showAnswer();
                options.onSuccess?.();
            },
        };
    },
    router: { get: vi.fn(), post: vi.fn(), reload: vi.fn(), replace: vi.fn() },
    Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
        <a href={href}>{children}</a>
    ),
}));

const REPAIRED_AT = '2026-12-20T08:00:00Z';
const order = {
    id: 12,
    defect: 'Hydraulic hose burst',
    status: 'under_maintenance',
    dispatch_blocking: true,
    scheduled_at: null,
    next_due_at: null,
    completed_at: null as string | null,
    work_performed: [] as string[],
    parts: [],
    released_at: null,
    remarks: null,
};
const verification = {
    id: 9,
    type: 'post_repair',
    result: 'passed',
    checklist: { brakes: true, work_order_12: true },
    findings: null,
    completed_at: '2026-12-21T08:00:00Z',
} as unknown as InspectionViewModel;

const held = (
    workOrder = order,
    inspections: InspectionViewModel[] = [],
): AssetViewModel =>
    fleetAsset(1, 'CRN-1', {
        status: { value: 'under_maintenance', label: 'Under maintenance' },
        is_dispatchable: false,
        dispatchability: {
            is_dispatchable: false,
            blockers: [
                {
                    code: 'maintenance',
                    label: 'Open repair',
                    detail: 'Work order #12',
                },
            ],
        },
        blocking_work_orders_count: 1,
        maintenance_work_orders: [workOrder],
        inspections,
    } as unknown as Partial<AssetViewModel>);
const repaired = {
    ...order,
    completed_at: REPAIRED_AT,
    work_performed: ['New hose', 'Pressure test'],
};

function Pane({ first }: { first: AssetViewModel }) {
    const [asset, setAsset] = useState(first);

    React.useEffect(() => {
        page.showAnswer = () => setAsset(answer);
    }, []);

    return (
        <main tabIndex={-1}>
            <FleetDetailPane asset={asset} capabilities={fleetCapabilities} />
        </main>
    );
}

const click = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
    sent.mockClear();
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise(() => {})),
    );
});

describe('the keyboard goes on to the next step', () => {
    it('after the repair is recorded', async () => {
        answer = held(repaired);
        render(<Pane first={held()} />);
        click('Go to work order');
        click(/^record repair completion/i);
        fireEvent.change(screen.getByLabelText(/work performed/i), {
            target: { value: 'New hose' },
        });
        fireEvent.submit(
            screen.getByLabelText(/work performed/i).closest('form')!,
        );

        // A full answer would swap the panel for the list's loading screen.
        expect(sent.mock.calls[0][2].only).toEqual(
            expect.arrayContaining([
                'assets',
                'selectedAsset',
                'locations',
                'badges',
                'errors',
                'flash',
            ]),
        );
        await waitFor(() =>
            expect(
                screen.getByRole('button', {
                    name: 'Record post-repair inspection',
                }),
            ).toHaveFocus(),
        );
    });

    it('after the inspection is saved', async () => {
        answer = held(repaired, [verification]);
        render(<Pane first={held(repaired)} />);
        click('Record post-repair inspection');
        fireEvent.change(screen.getByLabelText('Inspection type'), {
            target: { value: 'post_repair' },
        });
        fireEvent.change(screen.getByLabelText(/result \*/i), {
            target: { value: 'conditional' },
        });
        click('Save inspection record');

        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Release to service' }),
            ).toHaveFocus(),
        );
    });

    it('after the release, to the heading when nothing is left', async () => {
        answer = fleetAsset(1, 'CRN-1');
        render(<Pane first={held(repaired, [verification])} />);
        click('Release to service');

        // The recorded repair is already filled in, one task on each line.
        const work = screen.getByLabelText(/work performed/i);
        expect(work).toHaveValue('New hose\nPressure test');
        fireEvent.submit(work.closest('form')!);
        expect(sent.mock.calls[0][1]).toMatchObject({
            work_performed: ['New hose', 'Pressure test'],
        });

        await waitFor(() =>
            expect(
                screen.getByRole('heading', { name: 'Asset CRN-1' }),
            ).toHaveFocus(),
        );
    });
});

describe('after a status change', () => {
    const changeStatus = (next: AssetViewModel) => {
        answer = next;
        render(<Pane first={fleetAsset(1, 'CRN-1')} />);
        fireEvent.click(
            screen.getAllByRole('button', { name: /change status/i })[0],
        );
        const reason = screen.getByLabelText(/reason/i);
        fireEvent.change(reason, { target: { value: 'Checked' } });
        fireEvent.submit(reason.closest('form')!);
    };

    it('says why the unit still cannot be dispatched', () => {
        changeStatus({
            ...held(),
            status: { value: 'available', label: 'Available' },
        } as AssetViewModel);

        expect(
            screen.getAllByText(
                "Status saved. CRN-1 still can't be dispatched: Open repair.",
            ).length,
        ).toBeGreaterThan(0);
        expect(screen.queryByText(/^Status updated to/)).toBeNull();
    });

    it('only confirms it when the unit can go', () => {
        changeStatus(fleetAsset(1, 'CRN-1'));

        expect(
            screen.getAllByText('Status updated to Available.').length,
        ).toBeGreaterThan(0);
        expect(screen.queryByText(/still can't/)).toBeNull();
    });
});

describe('the checklist message', () => {
    it('comes after the items, so they stay in place when it goes', () => {
        render(
            <FleetChecklistFields
                groupRef={React.createRef<HTMLFieldSetElement>()}
                ticks={{ brakes: false }}
                repairedOrders={[]}
                error="Tick every item."
                onChange={vi.fn()}
            />,
        );
        const item = screen.getByRole('checkbox', { name: 'Brakes' });

        expect(
            item.compareDocumentPosition(screen.getByRole('alert')) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(screen.getByRole('group')).toHaveAccessibleDescription(
            /Tick every item\./,
        );
    });
});
