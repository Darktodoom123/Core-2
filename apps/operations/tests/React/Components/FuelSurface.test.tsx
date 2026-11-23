import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FuelRequestDetail } from '@/components/workspace/fuel/fuel-request-detail';
import { FuelSurface } from '@/components/workspace/fuel/fuel-surface';
import type {
    FuelRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

let mockAuthUser: { id: number; name: string } | null = {
    id: 1,
    name: 'Manager Alice',
};
const mockPost = vi.fn();

vi.mock('@inertiajs/react', () => {
    return {
        usePage: () => ({
            props: {
                auth: mockAuthUser ? { user: mockAuthUser } : undefined,
                flash: {},
                errors: {},
            },
            url: '/operations?section=fuel',
            component: 'Operations',
            version: null,
        }),
        useForm: (initialValues: any) => {
            const [data, setDataState] = useState(initialValues);
            const [errors, setErrors] = useState<Record<string, string>>({});
            const [processing, setProcessing] = useState(false);

            return {
                data,
                setData: (keyOrFn: any, val?: any) => {
                    if (typeof keyOrFn === 'function') {
                        setDataState(keyOrFn);
                    } else if (typeof keyOrFn === 'string') {
                        setDataState((prev: any) => ({
                            ...prev,
                            [keyOrFn]: val,
                        }));
                    } else {
                        setDataState(keyOrFn);
                    }
                },
                errors,
                setError: (key: string, message: string) => {
                    setErrors((prev) => ({ ...prev, [key]: message }));
                },
                clearErrors: (...keys: string[]) => {
                    if (keys.length === 0) {
                        setErrors({});
                    } else {
                        setErrors((prev) => {
                            const next = { ...prev };

                            for (const k of keys) {
                                delete next[k];
                            }

                            return next;
                        });
                    }
                },
                reset: () => {
                    setDataState(initialValues);
                    setErrors({});
                },
                transform: vi.fn(),
                processing,
                setProcessing,
                post: mockPost,
            };
        },
        router: {
            visit: vi.fn(),
            get: vi.fn(),
            post: (...args: any[]) => mockPost(...args),
            put: vi.fn(),
            patch: vi.fn(),
            delete: vi.fn(),
            reload: vi.fn(),
            replace: vi.fn(({ url }: { url: string }) => {
                window.history.replaceState(window.history.state, '', url);
            }),
        },
    };
});

function createCapabilities(
    overrides: Partial<WorkspaceCapabilities> = {},
): WorkspaceCapabilities {
    return {
        create_dispatch: true,
        create_client: true,
        create_service_request: true,
        convert_service_request: true,
        create_rental_dispatch: true,
        view_tracking: true,
        forward_fuel: true,
        approve_fuel: true,
        verify_fuel: true,
        decide_approval: true,
        update_asset_status: true,
        safety_lockdown_asset: true,
        inspect_asset: true,
        maintain_asset: true,
        request_gpt_assistance: false,
        decide_gpt_recommendation: false,
        retry_gpt_recommendation: false,
        attachment_policy: {
            owner_type: 'job_report',
            max_bytes: 10485760,
            max_count: 5,
            accepted_mime_types: ['image/jpeg', 'application/pdf'],
        },
        view_asset_reports: true,
        export_reports: true,
        manage_notifications: true,
        view_archive: true,
        restore_dispatch: true,
        view_sos: true,
        respond_sos: true,
        ...overrides,
    };
}

function createSampleRequests(): FuelRequestViewModel[] {
    return [
        {
            id: 101,
            reference: 'FUEL-REQ-101',
            requester: { id: 10, name: 'Operator Bob' },
            job: null,
            asset: {
                id: 1,
                code: 'CRN-501',
                name: 'Tadano 50T Mobile Crane',
                kind: 'crane',
                meter_type: 'hour_meter',
                meter_value: '3500.0',
                baseline_burn_rate: '12.5',
                burn_rate_unit: 'L/hr',
            },
            quantity_litres: '150',
            fuel_type: 'diesel',
            purpose: 'Highway bridge lift shift refueling',
            status: { value: 'submitted', label: 'Submitted' },
            logs: [],
        },
        {
            id: 102,
            reference: 'FUEL-REQ-102',
            requester: { id: 20, name: 'Driver Charlie' },
            job: {
                id: 88,
                reference: 'DISP-8801',
                title: 'Precast Girder Haul',
            },
            asset: {
                id: 2,
                code: 'TRK-202',
                name: 'Isuzu 10-Wheeler Dump',
                kind: 'truck',
                meter_type: 'odometer',
                meter_value: '45000',
                baseline_burn_rate: '3.5',
                burn_rate_unit: 'km/L',
            },
            quantity_litres: '220',
            fuel_type: 'diesel',
            purpose: 'Long-haul quarry delivery',
            status: { value: 'forwarded', label: 'Forwarded' },
            logs: [],
        },
        {
            id: 103,
            reference: 'FUEL-REQ-103',
            requester: { id: 30, name: 'Foreman Dan' },
            job: null,
            asset: {
                id: 3,
                code: 'GEN-303',
                name: 'Denyo 150kVA Generator',
                kind: 'equipment',
                meter_type: 'hour_meter',
                meter_value: '1200.0',
                baseline_burn_rate: '18.0',
                burn_rate_unit: 'L/hr',
            },
            quantity_litres: '300',
            fuel_type: 'diesel',
            purpose: 'Site continuous power',
            status: { value: 'approved', label: 'Approved' },
            logs: [],
        },
        {
            id: 104,
            reference: 'FUEL-REQ-104',
            requester: { id: 40, name: 'Operator Dave' },
            job: null,
            asset: {
                id: 4,
                code: 'EXC-404',
                name: 'Komatsu PC200 Excavator',
                kind: 'equipment',
                meter_type: 'hour_meter',
                meter_value: '2800.0',
                baseline_burn_rate: '15.0',
                burn_rate_unit: 'L/hr',
            },
            quantity_litres: '250',
            fuel_type: 'diesel',
            purpose: 'Excavation footing work',
            status: { value: 'verified', label: 'Verified' },
            logs: [],
        },
        {
            id: 105,
            reference: 'FUEL-REQ-105',
            requester: { id: 50, name: 'Driver Eva' },
            job: null,
            asset: {
                id: 5,
                code: 'TRK-505',
                name: 'Hino Prime Mover',
                kind: 'truck',
                meter_type: 'odometer',
                meter_value: '78000',
                baseline_burn_rate: '3.0',
                burn_rate_unit: 'km/L',
            },
            quantity_litres: '400',
            fuel_type: 'diesel',
            purpose: 'Night haul delivery fill',
            status: { value: 'logged', label: 'Logged' },
            logs: [
                {
                    id: 1001,
                    quantity_litres: '395',
                    total_cost: '25675',
                    price_per_litre: '65.00',
                    hour_meter: null,
                    odometer_km: 78450,
                    is_anomaly: false,
                    effective_burn_rate: '3.1',
                    recorded_at: '2026-09-06T15:00:00Z',
                    recorded_by: { id: 50, name: 'Driver Eva' },
                    receipt_path: '/storage/receipts/rec-1001.jpg',
                    receipt_url: 'https://cdn.example.com/rec-1001.jpg',
                    fuel_station: 'Petron SLEX Calamba',
                    remarks: 'Full tank dispensed successfully',
                },
            ],
        },
    ];
}

const FUEL_PROPS = [
    'fuelRequests',
    'fuelRequests_total',
    'fuelRequests_stats',
    'fuelRequests_pagination',
];

function lastVisitUrl(): URL {
    const calls = vi.mocked(router.get).mock.calls;
    const url = calls[calls.length - 1][0] as string;

    return new URL(url, 'http://localhost');
}

function withAnomaly(request: FuelRequestViewModel): FuelRequestViewModel {
    return {
        ...request,
        logs: request.logs!.map((log) => ({
            ...log,
            is_anomaly: true,
            anomaly_reason: 'Consumption exceeded baseline by 28.5%',
            variance_percentage: '28.5',
        })),
    };
}

function selectRequest(reference: string) {
    fireEvent.click(
        screen.getByRole('button', { name: new RegExp(reference) }),
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    mockAuthUser = { id: 1, name: 'Manager Alice' };
    window.history.replaceState({}, '', '/?view=fuel');
});

describe('Fuel workbench (UI Phase 4)', () => {
    it('counts each stage across every request and states the range plainly', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
                stats={{
                    total: 102,
                    pending: 7,
                    approved: 3,
                    verified: 2,
                    logged: 90,
                    anomalies: 4,
                    receipt_review: 1,
                }}
                pagination={{
                    current_page: 1,
                    last_page: 5,
                    per_page: 25,
                    total: 102,
                }}
            />,
        );

        const filters = screen.getByRole('group', { name: 'Fuel filters' });

        for (const name of [
            'All (102)',
            'Pending review (7)',
            'Approved (3)',
            'Verified (2)',
            'Logged (90)',
        ]) {
            expect(
                within(filters).getByRole('button', { name }),
            ).toBeInTheDocument();
        }

        expect(
            within(filters).getByRole('button', { name: 'All (102)' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('1–25 of 102 requests')).toBeInTheDocument();
        expect(screen.queryByText(/this page only/i)).toBeNull();
        expect(screen.queryByText('Requested Litres')).toBeNull();
    });

    it('counts the loaded requests when the server sends no totals', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        expect(
            screen.getByRole('button', { name: 'All (5)' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Pending review (2)' }),
        ).toBeInTheDocument();
        expect(screen.getByText('5 requests')).toBeInTheDocument();
    });

    it('asks the server for a stage when its chip is picked', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Pending review (2)' }),
        );

        expect(router.get).toHaveBeenCalledWith(
            expect.stringContaining('fuel_status=pending'),
            {},
            expect.objectContaining({
                only: FUEL_PROPS,
                preserveState: true,
                preserveScroll: true,
                replace: true,
            }),
        );
        expect(lastVisitUrl().searchParams.get('view')).toBe('fuel');
        expect(lastVisitUrl().searchParams.has('fuel_page')).toBe(false);
        expect(
            screen.getByRole('button', { name: 'Pending review (2)' }),
        ).toHaveAttribute('aria-pressed', 'true');
    });

    it('restores its tab, stage, search and selection from the URL', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=approved&fuel_search=GEN&fuel_request=103',
        );

        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        expect(
            screen.getByRole('button', { name: 'Approved (1)' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('searchbox', { name: 'Search fuel requests' }),
        ).toHaveValue('GEN');
        expect(
            screen.getByRole('region', { name: 'Fuel request details' }),
        ).toHaveTextContent('FUEL-REQ-103');
        expect(router.get).not.toHaveBeenCalled();
    });

    it('searches on the server once typing stops', () => {
        vi.useFakeTimers();

        try {
            render(
                <FuelSurface
                    requests={createSampleRequests()}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.change(
                screen.getByRole('searchbox', {
                    name: 'Search fuel requests',
                }),
                { target: { value: 'CRN-501' } },
            );
            expect(router.get).not.toHaveBeenCalled();

            act(() => {
                vi.advanceTimersByTime(400);
            });

            expect(lastVisitUrl().searchParams.get('fuel_search')).toBe(
                'CRN-501',
            );
        } finally {
            vi.useRealTimers();
        }
    });

    it('opens a request only when it is picked, and closes it again', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        expect(
            screen.queryByRole('region', { name: 'Fuel request details' }),
        ).toBeNull();

        selectRequest('FUEL-REQ-102');

        const detail = screen.getByRole('region', {
            name: 'Fuel request details',
        });
        expect(
            within(detail).getByRole('heading', {
                level: 2,
                name: /TRK-202/,
            }),
        ).toBeInTheDocument();
        expect(window.location.search).toContain('fuel_request=102');
        expect(router.get).not.toHaveBeenCalled();

        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'Close request details',
            }),
        );
        expect(
            screen.queryByRole('region', { name: 'Fuel request details' }),
        ).toBeNull();
        expect(window.location.search).not.toContain('fuel_request');
    });

    it('approves inline and rejects through the confirmation modal', async () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        selectRequest('FUEL-REQ-101');
        const detail = screen.getByRole('region', {
            name: 'Fuel request details',
        });

        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        fireEvent.click(screen.getByRole('menuitem', { name: 'Reject…' }));

        const dialog = screen.getByRole('dialog', {
            name: 'Reject 150 L diesel?',
        });
        expect(
            within(dialog).getByRole('button', { name: 'Cancel' }),
        ).toHaveFocus();

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Reject request' }),
        );
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            /add a reason/i,
        );
        expect(mockPost).not.toHaveBeenCalled();

        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });

        fireEvent.click(
            within(detail).getByRole('button', { name: 'Approve request' }),
        );
        expect(mockPost).toHaveBeenCalledWith(
            '/operations/fuel-requests/101/review',
            { decision: 'approved', reason: undefined },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('gives each empty list one cause and one way on', () => {
        const { unmount } = render(
            <FuelSurface
                requests={[]}
                capabilities={createCapabilities()}
                stats={{
                    total: 0,
                    pending: 0,
                    approved: 0,
                    verified: 0,
                    logged: 0,
                    anomalies: 0,
                    receipt_review: 0,
                }}
            />,
        );
        expect(screen.getByText('No fuel requests yet')).toBeInTheDocument();
        unmount();

        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=pending&fuel_search=zzz',
        );
        const filtered = render(
            <FuelSurface requests={[]} capabilities={createCapabilities()} />,
        );
        expect(
            screen.getByText('No requests match these filters'),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
        expect(lastVisitUrl().searchParams.has('fuel_status')).toBe(false);
        expect(lastVisitUrl().searchParams.has('fuel_search')).toBe(false);
        filtered.unmount();

        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_tab=logs&fuel_status=logged',
        );
        render(
            <FuelSurface
                requests={[]}
                capabilities={createCapabilities()}
                stats={{
                    total: 4,
                    pending: 2,
                    approved: 0,
                    verified: 2,
                    logged: 0,
                    anomalies: 0,
                    receipt_review: 0,
                }}
            />,
        );
        expect(screen.getByText('No fuel logs yet')).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', {
                name: 'View requests ready to refuel (2)',
            }),
        );
        expect(lastVisitUrl().searchParams.get('fuel_status')).toBe('verified');
        expect(lastVisitUrl().searchParams.has('fuel_tab')).toBe(false);
    });

    it('loads logged requests for the logs tab and opens a log beside its request', () => {
        const { rerender } = render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        fireEvent.click(screen.getByRole('tab', { name: 'Fuel logs' }));
        expect(lastVisitUrl().searchParams.get('fuel_tab')).toBe('logs');
        expect(lastVisitUrl().searchParams.get('fuel_status')).toBe('logged');

        rerender(
            <FuelSurface
                requests={[createSampleRequests()[4]]}
                capabilities={createCapabilities()}
            />,
        );
        const logs = screen.getByRole('region', { name: 'Fuel logs' });
        expect(within(logs).getByText('395 L')).toBeInTheDocument();
        expect(within(logs).getByText('Receipt attached')).toBeInTheDocument();

        fireEvent.click(
            within(logs).getByRole('button', { name: /FUEL-REQ-105/ }),
        );
        expect(
            screen.getByRole('region', { name: 'Fuel request details' }),
        ).toHaveTextContent('Petron SLEX Calamba');
        expect(screen.getByRole('tab', { name: 'Fuel logs' })).toHaveAttribute(
            'aria-selected',
            'true',
        );
    });

    it('shows receipt exceptions in the log list', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_tab=logs&fuel_status=logged',
        );
        const logged = createSampleRequests()[4];
        const pending: FuelRequestViewModel = {
            ...logged,
            id: 106,
            reference: 'FUEL-REQ-106',
            logs: [
                {
                    ...logged.logs![0],
                    id: 1002,
                    receipt_path: null,
                    receipt_url: null,
                    no_receipt_reason: {
                        value: 'on_site_bowser',
                        label: 'On-site bowser / fuel truck',
                    },
                    requires_receipt_review: true,
                    receipt_reviewed_at: null,
                },
            ],
        };

        render(
            <FuelSurface
                requests={[logged, pending]}
                capabilities={createCapabilities()}
            />,
        );

        const logs = screen.getByRole('region', { name: 'Fuel logs' });
        expect(
            within(logs).getByText('No receipt, needs review'),
        ).toBeInTheDocument();
        fireEvent.click(
            within(logs).getByRole('button', { name: /FUEL-REQ-106/ }),
        );
        expect(screen.getByTestId('receipt-exception')).toBeInTheDocument();
    });

    it('explains consumption when there is not enough data yet', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_tab=consumption&fuel_status=logged',
        );
        const unevaluated = createSampleRequests()[4];
        unevaluated.logs![0].effective_burn_rate = null;
        unevaluated.logs![0].variance_percentage = null;

        const { rerender } = render(
            <FuelSurface
                requests={[unevaluated]}
                capabilities={createCapabilities()}
            />,
        );
        expect(screen.getByText(/Not enough data yet/)).toBeInTheDocument();
        expect(screen.getAllByText('Not evaluated')).toHaveLength(2);

        rerender(
            <FuelSurface
                requests={[createSampleRequests()[4]]}
                capabilities={createCapabilities()}
            />,
        );
        expect(
            screen.getByText('All evaluated logs are within the baseline'),
        ).toBeInTheDocument();

        rerender(
            <FuelSurface
                requests={[withAnomaly(createSampleRequests()[4])]}
                capabilities={createCapabilities()}
            />,
        );
        expect(screen.getByText('1 burn-rate anomaly')).toBeInTheDocument();
    });

    it('moves between pages on the server', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
                pagination={{
                    current_page: 1,
                    last_page: 2,
                    per_page: 5,
                    total: 10,
                }}
            />,
        );

        expect(
            screen.getByRole('button', { name: 'Previous page' }),
        ).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        expect(lastVisitUrl().searchParams.get('fuel_page')).toBe('2');
    });

    it('marks urgent requests and receipt problems in the row', () => {
        const requests = createSampleRequests();
        requests[1].urgency = { value: 'urgent', label: 'Urgent' };
        requests[0].needed_by = '2026-09-26T14:30:00+08:00';

        render(
            <FuelSurface
                requests={requests}
                capabilities={createCapabilities()}
            />,
        );

        const list = screen.getByRole('region', { name: 'Fuel requests' });
        expect(within(list).getByText('Urgent')).toBeInTheDocument();
        expect(
            within(list).getByText(/Needed by Sat 26 Sep/),
        ).toBeInTheDocument();
        expect(within(list).queryByText(/\d{1,2}\/\d{1,2}/)).toBeNull();
    });
});

