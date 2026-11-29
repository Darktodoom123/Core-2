import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetDvirLog } from '@/components/workspace/fleet';
import { fleetDvirParams } from '@/components/workspace/fleet/use-fleet-dvir-log';

function record(
    id: number,
    code: string,
    overrides: Record<string, unknown> = {},
) {
    return {
        id,
        reference: `DVIR-${String(id).padStart(6, '0')}`,
        inspection_type: 'pre_trip',
        type: 'pre_trip',
        status: 'passed',
        has_defects: false,
        critical_defects_count: 0,
        completed_at: '2026-11-20T08:00:00+08:00',
        received_at: '2026-11-20T08:01:00+08:00',
        inspector_name: 'Field Operator',
        photos: [],
        defects: [],
        asset: {
            id: id * 10,
            code,
            name: `${code} unit`,
            kind: 'mobile_crane',
            subtype: null,
        },
        ...overrides,
    };
}

function jsonResponse(body: unknown, ok = true) {
    return { ok, json: async () => body } as Response;
}

describe('FleetDvirLog', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn(async (url: string) => {
            if (url.includes('before_id=')) {
                return jsonResponse({
                    data: [record(3, 'TRK-03')],
                    meta: { total: 3, has_more: false, next: null },
                });
            }

            return jsonResponse({
                data: [
                    record(1, 'CRN-01', {
                        has_defects: true,
                        critical_defects_count: 1,
                        status: 'critical_defect',
                    }),
                    record(2, 'CRN-02'),
                ],
                meta: {
                    total: 3,
                    has_more: true,
                    next: {
                        before_id: 2,
                        before_completed_at: '2026-11-20T08:00:00+08:00',
                    },
                },
            });
        });
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('loads the fleet-wide log with asset codes and flags defects', async () => {
        render(<FleetDvirLog initialScope="equipment" />);

        expect(await screen.findByText('CRN-01')).toBeInTheDocument();
        expect(screen.getByText('CRN-02')).toBeInTheDocument();
        expect(
            screen.getByText('Needs attention', { selector: 'span' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(
            'Showing 2 of 3 records',
        );
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/dvir-history?limit=20&scope=equipment',
            expect.objectContaining({ credentials: 'same-origin' }),
        );
    });

    it('appends older records with the cursor', async () => {
        render(<FleetDvirLog />);

        fireEvent.click(
            await screen.findByRole('button', { name: 'Load older records' }),
        );

        expect(await screen.findByText('TRK-03')).toBeInTheDocument();
        expect(screen.getByText('CRN-01')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Load older records' }),
        ).not.toBeInTheDocument();
    });

    it('applies form filters only on submit', async () => {
        render(<FleetDvirLog />);
        await screen.findByText('CRN-01');

        fireEvent.change(screen.getByLabelText('Equipment type'), {
            target: { value: 'tower_cranes' },
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);

        fireEvent.change(screen.getByLabelText('Asset code or name'), {
            target: { value: 'TWR' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/dvir-history?limit=20&category=tower_cranes&search=TWR',
                expect.anything(),
            ),
        );
    });

    it('reloads when a result chip is pressed', async () => {
        render(<FleetDvirLog />);
        await screen.findByText('CRN-01');

        fireEvent.click(
            screen.getByRole('button', { name: 'Needs attention' }),
        );

        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/dvir-history?limit=20&filter=needs_attention',
                expect.anything(),
            ),
        );
    });

    it('opens the asset from a row', async () => {
        const onOpenAsset = vi.fn();
        render(<FleetDvirLog onOpenAsset={onOpenAsset} />);

        fireEvent.click(
            await screen.findByRole('button', { name: 'Open CRN-02 details' }),
        );

        expect(onOpenAsset).toHaveBeenCalledWith(20);
    });

    it('shows a retryable error when the request fails', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse({ message: 'Server unavailable' }, false),
        );
        render(<FleetDvirLog />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Server unavailable',
        );
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByText('CRN-01')).toBeInTheDocument();
    });

    it('builds query params without defaults', () => {
        expect(
            fleetDvirParams({
                scope: 'all',
                filter: 'all',
                category: 'all',
                range: '30',
                search: '  ',
            }).toString(),
        ).toBe('limit=20&days=30');
    });
});
