import { router } from '@inertiajs/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IncomingWork } from '@/components/workspace/incoming-work/incoming-work';
import type {
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

const serviceRequest: ServiceRequestViewModel = {
    id: 11,
    reference: 'JO-2026-0201',
    client: {
        id: 1,
        code: 'C1-CL-0101',
        company_name: 'Megaworld Tower Builders Inc.',
    },
    project_name: 'Tower 3 precast facade panel lift',
    service_type: 'crane_lift',
    location: 'Uptown Bonifacio, Taguig City',
    site_notes: 'Gate pass at Guard House B.',
    scheduled_date: '2026-10-01T06:00:00+08:00',
    priority: { value: 'priority', label: 'Priority', tone: 'warning' },
    status: { value: 'submitted', label: 'Submitted', tone: 'info' },
    requirements: [
        'MOB-CRN-402 · XCMG XCR55L4 Rough-Terrain Crane',
        'Operator',
    ],
    dispatch_jobs_count: 0,
} as ServiceRequestViewModel;

const rental = {
    id: 21,
    reference: 'RN-2026-0031',
    client: {
        id: 2,
        code: 'C1-CL-0102',
        company_name: 'Ayala Land Estates Construction',
    },
    status: { value: 'reserved', label: 'Reserved', tone: 'info' },
    fulfillment_mode: 'delivery',
    location: 'Makati City',
    dispatch_job_id: null,
    ready: true,
    start_date: '2026-10-02',
    end_date: '2026-10-16',
    rental_items: [
        {
            id: 1,
            name: 'HEQ-LG-950E · LiuGong 950E Crawler Excavator',
            quantity: 1,
            operator: 'Operator',
        },
    ],
} as RentalDispatchHandoffViewModel;

const queuePage = {
    items: [
        {
            key: 'service-11',
            mode: 'service',
            sourceLabel: 'Service request',
            reference: 'JO-2026-0201',
            client: 'Megaworld Tower Builders Inc.',
            detail: 'Tower 3 precast facade panel lift',
            status: 'Submitted',
            sourceId: 11,
        },
        {
            key: 'rental-21',
            mode: 'rental',
            sourceLabel: 'Rental delivery',
            reference: 'RN-2026-0031',
            client: 'Ayala Land Estates Construction',
            detail: 'Makati City',
            status: 'Reserved',
            sourceId: 21,
        },
    ],
    service_requests: [serviceRequest],
    rental_handoffs: [rental],
    total: 2,
    current_page: 1,
    last_page: 1,
    per_page: 25,
};

function capabilities(
    overrides: Partial<WorkspaceCapabilities> = {},
): WorkspaceCapabilities {
    return {
        create_dispatch: true,
        convert_service_request: true,
        create_rental_dispatch: true,
        ...overrides,
    } as WorkspaceCapabilities;
}

function renderIncoming(
    props: Partial<Parameters<typeof IncomingWork>[0]> = {},
) {
    return render(
        <IncomingWork
            clients={[]}
            serviceRequests={[]}
            rentalHandoffs={[]}
            capabilities={capabilities()}
            {...props}
        />,
    );
}

describe('IncomingWork', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(JSON.stringify(queuePage), { status: 200 }),
            ),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('lists Core 1 job orders and rentals and filters by type', async () => {
        renderIncoming();

        expect(await screen.findByText('JO-2026-0201')).toBeInTheDocument();
        expect(screen.getByText('RN-2026-0031')).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: /Delivery rental · 1/ }),
        );

        expect(screen.queryByText('JO-2026-0201')).not.toBeInTheDocument();
        expect(screen.getByText('RN-2026-0031')).toBeInTheDocument();
    });

    it('lists urgent job orders before routine rentals', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(
                        JSON.stringify({
                            ...queuePage,
                            items: [...queuePage.items].reverse(),
                        }),
                        { status: 200 },
                    ),
            ),
        );
        renderIncoming();

        const queue = await screen.findByRole('table', {
            name: 'Incoming work queue',
        });
        const rows = within(queue).getAllByRole('button');

        expect(rows[0]).toHaveTextContent('JO-2026-0201');
        expect(rows[1]).toHaveTextContent('RN-2026-0031');
    });

    it('opens a job order with read-only Core 1 details and no manual reference field', async () => {
        renderIncoming();

        fireEvent.click(await screen.findByText('JO-2026-0201'));

        expect(
            screen.getByRole('heading', {
                name: 'Tower 3 precast facade panel lift',
            }),
        ).toBeInTheDocument();
        expect(screen.getByText('From Core 1 · Read-only')).toBeInTheDocument();
        expect(
            screen.queryByLabelText(/Dispatch reference/i),
        ).not.toBeInTheDocument();
        const needs = screen.getByRole('region', {
            name: 'Core 1 order details',
        });
        expect(needs).toHaveTextContent('MOB-CRN-402 · XCMG XCR55L4');
        expect(needs).toHaveTextContent('Operator');

        fireEvent.click(
            screen.getByRole('button', { name: 'Create dispatch' }),
        );

        expect(
            screen.getByRole('heading', { name: 'Confirm draft dispatch' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('region', { name: 'New dispatch summary' }),
        ).toHaveTextContent('Assigned on save');
        expect(screen.getByLabelText(/Schedule start/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(
            screen.getByRole('heading', {
                name: 'Tower 3 precast facade panel lift',
            }),
        ).toBeInTheDocument();
    });

    it('shows a rental unit from our fleet with the operator it needs', async () => {
        renderIncoming();

        fireEvent.click(await screen.findByText('RN-2026-0031'));

        const needs = screen.getByRole('region', {
            name: 'Core 1 order details',
        });
        expect(needs).toHaveTextContent(
            'HEQ-LG-950E · LiuGong 950E Crawler Excavator',
        );
        expect(needs).toHaveTextContent('Operator');
    });

    it('has no local client or order entry because Core 1 owns them', async () => {
        renderIncoming({
            capabilities: capabilities({ create_dispatch: true }),
        });

        await screen.findByText('JO-2026-0201');
        expect(
            screen.queryByRole('button', { name: /Simulate Core 1 order/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /New client/i }),
        ).not.toBeInTheDocument();
    });

    it('uses the v3 master-detail grid and keeps the duplicate-check note in the panel', async () => {
        const { container } = renderIncoming();

        expect(await screen.findByText('JO-2026-0201')).toBeInTheDocument();
        expect(
            screen.queryByRole('list', {
                name: 'How incoming work becomes a dispatch',
            }),
        ).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('JO-2026-0201'));

        expect(
            screen.getByText(/Core 2 does not check whether an order repeats/i),
        ).toBeInTheDocument();

        const grid = container.querySelector(
            '.xl\\:grid-cols-\\[minmax\\(0\\,1fr\\)_25rem\\]',
        );
        expect(grid).not.toBeNull();
        expect(grid?.firstElementChild?.className).toContain('min-w-0');
    });

    it('uses server-provided filter counts across pages and requests type=rental on filter click', async () => {
        const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            const rentalOnly = url.includes('type=rental');
            const body = {
                items: rentalOnly
                    ? [
                          {
                              key: 'rental-31',
                              mode: 'rental',
                              sourceLabel: 'Rental delivery',
                              reference: 'RN-2026-0031',
                              client: 'Cavite Port Builders',
                              detail: 'Cavite Yard',
                              status: 'Reserved',
                              sourceId: 31,
                          },
                      ]
                    : [
                          {
                              key: 'service-201',
                              mode: 'service',
                              sourceLabel: 'Service request',
                              reference: 'JO-2026-0201',
                              client: 'Laguna Solar Farm',
                              detail: 'Substation lift',
                              status: 'Submitted',
                              sourceId: 201,
                          },
                      ],
                service_requests: [],
                rental_handoffs: [],
                total: rentalOnly ? 12 : 40,
                counts: { total: 40, service: 28, rental: 12 },
                current_page: 1,
                last_page: rentalOnly ? 1 : 2,
                per_page: 25,
            };

            return new Response(JSON.stringify(body), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            });
        });

        vi.stubGlobal('fetch', fetchMock);
        const onTotalChange = vi.fn();
        renderIncoming({ onIncomingTotalChange: onTotalChange });

        expect(await screen.findByText('JO-2026-0201')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Job order\s*·\s*28/i }),
        ).toBeInTheDocument();
        const rentalChip = screen.getByRole('button', {
            name: /Delivery rental\s*·\s*12/i,
        });
        expect(rentalChip).toBeInTheDocument();

        fireEvent.click(rentalChip);

        expect(await screen.findByText('RN-2026-0031')).toBeInTheDocument();
        expect(
            fetchMock.mock.calls.some(([arg]) =>
                String(arg).includes('type=rental'),
            ),
        ).toBe(true);
        // Unfiltered total stays reported to the Incoming tab badge.
        expect(onTotalChange).toHaveBeenLastCalledWith(40);
    });

    it('cancels a rental reservation with required reason when can_cancel is true', async () => {
        vi.mocked(router.post).mockClear();
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(
                        JSON.stringify({
                            ...queuePage,
                            rental_handoffs: [{ ...rental, can_cancel: true }],
                        }),
                        { status: 200 },
                    ),
            ),
        );

        renderIncoming();

        fireEvent.click(await screen.findByText('RN-2026-0031'));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel rental…' }));
        const dialog = screen.getByRole('dialog', {
            name: 'Cancel rental RN-2026-0031?',
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Cancel rental' }),
        );
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            'Enter a reason',
        );
        expect(router.post).not.toHaveBeenCalled();

        fireEvent.change(
            within(dialog).getByLabelText('Cancellation reason (required)'),
            { target: { value: 'Customer withdrew order' } },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Cancel rental' }),
        );
        expect(router.post).toHaveBeenCalledWith(
            '/operations/rental-reservations/21/cancel',
            { reason: 'Customer withdrew order' },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('sends include_dispatched=1 when toggled and shows multi-dispatch CTA', async () => {
        const fetchMock = vi.fn(
            async () =>
                new Response(
                    JSON.stringify({
                        ...queuePage,
                        service_requests: [
                            { ...serviceRequest, dispatch_jobs_count: 2 },
                        ],
                    }),
                    { status: 200 },
                ),
        );
        vi.stubGlobal('fetch', fetchMock);

        renderIncoming();

        await screen.findByText('JO-2026-0201');
        fireEvent.click(
            screen.getByRole('checkbox', {
                name: 'Include already dispatched',
            }),
        );

        await vi.waitFor(() => {
            expect(fetchMock).toHaveBeenCalledWith(
                expect.stringContaining('include_dispatched=1'),
                expect.anything(),
            );
        });

        fireEvent.click(screen.getByText('JO-2026-0201'));
        expect(
            screen.getByText('2 dispatches already created'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Create another dispatch' }),
        ).toBeInTheDocument();
    });
});