describe('FuelRequestDetail', () => {
    it('lets a reviewer without approval authority only forward a submitted request', () => {
        const onTransition = vi.fn();

        render(
            <FuelRequestDetail
                request={createSampleRequests()[0]}
                capabilities={createCapabilities({ approve_fuel: false })}
                onTransition={onTransition}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Forward for review' }),
        );
        expect(onTransition).toHaveBeenCalledWith(101, 'forwarded');
        expect(
            screen.queryByRole('button', { name: 'Approve request' }),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: /verify allocation/i }),
        ).toBeNull();
    });

    it('decides a submitted request in one step when the reviewer can forward and approve', () => {
        const onTransition = vi.fn();
        const onReview = vi.fn();

        render(
            <FuelRequestDetail
                request={createSampleRequests()[0]}
                capabilities={createCapabilities()}
                onTransition={onTransition}
                onReview={onReview}
                currentUserId={1}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Forward for review' }),
        ).toBeNull();
        expect(
            screen.getByText(/records both the forward and approval/i),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Approve request' }),
        );

        expect(onReview).toHaveBeenCalledWith(101, 'approved', undefined);
        expect(onTransition).not.toHaveBeenCalled();
    });

    it('opens the reject modal, requires a reason, and sends it with the decision', () => {
        const onReview = vi.fn();

        render(
            <FuelRequestDetail
                request={createSampleRequests()[1]}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
                onReview={onReview}
                currentUserId={99}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'More request actions' }),
        );
        fireEvent.click(screen.getByRole('menuitem', { name: 'Reject…' }));

        const dialog = screen.getByRole('dialog', {
            name: 'Reject 220 L diesel?',
        });
        expect(dialog).toHaveTextContent('TRK-202 · Driver Charlie');
        expect(dialog).toHaveTextContent(
            /Notify Driver Charlie with this reason/i,
        );

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Reject request' }),
        );
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            /add a reason/i,
        );
        const reasonInput = within(dialog).getByRole('textbox', {
            name: /reason/i,
        });
        expect(reasonInput).toHaveAttribute('aria-invalid', 'true');
        expect(onReview).not.toHaveBeenCalled();

        fireEvent.change(reasonInput, {
            target: { value: 'Duplicate of FUEL-REQ-099' },
        });
        expect(reasonInput).toHaveAttribute('aria-invalid', 'false');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Reject request' }),
        );
        expect(onReview).toHaveBeenCalledWith(
            102,
            'rejected',
            'Duplicate of FUEL-REQ-099',
        );
    });

    it('keeps the requester from deciding their own request', () => {
        mockAuthUser = { id: 20, name: 'Driver Charlie' };

        render(
            <FuelRequestDetail
                request={createSampleRequests()[1]}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
                currentUserId={20}
            />,
        );

        expect(screen.getByTestId('self-review-guard')).toHaveTextContent(
            /you requested this fuel/i,
        );
        expect(
            screen.queryByRole('button', { name: 'Approve request' }),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: 'Reject request' }),
        ).toBeNull();
    });

    it('verifies an approved request', () => {
        const onTransition = vi.fn();

        render(
            <FuelRequestDetail
                request={createSampleRequests()[2]}
                capabilities={createCapabilities()}
                onTransition={onTransition}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Verify allocation' }),
        );
        expect(onTransition).toHaveBeenCalledWith(103, 'verified');
    });

    it('flags a no-receipt log and lets a verifier mark the exception reviewed', () => {
        const onReviewReceipt = vi.fn();
        const logged = createSampleRequests()[4];

        render(
            <FuelRequestDetail
                request={{
                    ...logged,
                    logs: [
                        {
                            ...logged.logs![0],
                            receipt_path: null,
                            receipt_url: null,
                            receipt_number: null,
                            no_receipt_reason: {
                                value: 'on_site_bowser',
                                label: 'On-site bowser / fuel truck',
                            },
                            no_receipt_note: 'Bowser sheet #22',
                            requires_receipt_review: true,
                        },
                    ],
                }}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
                onReviewReceipt={onReviewReceipt}
            />,
        );

        expect(screen.getByTestId('receipt-exception')).toHaveTextContent(
            /no receipt: on-site bowser/i,
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Mark exception reviewed' }),
        );
        expect(onReviewReceipt).toHaveBeenCalledWith(1001);
    });

    it('shows urgency and tank level', () => {
        render(
            <FuelRequestDetail
                request={{
                    ...createSampleRequests()[0],
                    urgency: {
                        value: 'critical',
                        label: 'Critical — work stopped',
                    },
                    current_fuel_level_percent: 10,
                }}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        expect(screen.getByTestId('fuel-urgency-badge')).toHaveTextContent(
            /critical/i,
        );
        expect(screen.getByText('10%')).toBeInTheDocument();
    });

    it('shows the five-step progress and keeps requested and dispensed litres apart', () => {
        const logged = createSampleRequests()[4];

        render(
            <FuelRequestDetail
                request={{ ...logged, verified_at: '2026-09-06T14:00:00Z' }}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        const progress = screen.getByRole('group', {
            name: 'Fuel request progress',
        });
        expect(within(progress).getAllByRole('listitem')).toHaveLength(5);
        expect(
            within(progress).getByRole('listitem', {
                name: /Verified: complete/,
            }),
        ).toBeInTheDocument();
        expect(
            within(progress).getByRole('listitem', {
                name: /Logged: complete/,
            }),
        ).toHaveAttribute('aria-current', 'step');
        expect(screen.getByText('Requested').nextSibling).toHaveTextContent(
            '400 L',
        );
        expect(screen.getByText('Dispensed').nextSibling).toHaveTextContent(
            '395 L',
        );
    });

    it('keeps future steps open for submitted and withdrawn requests', () => {
        const submitted = createSampleRequests()[0];
        const { rerender } = render(
            <FuelRequestDetail
                request={submitted}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );
        let progress = screen.getByRole('group', {
            name: 'Fuel request progress',
        });
        expect(
            within(progress).getByRole('listitem', {
                name: /Submitted: complete/,
            }),
        ).toHaveAttribute('aria-current', 'step');
        expect(
            within(progress).getByRole('listitem', {
                name: /Forwarded: upcoming/,
            }),
        ).toBeInTheDocument();

        rerender(
            <FuelRequestDetail
                request={{
                    ...submitted,
                    status: { value: 'withdrawn', label: 'Withdrawn' },
                    withdrawn_at: '2026-09-06T14:00:00Z',
                }}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );
        progress = screen.getByRole('group', {
            name: 'Fuel request progress',
        });
        expect(
            within(progress).getByRole('listitem', {
                name: /Approved: not reached/,
            }),
        ).toBeInTheDocument();
        expect(
            within(progress).queryByRole('listitem', { current: 'step' }),
        ).toBeNull();
        expect(screen.getByTestId('withdrawn-callout')).toBeInTheDocument();
    });

    it('explains a rejection and an unlinked unit', () => {
        render(
            <FuelRequestDetail
                request={{
                    id: 199,
                    reference: 'FUEL-REQ-REJECTED-99',
                    requester: { id: 10, name: 'Operator Bob' },
                    job: {
                        id: 88,
                        reference: 'DISP-8801',
                        title: 'Precast Girder Haul',
                    },
                    asset: null,
                    quantity_litres: '50.00',
                    fuel_type: 'diesel',
                    purpose: 'Emergency generator backup',
                    status: { value: 'rejected', label: 'Rejected' },
                    decision_reason:
                        'Exceeds authorized weekly allocation quota',
                    approved_at: '2026-08-30T10:00:00Z',
                    logs: [],
                }}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        expect(screen.getByTestId('rejection-callout')).toHaveTextContent(
            'Exceeds authorized weekly allocation quota',
        );
        expect(
            screen.getByRole('listitem', { name: /Declined: declined/ }),
        ).toHaveAttribute('aria-current', 'step');
        expect(screen.getByText('No equipment linked')).toBeInTheDocument();
    });

    it('opens the receipt photo and closes it with Escape', () => {
        render(
            <FuelRequestDetail
                request={createSampleRequests()[4]}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'View receipt' }));
        expect(
            screen.getByRole('dialog', { name: 'Receipt for FUEL-REQ-105' }),
        ).toBeInTheDocument();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

describe('Weekly summary tab and Fuel export modal (T10, F31)', () => {
    it('renders Weekly summary tab with live KPIs and burn-rate vs baseline table', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                data: {
                    week_starting: '2026-11-16',
                    week_ending: '2026-11-22',
                    summary: {
                        total_litres_requested: 500,
                        total_litres_consumed: 545,
                        net_variance_litres: 45,
                        net_variance_percentage: 9,
                        total_spend: 35425,
                        average_price_per_litre: 65,
                        logs_count: 2,
                        anomalies_count: 1,
                    },
                    by_asset: [
                        {
                            asset_id: 5,
                            asset_code: 'TRK-505',
                            asset_name: 'Hino Prime Mover',
                            total_litres: 545,
                            total_cost: 35425,
                            average_burn_rate: 3.9,
                            burn_rate_unit: 'km/L',
                            baseline_burn_rate: 3.0,
                            anomaly_count: 1,
                        },
                    ],
                },
            }),
        });
        vi.stubGlobal('fetch', fetchMock);

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption&fuel_status=logged',
            );

            render(
                <FuelSurface
                    requests={[createSampleRequests()[4]]}
                    capabilities={createCapabilities()}
                />,
            );

            const weeklyTab = screen.getByRole('tab', {
                name: 'Weekly summary',
            });
            expect(weeklyTab).toHaveAttribute('aria-selected', 'true');

            const summary = await screen.findByTestId('weekly-fuel-summary');
            expect(fetchMock).toHaveBeenCalledWith(
                '/operations/reports/weekly-fuel-summary',
                expect.objectContaining({
                    credentials: 'same-origin',
                }),
            );
            expect(
                within(summary).getByText('Litres logged'),
            ).toBeInTheDocument();
            expect(within(summary).getAllByText('545 L')).toHaveLength(2);
            expect(
                within(summary).getByText('Units fuelled'),
            ).toBeInTheDocument();
            expect(within(summary).getByText('Anomalies')).toBeInTheDocument();
            expect(within(summary).getByText('TRK-505')).toBeInTheDocument();
            expect(within(summary).getByText('3.9 km/L')).toBeInTheDocument();
            expect(within(summary).getByText('3 km/L')).toBeInTheDocument();
            expect(
                within(summary).getByText('+30% · 1 flagged'),
            ).toBeInTheDocument();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('gates Export button by export_reports capability and submits export requests', async () => {
        const { unmount } = render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities({ export_reports: false })}
            />,
        );
        expect(screen.queryByRole('button', { name: 'Export' })).toBeNull();
        unmount();

        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities({ export_reports: true })}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        const dialog = screen.getByRole('dialog', {
            name: 'Export fuel records',
        });
        expect(
            within(dialog).getByRole('button', { name: 'Cancel' }),
        ).toHaveFocus();
        expect(dialog).toHaveTextContent(/This will/i);

        fireEvent.click(
            within(dialog).getByRole('radio', {
                name: /Weekly consumption summary/i,
            }),
        );
        fireEvent.click(
            within(dialog).getByRole('radio', { name: /PDF summary/i }),
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Start export' }),
        );

        expect(mockPost).toHaveBeenCalledWith(
            '/operations/reports/exports',
            expect.objectContaining({
                preserveScroll: true,
                preserveState: true,
            }),
        );

        const postOptions = mockPost.mock.calls[0][1] as {
            onSuccess?: () => void;
        };
        act(() => {
            postOptions.onSuccess?.();
        });
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(
            screen.getByText(/export queued/i).closest('[role="status"]'),
        ).not.toBeNull();
    });

    it('renders neutral filter chips without gold brand background classes', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />,
        );

        const filterGroup = screen.getByRole('group', {
            name: 'Fuel filters',
        });
        const buttons = within(filterGroup).getAllByRole('button');
        expect(buttons.length).toBeGreaterThan(0);

        for (const button of buttons) {
            expect(button.className).not.toMatch(/\bbg-brand\b|\bbg-brand-/);
        }
    });

    it('renders the fuel-bowser illustration when there are no fuel requests', () => {
        const { container } = render(
            <FuelSurface requests={[]} capabilities={createCapabilities()} />,
        );

        const illustration = container.querySelector(
            'img[src="/images/illustrations/fuel-bowser.svg"]',
        );
        expect(illustration).not.toBeNull();
        expect(screen.getByText('No fuel requests yet')).toBeInTheDocument();
    });

    it('sorts logged fuel records needing receipt review or anomaly checks before clean logs', () => {
        const sample = createSampleRequests();
        const loggedClean = sample[4];
        const baseLog = loggedClean.logs?.[0];

        if (!baseLog) {
            throw new Error('Expected fixture fuel log on sample request.');
        }

        const loggedAnomaly: FuelRequestViewModel = {
            ...loggedClean,
            id: 106,
            reference: 'FUEL-REQ-106',
            asset: {
                ...loggedClean.asset!,
                id: 6,
                code: 'TRK-606',
                name: 'Anomalous Tipper',
            },
            logs: [
                {
                    ...baseLog,
                    id: 1002,
                    is_anomaly: true,
                    recorded_at: '2026-09-05T10:00:00Z',
                },
            ],
        };

        window.history.replaceState(
            {},
            '',
            '/operations?section=fuel&fuel_tab=logs&fuel_status=logged',
        );

        try {
            render(
                <FuelSurface
                    requests={[loggedClean, loggedAnomaly]}
                    capabilities={createCapabilities()}
                />,
            );

            const region = screen.getByRole('region', { name: 'Fuel logs' });
            const rows = within(region).getAllByRole('row').slice(1);
            expect(rows).toHaveLength(2);
            expect(rows[0]).toHaveTextContent('TRK-606');
            expect(rows[1]).toHaveTextContent('TRK-505');
        } finally {
            window.history.replaceState({}, '', '/operations?section=fuel');
        }
    });
});
