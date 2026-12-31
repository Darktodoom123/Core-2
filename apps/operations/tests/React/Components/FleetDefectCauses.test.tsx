import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';

function response(status: number, body: unknown): Response {
    return {
        ok: status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

function causes(
    data: unknown[],
    inspections: number,
    defects: number = data.length,
) {
    return response(200, {
        data,
        meta: {
            days: 90,
            from: '2026-10-01T00:00:00+08:00',
            defects_count: defects,
            inspections_count: inspections,
        },
    });
}

const hydraulics = {
    category: 'hydraulics',
    label: 'Hydraulics',
    defects_count: 5,
    critical_count: 2,
    assets_count: 3,
};

describe('Defects by cause', () => {
    let answer: () => Response;
    let asked: string[];

    beforeEach(() => {
        asked = [];
        answer = () => causes([hydraulics], 40, 5);
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string) => {
                if (url.startsWith('/operations/dvir-defect-causes')) {
                    asked.push(url);

                    return answer();
                }

                return response(200, {
                    data: [],
                    meta: { total: 0, has_more: false, next: null },
                });
            }),
        );
    });

    afterEach(() => vi.unstubAllGlobals());

    const open = () =>
        render(
            <FleetHistoryView
                tab="dvir"
                onTabChange={vi.fn()}
                initialScope="equipment"
                onOpenAsset={vi.fn()}
            />,
        );

    it('counts defects, critical ones and units for each cause', async () => {
        open();

        const table = await screen.findByRole('table', {
            name: 'Defects by cause, last 90 days',
        });
        const row = within(table).getByRole('row', { name: /Hydraulics/ });
        expect(
            within(row)
                .getAllByRole('cell')
                .map((cell) => cell.textContent),
        ).toEqual(['5', '2', '3']);
        expect(asked[0]).toBe('/operations/dvir-defect-causes?scope=equipment');
    });

    it('follows the equipment type and search of the list below', async () => {
        open();
        await screen.findByRole('table', {
            name: 'Defects by cause, last 90 days',
        });

        fireEvent.change(screen.getByLabelText('Equipment type'), {
            target: { value: 'tower_cranes' },
        });
        fireEvent.change(screen.getByLabelText('Asset code or name'), {
            target: { value: 'CRN' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

        await vi.waitFor(() =>
            expect(asked.at(-1)).toBe(
                '/operations/dvir-defect-causes?scope=equipment&category=tower_cranes&search=CRN',
            ),
        );
    });

    it('does not read no inspections as no defects', async () => {
        answer = () => causes([], 0, 0);
        open();

        expect(
            await screen.findByText(
                'No inspections recorded in the last 90 days, so there is nothing to count.',
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText(/No defects reported/)).toBeNull();
    });

    it('says no defects only when inspections were made', async () => {
        answer = () => causes([], 4, 0);
        open();

        expect(
            await screen.findByText(
                'No defects reported in 4 inspections in the last 90 days.',
            ),
        ).toBeInTheDocument();
    });

    it('offers a retry when the causes cannot be loaded', async () => {
        answer = () => response(500, {});
        open();

        const retry = await screen.findByRole('button', {
            name: 'Try again',
        });
        answer = () => causes([hydraulics], 40, 5);
        fireEvent.click(retry);

        expect(
            await screen.findByRole('row', { name: /Hydraulics/ }),
        ).toBeInTheDocument();
    });
});
