import { fireEvent, render, screen, within } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetDetailPane } from '@/components/workspace/fleet/fleet-detail-pane';
import type { AssetViewModel } from '@/types/workspace';
import { fleetAsset, fleetCapabilities } from '../fixtures/fleet-assets';

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ url: '/?view=assets', props: { auth: {} } }),
    useForm: (initial: Record<string, unknown>) => {
        const [data, setDataState] = useState(initial);

        return {
            data,
            setData: (key: string, value: unknown) =>
                setDataState((current) => ({ ...current, [key]: value })),
            errors: {},
            processing: false,
            clearErrors: vi.fn(),
            setError: vi.fn(),
            reset: vi.fn(),
            post: vi.fn(),
            transform: vi.fn(),
        };
    },
    router: { get: vi.fn(), post: vi.fn(), replace: vi.fn(), reload: vi.fn() },
}));

const blocker = (code: string, label: string) => ({ code, label, detail: '' });

const completedOrder = {
    id: 5,
    defect: 'Hydraulic leak',
    status: 'completed',
    dispatch_blocking: true,
    scheduled_at: null,
    next_due_at: null,
    completed_at: '2026-12-28T09:00:00+08:00',
    work_performed: [],
    parts: [],
    released_at: null,
    remarks: null,
};

function failedTruck(overrides: Partial<AssetViewModel> = {}): AssetViewModel {
    return fleetAsset(4, 'TRK-4', {
        status: { value: 'under_maintenance', label: 'Under maintenance' },
        is_dispatchable: false,
        blocking_work_orders_count: 1,
        dispatchability: {
            is_dispatchable: false,
            blockers: [
                blocker('maintenance', 'Dispatch-blocking maintenance is open'),
                blocker('status', 'Operational status prevents dispatch'),
            ],
        },
        latest_dvir: {
            id: 1,
            status: 'defect_flagged',
            has_defects: true,
            critical_defects_count: 0,
            type: 'pre_trip',
            completed_at: '2026-12-28T07:00:00+08:00',
            inspector_name: 'Inspector',
            photos: [],
        },
        ...overrides,
    } as unknown as Partial<AssetViewModel>);
}

function renderPane(asset: AssetViewModel) {
    render(<FleetDetailPane asset={asset} capabilities={fleetCapabilities} />);
}

const answer = () =>
    screen.getByRole('region', { name: 'Why TRK-4 cannot be dispatched' });

describe('One answer for a held unit', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'fetch',
            vi.fn(() => new Promise(() => {})),
        );
    });

    it('announces a failed inspection once, not again as a status and a warning', () => {
        renderPane(failedTruck());

        expect(answer()).toHaveTextContent(
            'Dispatch-blocking maintenance is open',
        );
        expect(answer()).not.toHaveTextContent(
            'Operational status prevents dispatch',
        );
        expect(answer()).not.toHaveTextContent('flagged a defect');
    });

    it('keeps a status that nothing else explains', () => {
        renderPane(
            failedTruck({
                blocking_work_orders_count: 0,
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [
                        blocker('permit', 'Required permit is not valid'),
                        blocker(
                            'status',
                            'Operational status prevents dispatch',
                        ),
                    ],
                },
            } as unknown as Partial<AssetViewModel>),
        );

        expect(answer()).toHaveTextContent(
            'Operational status prevents dispatch',
        );
    });

    it('opens the post-repair inspection with its type already chosen', () => {
        renderPane(
            failedTruck({
                maintenance_work_orders: [completedOrder],
            } as unknown as Partial<AssetViewModel>),
        );

        fireEvent.click(
            within(answer()).getByRole('button', {
                name: 'Record post-repair inspection',
            }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Record workshop inspection',
        });
        expect(within(dialog).getByLabelText('Inspection type')).toHaveValue(
            'post_repair',
        );
        expect(within(dialog).getByLabelText('Result *')).toHaveValue('');
    });
});
