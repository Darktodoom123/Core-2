import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import {
    FleetInspectionLog,
    FleetMaintenanceLog,
    fleetRecordParams,
} from '@/components/workspace/fleet/fleet-record-log';

const asset = {
    id: 7,
    code: 'CRN-07',
    name: 'Crane seven',
    kind: 'mobile_crane',
    subtype: null,
};

function respond(data: unknown[]) {
    return {
        ok: true,
        json: async () => ({
            data,
            meta: { total: data.length, has_more: false, next: null },
        }),
    };
}

describe('Fleet record logs', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn(async (url: string) => {
            if (url.startsWith('/operations/inspection-history')) {
                return respond([
                    {
                        id: 1,
                        type: 'post_repair',
                        result: 'failed',
                        checklist: { brakes: false, steering: true },
                        findings: 'Brake pressure low',
                        completed_at: '2026-11-20T08:00:00+08:00',
                        technician_name: 'Shop Tech',
                        asset,
                    },
                ]);
            }

            if (url.startsWith('/operations/maintenance-history')) {
                return respond([
                    {
                        id: 2,
                        defect: 'Boom seal leak',
                        status: 'ready_for_service',
                        created_at: '2026-11-19T08:00:00+08:00',
                        dispatch_blocking: false,
                        scheduled_at: null,
                        next_due_at: null,
                        completed_at: '2026-11-19T12:00:00+08:00',
                        work_performed: [],
                        parts: [],
                        released_at: '2026-11-19T13:00:00+08:00',
                        remarks: null,
                        technician_name: 'Shop Tech',
                        release_verified_by_name: 'Office Manager',
                        release_override_reason: 'Emergency mobilization.',
                        asset,
                    },
                ]);
            }

            return respond([]);
        });
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('shows workshop inspections with result, technician and asset jump', async () => {
        const onOpenAsset = vi.fn();
        render(<FleetInspectionLog onOpenAsset={onOpenAsset} />);

        expect(
            await screen.findByText('Brake pressure low'),
        ).toBeInTheDocument();
        expect(screen.getByText('Not ticked: Brakes')).toBeInTheDocument();
        expect(screen.getByText('Ticked: Steering')).toBeInTheDocument();
        expect(
            screen.getByText(/Recorded by Shop Tech/, { exact: false }),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Open CRN-07 details' }),
        );
        expect(onOpenAsset).toHaveBeenCalledWith(7);

        fireEvent.click(screen.getByRole('button', { name: 'Failed' }));
        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/inspection-history?limit=20&result=failed',
                expect.anything(),
            ),
        );
    });

    it('shows maintenance orders with who released them and override reason', async () => {
        render(<FleetMaintenanceLog initialScope="equipment" />);

        expect(await screen.findByText('Boom seal leak')).toBeInTheDocument();
        expect(screen.getByText(/by Office Manager/)).toBeInTheDocument();
        expect(
            screen.getByText('Released by managerial override'),
        ).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/maintenance-history?limit=20&scope=equipment',
            expect.anything(),
        );
    });

    it('switches between history tabs', async () => {
        const onTabChange = vi.fn();
        render(
            <FleetHistoryView
                tab="inspections"
                onTabChange={onTabChange}
                initialScope="all"
                onOpenAsset={vi.fn()}
            />,
        );

        expect(
            await screen.findByRole('list', { name: 'Workshop inspections' }),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: 'Maintenance' }));
        expect(onTabChange).toHaveBeenCalledWith('maintenance');
    });

    it('builds params without defaults', () => {
        expect(
            fleetRecordParams(
                {
                    scope: 'all',
                    state: 'all',
                    category: 'tower_cranes',
                    range: '30',
                    search: ' TWR ',
                },
                'state',
            ).toString(),
        ).toBe('limit=20&category=tower_cranes&days=30&search=TWR');
    });
});
