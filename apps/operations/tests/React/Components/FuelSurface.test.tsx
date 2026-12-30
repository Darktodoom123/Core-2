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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    isStationMismatch,
    readFuelUrl,
} from '@/components/workspace/fuel/fuel-helpers';
import { FuelRequestDetail } from '@/components/workspace/fuel/fuel-request-detail';
import { FuelSurface } from '@/components/workspace/fuel/fuel-surface';
import { forgetDecided } from '@/components/workspace/fuel/surface/just-decided';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { keepPageOnFailure } from '@/lib/background-check';
import type {
    FuelRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    jsonResponse,
    weeklyFuelSummary,
    weeklyFuelUnit,
} from '../fixtures/weekly-fuel-summary';

let mockAuthUser: { id: number; name: string } | null = {
    id: 1,
    name: 'Manager Alice',
};
const mockPost = vi.fn();
const mockPatch = vi.fn();

vi.mock('@inertiajs/react', () => {
    return {
        Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
            <a href={href} {...props}>
                {children}
            </a>
        ),
        usePage: () => ({
            props: {
                auth: mockAuthUser ? { user: mockAuthUser } : undefined,
                flash: {},
                errors: {},
            },
            url:
                typeof window !== 'undefined'
                    ? `${window.location.pathname}${window.location.search}${window.location.hash}`
                    : '/operations?section=fuel',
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
            patch: (...args: any[]) => mockPatch(...args),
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
        convert_service_request: true,
        create_rental_dispatch: true,
        view_tracking: true,
        forward_fuel: true,
        approve_fuel: true,
        verify_fuel: true,
        record_proxy_fuel: false,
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

/** The page header owns the one export button and opens the dialog by event. */
function openFuelExport() {
    act(() => {
        window.dispatchEvent(new CustomEvent('core2:fuel-export'));
    });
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
            status: { value: 'verified', label: 'Released' },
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
            'Released (2)',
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

    it('approves through the Approve & release dialog and rejects through the confirmation modal', async () => {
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
            within(detail).getByRole('button', { name: 'Approve & release' }),
        );
        const approveDialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });
        fireEvent.click(
            within(approveDialog).getByRole('button', {
                name: 'Approve & release',
            }),
        );
        expect(mockPost).toHaveBeenCalledWith(
            '/operations/fuel-requests/101/review',
            {
                decision: 'approved',
                fuel_source: 'on_site_bowser',
                authorized_station_code: 'BWS-YARD',
                authorized_station_name: 'Alibaton Balagtas Yard Tank',
            },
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
                name: 'View released requests (2)',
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

    it('lists flagged logs of every week for review, also from an older weekly link', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_tab=consumption&fuel_status=anomalies',
        );
        const unevaluated = createSampleRequests()[4];
        unevaluated.logs![0].effective_burn_rate = null;
        unevaluated.logs![0].variance_percentage = null;

        const { rerender } = render(
            <FuelSurface
                requests={[withAnomaly(createSampleRequests()[4])]}
                capabilities={createCapabilities()}
            />,
        );
        expect(screen.getByRole('tab', { name: 'Fuel logs' })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        const logs = screen.getByRole('region', { name: 'Fuel logs' });
        expect(logs).toHaveTextContent('· Flagged');
        expect(
            screen.getByRole('button', { name: /^Flagged, to review/ }),
        ).toHaveAttribute('aria-pressed', 'true');

        rerender(
            <FuelSurface
                requests={[unevaluated]}
                capabilities={createCapabilities()}
            />,
        );
        expect(within(logs).getAllByText('Not evaluated')).toHaveLength(2);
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
            screen.queryByRole('button', { name: /release fuel/i }),
        ).toBeNull();
    });

    it('decides a submitted request in one step via Approve & release when the reviewer can forward, approve, and verify', () => {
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
            screen.getByText(
                /Releases fuel to the operator in one step\. Recorded in the audit trail\./i,
            ),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Approve & release' }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Approve & release' }),
        );

        expect(onReview).toHaveBeenCalledWith(101, 'approved', undefined, {
            fuel_source: 'on_site_bowser',
            authorized_station_code: 'BWS-YARD',
            authorized_station_name: 'Alibaton Balagtas Yard Tank',
        });
        expect(onTransition).not.toHaveBeenCalled();
    });

    it('uses the Approve request… fallback label when reviewer has approve_fuel without verify_fuel', () => {
        render(
            <FuelRequestDetail
                request={createSampleRequests()[0]}
                capabilities={createCapabilities({ verify_fuel: false })}
                onTransition={vi.fn()}
                onReview={vi.fn()}
                currentUserId={1}
            />,
        );

        expect(
            screen.getByText(
                /Forwards and approves this request in one step\. Recorded in the audit trail\./i,
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Approve request…' }),
        ).toBeInTheDocument();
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

    it('releases an approved request', () => {
        const onTransition = vi.fn();

        render(
            <FuelRequestDetail
                request={createSampleRequests()[2]}
                capabilities={createCapabilities()}
                onTransition={onTransition}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Release fuel' }));
        expect(onTransition).toHaveBeenCalledWith(103, 'verified');
    });

    it('keeps the requester from releasing their own approved request', () => {
        mockAuthUser = { id: 30, name: 'Foreman Dan' };

        render(
            <FuelRequestDetail
                request={createSampleRequests()[2]}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
                currentUserId={30}
            />,
        );

        expect(screen.getByTestId('self-review-guard')).toHaveTextContent(
            /another manager has to release it/i,
        );
        expect(
            screen.queryByRole('button', { name: 'Release fuel' }),
        ).toBeNull();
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
                name: /Released: complete/,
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
            screen.getByRole('listitem', { name: /Rejected: rejected/ }),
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
    it('shows the weekly summary on its tab and opens a refuel outside the loaded list beside it', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue(jsonResponse(weeklyFuelSummary()));
        vi.stubGlobal('fetch', fetchMock);

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption&fuel_week=2026-11-18',
            );

            const { rerender } = render(
                <FuelSurface
                    requests={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('tab', { name: 'Weekly summary' }),
            ).toHaveAttribute('aria-selected', 'true');
            const summary = await screen.findByTestId('weekly-fuel-summary');
            expect(fetchMock).toHaveBeenCalledWith(
                '/operations/reports/weekly-fuel-summary?date=2026-11-18',
                expect.objectContaining({ credentials: 'same-origin' }),
            );
            expect(within(summary).getAllByText('545 L').length).toBe(3);
            expect(
                within(summary).getByText('50% over · 1 flagged'),
            ).toBeInTheDocument();
            // Status and search belong to the lists, not to a week.
            expect(screen.queryByRole('searchbox')).toBeNull();

            const refuel = within(summary).getByRole('link', {
                name: /FUEL-REQ-105/,
            });
            refuel.focus();
            fireEvent.click(refuel);
            const url = lastVisitUrl();
            expect(url.searchParams.get('fuel_request')).toBe('105');
            expect(url.searchParams.get('fuel_tab')).toBe('consumption');
            expect(url.searchParams.get('fuel_week')).toBe('2026-11-18');

            rerender(
                <FuelSurface
                    requests={[createSampleRequests()[4]]}
                    capabilities={createCapabilities()}
                />,
            );
            expect(
                screen.getByRole('region', { name: 'Fuel request details' }),
            ).toHaveTextContent('FUEL-REQ-105');
            expect(fetchMock).toHaveBeenCalledTimes(1);

            fireEvent.click(
                screen.getByRole('button', { name: 'Close request details' }),
            );
            await waitFor(() => expect(refuel).toHaveFocus());
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('says on its own tab that the weekly summary is not allowed', () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption',
            );
            render(
                <FuelSurface
                    requests={createSampleRequests()}
                    capabilities={createCapabilities({
                        view_fuel_summary: false,
                    })}
                />,
            );

            expect(
                screen.getByText('You cannot open the weekly fuel summary'),
            ).toBeInTheDocument();
            expect(fetchMock).not.toHaveBeenCalled();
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
        openFuelExport();
        expect(screen.queryByRole('dialog')).toBeNull();
        unmount();

        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities({ export_reports: true })}
            />,
        );

        // The page header has the export button, so the screen adds no second one.
        expect(screen.queryByRole('button', { name: /export/i })).toBeNull();
        openFuelExport();
        const dialog = screen.getByRole('dialog', {
            name: 'Export fuel records',
        });
        expect(
            within(dialog).getByRole('button', { name: 'Cancel' }),
        ).toHaveFocus();
        expect(
            within(dialog).getByRole('link', {
                name: 'See past fuel exports in Reports',
            }),
        ).toHaveAttribute('href', '/?view=reports&report=exports');
        fireEvent.change(within(dialog).getByLabelText('Report'), {
            target: { value: 'weekly_fuel_consumption' },
        });
        fireEvent.change(within(dialog).getByLabelText(/^From/), {
            target: { value: '2026-09-21' },
        });
        fireEvent.change(within(dialog).getByLabelText(/^To/), {
            target: { value: '2026-09-27' },
        });
        fireEvent.click(
            within(dialog).getByRole('radio', { name: /Document \(PDF\)/ }),
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Prepare file' }),
        );

        expect(mockPost).toHaveBeenCalledWith(
            '/operations/reports/exports',
            expect.objectContaining({
                export_type: 'weekly_fuel_consumption',
                format: 'pdf',
            }),
            expect.objectContaining({
                preserveScroll: true,
                preserveState: true,
            }),
        );

        const postOptions = mockPost.mock.calls[0][2] as {
            onSuccess?: (page: unknown) => void;
        };
        act(() => {
            postOptions.onSuccess?.({
                props: { flash: { report_export_id: 'file-1' } },
            });
        });
        const ready = screen.getByRole('dialog', {
            name: 'Your file is being prepared',
        });
        expect(
            within(ready).getByRole('link', { name: 'Open Generated files' }),
        ).toHaveAttribute('href', '/?view=reports&report=exports');
        expect(
            screen.queryByRole('region', { name: 'Recent fuel exports' }),
        ).toBeNull();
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

    it('renders a calm Penpot empty state without legacy SVG illustrations when there are no fuel requests', () => {
        const { container } = render(
            <FuelSurface requests={[]} capabilities={createCapabilities()} />,
        );

        expect(
            container.querySelector('img[src*="/images/illustrations/"]'),
        ).toBeNull();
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

describe('Fuel partner PO, authorization inset, and source filters (Phase 1B-Web)', () => {
    function createVerifiedPetronRequest(
        overrides: Partial<FuelRequestViewModel> = {},
    ): FuelRequestViewModel {
        return {
            ...createSampleRequests()[3],
            id: 204,
            reference: 'FUEL-REQ-204',
            status: { value: 'verified', label: 'Released' },
            fuel_source: {
                value: 'petron_partner',
                label: 'Petron partner (PO)',
                short_label: 'Petron PO',
            },
            authorized_station_code: 'PET-BLG',
            authorized_station_name: 'Petron Balagtas - MacArthur Hwy',
            po_number: 'FPO-2026-0042',
            external_po_number: 'PO-BOOK-77',
            po_issued_at: '2026-12-01T08:00:00Z',
            po_expires_at: '2026-12-03T08:00:00Z',
            is_po_expired: true,
            superseded_from_po_number: 'FPO-2026-0041',
            ...overrides,
        };
    }

    it('renders the authorization inset, Print PO slip, and PO governance actions on a verified Petron PO', () => {
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
        const verifiedPo = createVerifiedPetronRequest();

        try {
            window.history.replaceState({}, '', '/?view=fuel&fuel_request=204');

            render(
                <FuelSurface
                    requests={[verifiedPo]}
                    capabilities={createCapabilities()}
                    currentUserId={1}
                />,
            );

            const detail = screen.getByRole('region', {
                name: 'Fuel request details',
            });
            const inset = within(detail).getByTestId(
                'fuel-authorization-inset',
            );
            expect(inset).toHaveTextContent('Petron partner (PO)');
            expect(inset).toHaveTextContent('Petron Balagtas - MacArthur Hwy');
            expect(inset).toHaveTextContent('FPO-2026-0042');
            expect(inset).toHaveTextContent('PO-BOOK-77');
            expect(inset).toHaveTextContent(/Expired /i);
            expect(inset).toHaveTextContent('Replaces FPO-2026-0041');
            expect(
                within(inset).getByTestId('po-expired-cue'),
            ).toHaveTextContent('Expired');
            expect(
                within(inset).getByRole('button', {
                    name: 'Copy PO number FPO-2026-0042',
                }),
            ).toBeInTheDocument();

            // Verified has no gold primary action.
            expect(detail.querySelector('button.ui-btn-primary')).toBeNull();

            fireEvent.click(
                within(detail).getByRole('button', { name: 'Print PO slip' }),
            );
            expect(openSpy).toHaveBeenCalledWith(
                '/operations/fuel-requests/204/po-slip',
                '_blank',
                'noopener,noreferrer',
            );

            // Extend expiry PATCH route
            fireEvent.click(
                within(detail).getByRole('button', {
                    name: 'More request actions',
                }),
            );
            expect(
                screen.getByRole('menuitem', { name: 'Extend expiry…' }),
            ).toBeInTheDocument();
            expect(
                screen.getByRole('menuitem', {
                    name: 'Reissue / change station…',
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByRole('menuitem', { name: 'Cancel request…' }),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('menuitem', { name: 'Extend expiry…' }),
            );
            const extendDialog = screen.getByRole('dialog', {
                name: 'Extend PO FPO-2026-0042',
            });
            fireEvent.change(within(extendDialog).getByLabelText(/^Reason/i), {
                target: { value: 'Truck held at port gate' },
            });
            fireEvent.click(
                within(extendDialog).getByRole('button', { name: 'Update PO' }),
            );
            expect(mockPatch).toHaveBeenCalledWith(
                '/operations/fuel-requests/204/po-expiry',
                {
                    po_validity_hours: 48,
                    external_po_number: 'PO-BOOK-77',
                    reason: 'Truck held at port gate',
                },
                expect.objectContaining({ preserveScroll: true }),
            );
        } finally {
            openSpy.mockRestore();
        }
    });

    it('wires Reissue and Cancel dialogs through FuelSurface to their backend routes', () => {
        const verifiedPo = createVerifiedPetronRequest({
            is_po_expired: false,
        });
        window.history.replaceState({}, '', '/?view=fuel&fuel_request=204');

        render(
            <FuelSurface
                requests={[verifiedPo]}
                capabilities={createCapabilities()}
                currentUserId={1}
            />,
        );

        const detail = screen.getByRole('region', {
            name: 'Fuel request details',
        });

        // Reissue POST route
        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        fireEvent.click(
            screen.getByRole('menuitem', {
                name: 'Reissue / change station…',
            }),
        );
        const reissueDialog = screen.getByRole('dialog', {
            name: 'Reissue / change station',
        });
        fireEvent.change(
            within(reissueDialog).getByLabelText('New Petron branch'),
            { target: { value: 'PET-PORT' } },
        );
        fireEvent.change(
            within(reissueDialog).getByLabelText(/Reason for reissue/i),
            { target: { value: 'Diverted to Manila North Harbor' } },
        );
        fireEvent.click(
            within(reissueDialog).getByRole('button', {
                name: 'Void & issue new PO',
            }),
        );
        expect(mockPost).toHaveBeenCalledWith(
            '/operations/fuel-requests/204/reissue',
            expect.objectContaining({
                fuel_source: 'petron_partner',
                authorized_station_code: 'PET-PORT',
                authorized_station_name: 'Petron R-10 / Manila North Harbor',
                reason: 'Diverted to Manila North Harbor',
            }),
            expect.objectContaining({ preserveScroll: true }),
        );

        // Simulate Inertia onSuccess closing the reissue dialog, then test Cancel POST route
        const reissueOptions = mockPost.mock.calls[0][2] as {
            onSuccess?: () => void;
        };
        act(() => {
            reissueOptions.onSuccess?.();
        });

        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        fireEvent.click(
            screen.getByRole('menuitem', { name: 'Cancel request…' }),
        );
        const cancelDialog = screen.getByRole('dialog', {
            name: 'Cancel PO FPO-2026-0042?',
        });
        fireEvent.change(within(cancelDialog).getByLabelText(/^Reason/i), {
            target: { value: 'Shift cancelled by client' },
        });
        fireEvent.click(
            within(cancelDialog).getByRole('button', {
                name: 'Cancel authorization',
            }),
        );
        expect(mockPost).toHaveBeenCalledWith(
            '/operations/fuel-requests/204/cancel',
            { reason: 'Shift cancelled by client' },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('hides PO governance actions and displays cancelled-callout and Voided cue on cancelled requests', () => {
        const cancelledPo = createVerifiedPetronRequest({
            status: { value: 'cancelled', label: 'Cancelled' },
            cancelled_at: '2026-12-01T14:00:00Z',
            cancellation_reason: 'Superseded by Petron Clark PO',
        });

        render(
            <FuelRequestDetail
                request={cancelledPo}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
                currentUserId={1}
            />,
        );

        expect(screen.getByTestId('po-voided-cue')).toHaveTextContent('Voided');
        const callout = screen.getByTestId('cancelled-callout');
        expect(callout).toHaveTextContent('Superseded by Petron Clark PO');
        expect(callout).toHaveTextContent(/Authorization cancelled/i);
        expect(
            screen.queryByRole('button', { name: 'Print PO slip' }),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: 'More request actions' }),
        ).toBeNull();
    });

    it('renders calm not_required bowser box and highlights Petron station mismatch in FuelLogRecord', () => {
        const loggedBase = createSampleRequests()[4];
        const bowserLogged: FuelRequestViewModel = {
            ...loggedBase,
            id: 301,
            reference: 'FUEL-REQ-301',
            fuel_source: {
                value: 'on_site_bowser',
                label: 'On-site bowser / yard',
                short_label: 'On-site bowser',
            },
            authorized_station_name: 'Alibaton Balagtas Yard Tank',
            logs: [
                {
                    ...loggedBase.logs![0],
                    id: 2001,
                    receipt_path: null,
                    receipt_url: null,
                    receipt_state: {
                        value: 'not_required',
                        label: 'Not required (bowser)',
                    },
                    no_receipt_reason: {
                        value: 'on_site_bowser',
                        label: 'On-site bowser / fuel truck',
                    },
                    no_receipt_note: 'Yard tank gauge log #14',
                    requires_receipt_review: false,
                    fuel_station: 'Alibaton Balagtas Yard Tank',
                },
            ],
        };

        const { rerender } = render(
            <FuelRequestDetail
                request={bowserLogged}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        expect(
            screen.getByTestId('bowser-receipt-not-required'),
        ).toHaveTextContent('On-site bowser — no retail receipt required');
        expect(screen.queryByTestId('receipt-exception')).toBeNull();
        expect(
            screen.queryByRole('button', { name: 'Mark exception reviewed' }),
        ).toBeNull();
        expect(screen.queryByTestId('station-mismatch-callout')).toBeNull();

        const petronMismatchLogged: FuelRequestViewModel = {
            ...loggedBase,
            id: 302,
            reference: 'FUEL-REQ-302',
            fuel_source: {
                value: 'petron_partner',
                label: 'Petron partner (PO)',
                short_label: 'Petron PO',
            },
            po_number: 'FPO-2026-0088',
            authorized_station_name: 'Petron Balagtas - MacArthur Hwy',
            logs: [
                {
                    ...loggedBase.logs![0],
                    id: 2002,
                    fuel_station: 'Petron Clark / Mabalacat',
                },
            ],
        };

        rerender(
            <FuelRequestDetail
                request={petronMismatchLogged}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        expect(
            screen.getByTestId('station-mismatch-callout'),
        ).toHaveTextContent(
            'Authorized: Petron Balagtas - MacArthur Hwy. Logged: Petron Clark / Mabalacat.',
        );
        expect(screen.getByText('395 L of 400 L PO')).toBeInTheDocument();
        expect(screen.getByText('Charge slip attached')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Print PO slip' }),
        ).toBeInTheDocument();
    });

    it('updates fuel_source via FilterBar select, flows it into FuelExportModal, hides empty Approved pill, and shows Expired PO pill', () => {
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
                stats={{
                    total: 12,
                    pending: 3,
                    approved: 0,
                    verified: 4,
                    expired_po: 2,
                    logged: 4,
                    cancelled: 1,
                    anomalies: 0,
                    receipt_review: 0,
                }}
            />,
        );

        const filters = screen.getByRole('group', { name: 'Fuel filters' });

        expect(
            within(filters).getByPlaceholderText(
                'Reference, PO #, unit, station, job',
            ),
        ).toBeInTheDocument();

        // Approved stage pill is hidden when approved === 0 and not active.
        expect(
            within(filters).queryByRole('button', { name: /^Approved/ }),
        ).toBeNull();
        // Expired PO and Cancelled pills are visible.
        expect(
            within(filters).getByRole('button', { name: 'Expired PO (2)' }),
        ).toBeInTheDocument();
        expect(
            within(filters).getByRole('button', { name: 'Cancelled (1)' }),
        ).toBeInTheDocument();

        const sourceSelect = within(filters).getByRole('combobox', {
            name: 'Fuel source',
        });
        expect(sourceSelect).toHaveValue('all');

        fireEvent.change(sourceSelect, {
            target: { value: 'petron_partner' },
        });
        expect(lastVisitUrl().searchParams.get('fuel_source')).toBe(
            'petron_partner',
        );

        // Open export modal and confirm fuel_source flows into prefilled filters and form state.
        openFuelExport();
        const exportDialog = screen.getByRole('dialog', {
            name: 'Export fuel records',
        });
        expect(exportDialog).toHaveTextContent('Petron PO');
        fireEvent.click(
            within(exportDialog).getByRole('button', { name: 'Prepare file' }),
        );
        expect(mockPost.mock.calls.at(-1)?.[1]).toMatchObject({
            fuel_source: 'petron_partner',
        });
    });

    it('gates Record refuel (office proxy) action by record_proxy_fuel and self-actor guard, submits multipart payload, and shows proxy callout on logged record', () => {
        const verifiedPo = createVerifiedPetronRequest({
            is_po_expired: false,
        });
        window.history.replaceState({}, '', '/?view=fuel&fuel_request=204');

        // 1. Without record_proxy_fuel -> hidden
        const { rerender } = render(
            <FuelSurface
                requests={[verifiedPo]}
                capabilities={createCapabilities({ record_proxy_fuel: false })}
                currentUserId={1}
            />,
        );

        const detail = screen.getByRole('region', {
            name: 'Fuel request details',
        });
        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        expect(
            screen.queryByRole('menuitem', {
                name: 'Record refuel (office proxy)…',
            }),
        ).toBeNull();

        // 2. With record_proxy_fuel=true but currentUserId is the requester -> hidden (BR-FUL-014)
        rerender(
            <FuelSurface
                requests={[verifiedPo]}
                capabilities={createCapabilities({ record_proxy_fuel: true })}
                currentUserId={verifiedPo.requester.id}
            />,
        );
        expect(
            screen.queryByRole('menuitem', {
                name: 'Record refuel (office proxy)…',
            }),
        ).toBeNull();

        // 3. With record_proxy_fuel=true and independent manager -> shown ABOVE Cancel request…
        rerender(
            <FuelSurface
                requests={[verifiedPo]}
                capabilities={createCapabilities({ record_proxy_fuel: true })}
                currentUserId={1}
            />,
        );

        const menuItems = screen.getAllByRole('menuitem');
        const labels = menuItems.map((item) => item.textContent);
        const proxyIndex = labels.indexOf('Record refuel (office proxy)…');
        const cancelIndex = labels.indexOf('Cancel request…');
        expect(proxyIndex).toBeGreaterThan(-1);
        expect(cancelIndex).toBeGreaterThan(proxyIndex);

        fireEvent.click(menuItems[proxyIndex]);
        const proxyDialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });

        fireEvent.change(within(proxyDialog).getByLabelText(/Proxy reason/i), {
            target: { value: 'Operator phone out of battery at Petron' },
        });
        fireEvent.change(
            within(proxyDialog).getByLabelText(/Actual quantity \(L\)/i),
            { target: { value: '240' } },
        );
        const slipFile = new File(['receipt'], 'slip.jpg', {
            type: 'image/jpeg',
        });
        fireEvent.change(
            within(proxyDialog).getByLabelText(/Receipt \/ charge slip file/i),
            { target: { files: [slipFile] } },
        );

        fireEvent.click(
            within(proxyDialog).getByRole('button', {
                name: 'Record fuel log',
            }),
        );

        expect(mockPost).toHaveBeenCalledWith(
            '/operations/fuel-requests/204/proxy-log',
            expect.objectContaining({
                proxy_reason: 'Operator phone out of battery at Petron',
                quantity_litres: '240',
                fuel_station: 'Petron Balagtas - MacArthur Hwy',
                receipt: slipFile,
            }),
            expect.objectContaining({
                forceFormData: true,
                preserveScroll: true,
            }),
        );
        expect(mockPost.mock.calls[0][1]).not.toHaveProperty('dispensed_at');

        const proxyOptions = mockPost.mock.calls[0][2] as {
            onSuccess?: () => void;
        };
        act(() => {
            proxyOptions.onSuccess?.();
        });
        expect(
            screen.queryByRole('dialog', {
                name: 'Record refuel (office proxy)',
            }),
        ).toBeNull();

        // 4. Logged record with is_proxy_recorded displays proxy-log-callout
        const loggedBase = createSampleRequests()[4];
        const proxyLoggedRequest: FuelRequestViewModel = {
            ...loggedBase,
            id: 205,
            reference: 'FUEL-REQ-205',
            logs: [
                {
                    ...loggedBase.logs![0],
                    id: 2005,
                    recorded_by: { id: 1, name: 'Manager Alice' },
                    is_proxy_recorded: true,
                    proxy_reason: 'Operator phone out of battery at Petron',
                },
            ],
        };

        render(
            <FuelRequestDetail
                request={proxyLoggedRequest}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        const proxyCallout = screen.getByTestId('proxy-log-callout');
        expect(proxyCallout).toHaveTextContent(
            'Recorded by office proxy · Manager Alice',
        );
        expect(proxyCallout).toHaveTextContent(
            'Operator phone out of battery at Petron',
        );
    });
});

describe('Fuel web fixes (U1-U6, B3, B5, NEW-2, NEW-3)', () => {
    it('surfaces 422 server errors inside active dialogs via FuelSurface onError and clears on close/reopen', () => {
        window.history.replaceState({}, '', '/?view=fuel&fuel_request=101');

        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
                currentUserId={1}
            />,
        );

        const detail = screen.getByRole('region', {
            name: 'Fuel request details',
        });

        // Open Reject dialog and trigger server 422 via Inertia onError
        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        fireEvent.click(screen.getByRole('menuitem', { name: 'Reject…' }));

        const rejectDialog = screen.getByRole('dialog', {
            name: 'Reject 150 L diesel?',
        });
        fireEvent.change(within(rejectDialog).getByLabelText(/^Reason/i), {
            target: { value: 'Duplicate' },
        });
        fireEvent.click(
            within(rejectDialog).getByRole('button', {
                name: 'Reject request',
            }),
        );

        const rejectOptions = mockPost.mock.calls[0][2] as {
            onError?: (errors: Record<string, string>) => void;
        };
        act(() => {
            rejectOptions.onError?.({
                status: 'This request is already Approved.',
            });
        });

        const alert = within(rejectDialog).getByRole('alert');
        expect(alert).toHaveTextContent('This request is already Approved.');
        expect(alert).toHaveFocus();

        // Closing and reopening clears stale server errors
        fireEvent.click(
            within(rejectDialog).getByRole('button', { name: 'Cancel' }),
        );
        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        fireEvent.click(screen.getByRole('menuitem', { name: 'Reject…' }));
        const reopened = screen.getByRole('dialog', {
            name: 'Reject 150 L diesel?',
        });
        expect(within(reopened).queryByRole('alert')).toBeNull();
    });

    it('supports active_po filter chip and URL parsing', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=active_po',
        );
        expect(readFuelUrl(window.location.href).status).toBe('active_po');

        window.history.replaceState({}, '', '/?view=fuel');
        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
                stats={{
                    total: 10,
                    pending: 2,
                    approved: 1,
                    verified: 3,
                    active_po: 2,
                    expired_po: 1,
                    logged: 4,
                    cancelled: 0,
                    anomalies: 0,
                    receipt_review: 0,
                }}
            />,
        );

        const activePoBtn = screen.getByRole('button', {
            name: 'Active PO (2)',
        });
        expect(activePoBtn).toBeInTheDocument();
        fireEvent.click(activePoBtn);
        expect(lastVisitUrl().searchParams.get('fuel_status')).toBe(
            'active_po',
        );
    });

    it('enforces self-cancel and self-receipt-review guards and renders Replaced by jump link + Validity states', () => {
        const onSelectRequest = vi.fn();
        const activePo: FuelRequestViewModel = {
            ...createSampleRequests()[3],
            id: 401,
            reference: 'FUEL-REQ-401',
            requester: { id: 1, name: 'Manager Alice' },
            status: { value: 'verified', label: 'Released' },
            fuel_source: {
                value: 'petron_partner',
                label: 'Petron partner (PO)',
                short_label: 'Petron PO',
            },
            po_number: 'FPO-2026-0401',
            po_expires_at: '2099-12-10T10:00:00Z',
            is_po_expired: false,
        };

        // Self-actor cannot cancel their own verified PO
        const { rerender } = render(
            <FuelRequestDetail
                request={activePo}
                capabilities={createCapabilities()}
                currentUserId={1}
                onTransition={vi.fn()}
            />,
        );
        expect(
            screen.getByTestId('fuel-authorization-inset'),
        ).toHaveTextContent(/Valid until/i);
        expect(
            screen.queryByRole('button', { name: 'More request actions' }),
        ).toBeNull();

        // Self-recorder cannot click Mark exception reviewed
        const selfLogged: FuelRequestViewModel = {
            ...createSampleRequests()[4],
            id: 402,
            logs: [
                {
                    ...createSampleRequests()[4].logs![0],
                    id: 9001,
                    receipt_path: null,
                    receipt_url: null,
                    no_receipt_reason: {
                        value: 'vendor_no_receipt',
                        label: 'Vendor gave no receipt',
                    },
                    requires_receipt_review: true,
                    recorded_by: { id: 1, name: 'Manager Alice' },
                },
            ],
        };
        rerender(
            <FuelRequestDetail
                request={selfLogged}
                capabilities={createCapabilities()}
                currentUserId={1}
                onTransition={vi.fn()}
                onReviewReceipt={vi.fn()}
            />,
        );
        expect(
            screen.queryByRole('button', { name: 'Mark exception reviewed' }),
        ).toBeNull();
        expect(
            screen.getByTestId('self-receipt-review-guard'),
        ).toHaveTextContent(
            'You requested or logged this fuel, so another manager with verification rights must review it (segregation of duties).',
        );

        // Non-verifier sees the neutral office review message
        rerender(
            <FuelRequestDetail
                request={selfLogged}
                capabilities={createCapabilities({ verify_fuel: false })}
                currentUserId={2}
                onTransition={vi.fn()}
                onReviewReceipt={vi.fn()}
            />,
        );
        expect(screen.queryByTestId('self-receipt-review-guard')).toBeNull();
        expect(
            screen.getByText('Waiting for the office to review it.'),
        ).toBeInTheDocument();

        // Cancelled PO shows Voided (was valid until ...) and clickable Replaced by button
        const cancelledReplaced: FuelRequestViewModel = {
            ...activePo,
            id: 403,
            requester: { id: 10, name: 'Operator Bob' },
            status: { value: 'cancelled', label: 'Cancelled' },
            cancelled_at: '2026-12-01T14:00:00Z',
            superseded_by_request_id: 404,
            superseded_by_reference: 'FUEL-REQ-404',
            superseded_by_po_number: 'FPO-2026-0404',
        };
        rerender(
            <FuelRequestDetail
                request={cancelledReplaced}
                capabilities={createCapabilities()}
                currentUserId={1}
                onTransition={vi.fn()}
                onSelectRequest={onSelectRequest}
            />,
        );
        const inset = screen.getByTestId('fuel-authorization-inset');
        expect(inset).toHaveTextContent(/Voided \(was valid until /i);
        const jumpBtn = within(inset).getByRole('button', {
            name: 'FPO-2026-0404',
        });
        fireEvent.click(jumpBtn);
        expect(onSelectRequest).toHaveBeenCalledWith(404, 'FPO-2026-0404');
    });

    it('leads to the flagged refuels, and wires the weekly fuel source, purchase orders and error', async () => {
        const { unmount } = render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities({ view_fuel_summary: false })}
                stats={{
                    total: 30,
                    pending: 2,
                    approved: 1,
                    verified: 2,
                    logged: 25,
                    anomalies: 4,
                    receipt_review: 0,
                }}
            />,
        );

        expect(
            screen.queryByRole('tab', { name: 'Weekly summary' }),
        ).toBeNull();
        fireEvent.click(
            screen.getByRole('button', { name: 'Review flagged refuels (4)' }),
        );
        expect(lastVisitUrl().searchParams.get('fuel_tab')).toBe('logs');
        expect(lastVisitUrl().searchParams.get('fuel_status')).toBe(
            'anomalies',
        );
        unmount();

        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                jsonResponse(
                    weeklyFuelSummary({ summary: { unpriced_litres: 120 } }),
                ),
            )
            .mockResolvedValueOnce(jsonResponse(null, 500));
        vi.stubGlobal('fetch', fetchMock);

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption&fuel_status=logged&fuel_source=petron_partner',
            );

            render(
                <FuelSurface
                    requests={[createSampleRequests()[4]]}
                    capabilities={createCapabilities({
                        view_fuel_summary: true,
                    })}
                />,
            );

            const summary = await screen.findByTestId('weekly-fuel-summary');
            expect(fetchMock).toHaveBeenCalledWith(
                '/operations/reports/weekly-fuel-summary?fuel_source=petron_partner',
                expect.objectContaining({ credentials: 'same-origin' }),
            );
            expect(
                within(summary).getByTestId('weekly-petron-compliance'),
            ).toHaveTextContent('82.5%');
            expect(
                within(summary).getByTestId('weekly-unpriced-litres'),
            ).toHaveTextContent('120 L has no price yet');
            expect(
                within(summary).getByTestId('weekly-po-hygiene'),
            ).toHaveTextContent('3 open, 1 expired, 2 replaced, 1 cancelled');

            fireEvent.change(
                screen.getByRole('combobox', { name: 'Fuel source' }),
                { target: { value: 'on_site_bowser' } },
            );

            expect(await screen.findByRole('alert')).toHaveTextContent(
                'Could not load the fuel summary',
            );
            expect(screen.queryByTestId('weekly-fuel-summary')).toBeNull();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('never shows one fuel source under another source filter', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce(
                    jsonResponse(
                        weeklyFuelSummary({
                            summary: { unpriced_litres: 120 },
                        }),
                    ),
                )
                .mockReturnValue(new Promise(() => undefined)),
        );

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption&fuel_status=logged&fuel_source=petron_partner',
            );
            render(
                <FuelSurface
                    requests={[createSampleRequests()[4]]}
                    capabilities={createCapabilities({
                        view_fuel_summary: true,
                    })}
                />,
            );
            await screen.findByText(/120 L has no price yet/);

            fireEvent.change(
                screen.getByRole('combobox', { name: 'Fuel source' }),
                { target: { value: 'on_site_bowser' } },
            );
            expect(screen.queryByText(/120 L has no price yet/)).toBeNull();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('renders PDF receipts in an accessible iframe and normalizes station punctuation identically to backend', () => {
        const pdfRequest: FuelRequestViewModel = {
            ...createSampleRequests()[4],
            fuel_source: {
                value: 'petron_partner',
                label: 'Petron partner (PO)',
                short_label: 'Petron PO',
            },
            logs: [
                {
                    ...createSampleRequests()[4].logs![0],
                    receipt_path: 'receipts/slip.pdf',
                    receipt_url: '/operations/attachments/55/download',
                    receipt_mime_type: 'application/pdf',
                },
            ],
        };

        render(
            <FuelRequestDetail
                request={pdfRequest}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'View charge slip' }),
        );
        const dialog = screen.getByRole('dialog', {
            name: 'Charge slip for FUEL-REQ-105',
        });
        const iframe = within(dialog).getByTitle(
            'Charge slip for FUEL-REQ-105',
        );
        expect(iframe.tagName).toBe('IFRAME');
        expect(iframe).toHaveAttribute(
            'src',
            '/operations/attachments/55/download?inline=1',
        );
        expect(iframe).not.toHaveAttribute('scrolling', 'no');
        expect(
            within(dialog).getByRole('link', { name: /Open full size/i }),
        ).toHaveAttribute(
            'href',
            '/operations/attachments/55/download?inline=1',
        );

        // Punctuation parity with TransitionFuelRequest::normalizeStation
        expect(
            isStationMismatch(
                'petron_partner',
                'Petron Balagtas - MacArthur Hwy',
                'Petron Balagtas, MacArthur Hwy',
            ),
        ).toBe(false);
        expect(
            isStationMismatch('petron_partner', null, 'Shell Balagtas'),
        ).toBe(true);
        expect(isStationMismatch('petron_partner', null, 'Petron C-5')).toBe(
            false,
        );
    });

    it('reloads with cleared status filter and search hint when jumping to a superseded_by replacement not in the current list', () => {
        window.history.replaceState(
            null,
            '',
            '/operations?section=fuel&fuel_status=cancelled&fuel_request=901',
        );
        const cancelledOnly: FuelRequestViewModel[] = [
            {
                ...createSampleRequests()[0],
                id: 901,
                reference: 'FUEL-OLD-901',
                status: { value: 'cancelled', label: 'Cancelled' },
                fuel_source: {
                    value: 'petron_partner',
                    label: 'Petron partner (PO)',
                    short_label: 'Petron PO',
                },
                po_number: 'FPO-2026-0901',
                superseded_by_request_id: 902,
                superseded_by_reference: 'FUEL-NEW-902',
                superseded_by_po_number: 'FPO-2026-0902',
            },
        ];

        render(
            <FuelSurface
                requests={cancelledOnly}
                capabilities={createCapabilities()}
            />,
        );

        const jumpButton = screen.getByRole('button', {
            name: 'FPO-2026-0902',
        });
        fireEvent.click(jumpButton);

        const [jumpedUrl] = (router.get as ReturnType<typeof vi.fn>).mock
            .calls[0];
        const parsed = new URL(jumpedUrl, 'http://localhost');
        expect(parsed.searchParams.get('fuel_status')).toBeNull();
        expect(parsed.searchParams.get('fuel_request')).toBe('902');
        expect(parsed.searchParams.get('fuel_search')).toBe('FPO-2026-0902');
    });

    it('shows how far each unit is over or under as the server compared it', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                jsonResponse(
                    weeklyFuelSummary({
                        by_asset: [
                            // For km/L a lower rate is worse; the server knows.
                            weeklyFuelUnit({
                                asset_id: 11,
                                asset_code: 'TRK-HIGH',
                                average_burn_rate: 5,
                                baseline_burn_rate: 10,
                                over_percent: 100,
                            }),
                            weeklyFuelUnit({
                                asset_id: 12,
                                asset_code: 'TRK-ECON',
                                average_burn_rate: 12.5,
                                baseline_burn_rate: 10,
                                over_percent: -20,
                                anomaly_count: 0,
                            }),
                            weeklyFuelUnit({
                                asset_id: 13,
                                asset_code: 'CRN-501',
                                average_burn_rate: 15,
                                baseline_burn_rate: 10,
                                burn_rate_unit: 'L/hr',
                                over_percent: 50,
                            }),
                        ],
                    }),
                ),
            ),
        );

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption',
            );
            render(
                <FuelSurface
                    requests={[]}
                    capabilities={createCapabilities()}
                />,
            );

            const rows = within(
                await screen.findByRole('table', {
                    name: 'Litres, cost and fuel rate by unit',
                }),
            )
                .getAllByRole('row')
                .slice(1);
            expect(rows).toHaveLength(3);
            expect(rows[0]).toHaveTextContent('TRK-HIGH');
            expect(rows[0]).toHaveTextContent('100% over · 1 flagged');
            expect(rows[1]).toHaveTextContent('TRK-ECON');
            expect(rows[1]).toHaveTextContent('20% under');
            expect(rows[2]).toHaveTextContent('15 L/hr');
            expect(rows[2]).toHaveTextContent('50% over · 1 flagged');
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('exports the week that is on screen', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(jsonResponse(weeklyFuelSummary())),
        );

        try {
            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption&fuel_week=2026-11-18',
            );
            render(
                <FuelSurface
                    requests={[]}
                    capabilities={createCapabilities()}
                />,
            );
            await screen.findByTestId('weekly-fuel-summary');
            openFuelExport();

            const dialog = screen.getByRole('dialog', {
                name: 'Export fuel records',
            });
            expect(within(dialog).getByLabelText('Report')).toHaveValue(
                'weekly_fuel_consumption',
            );
            expect(within(dialog).getByLabelText(/^From/)).toHaveValue(
                '2026-11-16',
            );
            expect(within(dialog).getByLabelText(/^To/)).toHaveValue(
                '2026-11-22',
            );
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('keeps FuelExportModal truthful when status and search filters are active and only applies fuel_source', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_tab=logs&fuel_status=anomalies&fuel_source=petron_partner&fuel_search=CRN-01',
        );

        const { unmount } = render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities({
                    export_reports: true,
                    view_fuel_summary: false,
                })}
            />,
        );

        openFuelExport();

        const dialog = screen.getByRole('dialog', {
            name: 'Export fuel records',
        });
        expect(dialog).toHaveTextContent('Petron PO');
        expect(within(dialog).getByLabelText('Report')).toHaveValue(
            'fuel_logs',
        );
        expect(dialog).toHaveTextContent(
            'List status and search filters apply to the table only; exports include all statuses for the selected date range and fuel source',
        );
        expect(dialog).not.toHaveTextContent('search: "CRN-01"');
        expect(dialog).not.toHaveTextContent('Flagged, to review');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Prepare file' }),
        );
        expect(mockPost).toHaveBeenCalledWith(
            '/operations/reports/exports',
            expect.objectContaining({
                export_type: 'fuel_logs',
                fuel_source: 'petron_partner',
            }),
            expect.objectContaining({
                preserveScroll: true,
                preserveState: true,
            }),
        );
        unmount();

        // When only status + search are active (fuel_source=all), no Active filters chip is claimed
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=pending&fuel_search=TRK-202',
        );

        render(
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities({ export_reports: true })}
            />,
        );

        openFuelExport();
        const noSourceDialog = screen.getByRole('dialog', {
            name: 'Export fuel records',
        });
        expect(within(noSourceDialog).queryByText('Active filters')).toBeNull();
        expect(noSourceDialog).not.toHaveTextContent('Pending review');
        expect(noSourceDialog).not.toHaveTextContent('search: "TRK-202"');
        expect(noSourceDialog).toHaveTextContent(
            'List status and search filters apply to the table only; exports include all statuses for the selected date range and fuel source',
        );
        fireEvent.click(
            within(noSourceDialog).getByRole('button', {
                name: 'Prepare file',
            }),
        );
        expect(mockPost.mock.calls.at(-1)?.[1]).not.toHaveProperty(
            'fuel_source',
        );
    });

    it('appends inline=1 to API attachment PDF URLs while preserving query and hash and leaving image URLs untouched', () => {
        const apiPdfRequest: FuelRequestViewModel = {
            ...createSampleRequests()[4],
            logs: [
                {
                    ...createSampleRequests()[4].logs![0],
                    receipt_path: 'receipts/slip.pdf',
                    receipt_url: '/api/v1/attachments/77/download?v=2#page=3',
                    receipt_mime_type: 'application/pdf',
                },
            ],
        };

        const { unmount } = render(
            <FuelRequestDetail
                request={apiPdfRequest}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'View receipt' }));
        const pdfDialog = screen.getByRole('dialog', {
            name: 'Receipt for FUEL-REQ-105',
        });
        const iframe = within(pdfDialog).getByTitle('Receipt for FUEL-REQ-105');
        expect(iframe).toHaveAttribute(
            'src',
            '/api/v1/attachments/77/download?v=2&inline=1#page=3',
        );
        expect(
            within(pdfDialog).getByRole('link', { name: /Open full size/i }),
        ).toHaveAttribute(
            'href',
            '/api/v1/attachments/77/download?v=2&inline=1#page=3',
        );
        unmount();

        // Non-PDF attachment image URL stays untouched
        const imageRequest: FuelRequestViewModel = {
            ...createSampleRequests()[4],
            logs: [
                {
                    ...createSampleRequests()[4].logs![0],
                    receipt_path: 'receipts/slip.jpg',
                    receipt_url: '/operations/attachments/88/download',
                    receipt_mime_type: 'image/jpeg',
                },
            ],
        };

        render(
            <FuelRequestDetail
                request={imageRequest}
                capabilities={createCapabilities()}
                onTransition={vi.fn()}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'View receipt' }));
        const imgDialog = screen.getByRole('dialog', {
            name: 'Receipt for FUEL-REQ-105',
        });
        expect(
            within(imgDialog).getByRole('img', {
                name: 'Receipt for FUEL-REQ-105',
            }),
        ).toHaveAttribute('src', '/operations/attachments/88/download');
        expect(
            within(imgDialog).getByRole('link', { name: /Open full size/i }),
        ).toHaveAttribute('href', '/operations/attachments/88/download');
    });

    it('forwards optional dispensed_at as ISO-8601 in FuelSurface proxy-log multipart submission', () => {
        const verifiedPo: FuelRequestViewModel = {
            ...createSampleRequests()[3],
            id: 210,
            reference: 'FUEL-REQ-210',
            status: { value: 'verified', label: 'Released' },
            fuel_source: {
                value: 'petron_partner',
                label: 'Petron partner (PO)',
                short_label: 'Petron PO',
            },
            authorized_station_code: 'PET-BLG',
            authorized_station_name: 'Petron Balagtas - MacArthur Hwy',
            po_number: 'FPO-2026-0210',
            is_po_expired: false,
        };

        window.history.replaceState({}, '', '/?view=fuel&fuel_request=210');

        render(
            <FuelSurface
                requests={[verifiedPo]}
                capabilities={createCapabilities({ record_proxy_fuel: true })}
                currentUserId={1}
            />,
        );

        const detail = screen.getByRole('region', {
            name: 'Fuel request details',
        });
        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'More request actions',
            }),
        );
        fireEvent.click(
            screen.getByRole('menuitem', {
                name: 'Record refuel (office proxy)…',
            }),
        );

        const proxyDialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });
        const localPumpTime = '2026-12-02T10:30';
        const expectedIso = new Date(localPumpTime).toISOString();

        fireEvent.change(within(proxyDialog).getByLabelText(/Proxy reason/i), {
            target: { value: 'Recorded from Petron charge slip after shift' },
        });
        fireEvent.change(
            within(proxyDialog).getByLabelText(/Actual quantity \(L\)/i),
            { target: { value: '245' } },
        );
        fireEvent.change(within(proxyDialog).getByLabelText(/Dispensed at/i), {
            target: { value: localPumpTime },
        });
        fireEvent.change(
            within(proxyDialog).getByLabelText(/No receipt reason/i),
            { target: { value: 'vendor_no_receipt' } },
        );
        fireEvent.click(
            within(proxyDialog).getByRole('button', {
                name: 'Record fuel log',
            }),
        );

        expect(mockPost).toHaveBeenCalledWith(
            '/operations/fuel-requests/210/proxy-log',
            expect.objectContaining({
                proxy_reason: 'Recorded from Petron charge slip after shift',
                quantity_litres: '245',
                dispensed_at: expectedIso,
                no_receipt_reason: 'vendor_no_receipt',
            }),
            expect.objectContaining({
                forceFormData: true,
                preserveScroll: true,
            }),
        );
    });

    it('keeps Recent fuel exports on Fuel for users without Reports, filtered to fuel datasets with retry, download, auto-polling, and admin copy', () => {
        vi.useFakeTimers();

        try {
            render(
                <FuelSurface
                    requests={createSampleRequests()}
                    hasReportsNav={false}
                    capabilities={createCapabilities({ export_reports: true })}
                    exports={[
                        {
                            id: 'f-ready',
                            export_type: {
                                value: 'fuel_logs',
                                label: 'Fuel receipts & logs',
                            },
                            format: 'CSV',
                            status: { value: 'completed', label: 'Completed' },
                            filters: null,
                            file_size_bytes: 1024,
                            row_count: 10,
                            error_message: null,
                            expires_at: null,
                            created_at: '2026-12-20T08:00:00Z',
                            completed_at: '2026-12-20T08:01:00Z',
                            is_downloadable: true,
                            can_download: true,
                            is_expired: false,
                            download_url:
                                '/operations/reports/exports/f-ready/download?sig=1',
                            can_retry: false,
                            retry_url: null,
                        },
                        {
                            id: 'f-failed',
                            export_type: {
                                value: 'weekly_fuel_consumption',
                                label: 'Weekly fuel consumption summary',
                            },
                            format: 'PDF',
                            status: { value: 'failed', label: 'Failed' },
                            filters: null,
                            file_size_bytes: null,
                            row_count: null,
                            error_message: 'Timed out.',
                            expires_at: null,
                            created_at: '2026-12-20T08:02:00Z',
                            completed_at: null,
                            is_downloadable: false,
                            can_download: false,
                            is_expired: false,
                            download_url: null,
                            can_retry: true,
                            retry_url:
                                '/operations/reports/exports/f-failed/retry',
                        },
                        {
                            id: 'f-proc',
                            export_type: {
                                value: 'fuel_logs',
                                label: 'Fuel receipts & logs',
                            },
                            format: 'PDF',
                            status: {
                                value: 'processing',
                                label: 'Processing',
                            },
                            filters: null,
                            file_size_bytes: null,
                            row_count: null,
                            error_message: null,
                            expires_at: null,
                            created_at: null,
                            completed_at: null,
                            is_downloadable: false,
                            can_download: false,
                            is_expired: false,
                            download_url: null,
                            can_retry: false,
                            retry_url: null,
                        },
                        {
                            id: 'other-ds',
                            export_type: {
                                value: 'dispatches',
                                label: 'Dispatch lifecycle',
                            },
                            format: 'CSV',
                            status: { value: 'completed', label: 'Completed' },
                            filters: null,
                            file_size_bytes: 512,
                            row_count: 5,
                            error_message: null,
                            expires_at: null,
                            created_at: null,
                            completed_at: null,
                            is_downloadable: true,
                            can_download: true,
                            is_expired: false,
                            download_url: '/other',
                            can_retry: false,
                            retry_url: null,
                        },
                    ]}
                />,
            );

            const panel = screen.getByRole('region', {
                name: 'Recent fuel exports',
            });
            expect(
                within(panel).getByRole('link', {
                    name: 'Download Fuel receipts & logs CSV',
                }),
            ).toHaveAttribute(
                'href',
                '/operations/reports/exports/f-ready/download?sig=1',
            );
            expect(
                within(panel).queryByText(/Dispatch lifecycle/i),
            ).not.toBeInTheDocument();

            fireEvent.click(
                within(panel).getByRole('button', {
                    name: 'Retry Weekly fuel consumption summary PDF',
                }),
            );
            expect(mockPost).toHaveBeenCalledWith(
                '/operations/reports/exports/f-failed/retry',
                {},
                expect.objectContaining({ preserveScroll: true }),
            );

            act(() => {
                vi.advanceTimersByTime(4000);
            });
            expect(router.reload).toHaveBeenCalledWith({
                only: ['reportExports'],
                ...keepPageOnFailure,
            });

            openFuelExport();
            const dialog = screen.getByRole('dialog', {
                name: 'Export fuel records',
            });
            expect(within(dialog).queryByRole('link')).toBeNull();
            fireEvent.click(
                within(dialog).getByRole('button', { name: 'Prepare file' }),
            );
            const postOpts = mockPost.mock.calls.at(-1)?.[2] as {
                onSuccess?: (page: unknown) => void;
            };
            act(() => {
                postOpts.onSuccess?.({
                    props: { flash: { report_export_id: 'file-1' } },
                });
            });
            expect(
                screen.getByRole('dialog', {
                    name: 'Your file is being prepared',
                }),
            ).toHaveTextContent('Recent fuel exports');
            expect(screen.queryByRole('link', { name: /Reports/ })).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('supports anomaly review and enforces single-manager SoD notice for unreviewed anomalies', () => {
        const onReviewAnomaly = vi.fn();
        const baseRequest = createSampleRequests()[4];
        const anomalyRequest: FuelRequestViewModel = {
            ...baseRequest,
            id: 501,
            requester: { id: 10, name: 'Operator Bob' },
            logs: [
                {
                    ...baseRequest.logs![0],
                    id: 9501,
                    is_anomaly: true,
                    requires_anomaly_review: true,
                    anomaly_reason:
                        'Fuel consumption exceeded baseline by 35%.',
                    anomaly_reviewed_at: null,
                    anomaly_review_note: null,
                    anomaly_reviewed_by: null,
                    recorded_by: { id: 10, name: 'Operator Bob' },
                },
            ],
        };

        const { rerender } = render(
            <FuelRequestDetail
                request={anomalyRequest}
                capabilities={createCapabilities({ verify_fuel: true })}
                currentUserId={1}
                onTransition={vi.fn()}
                onReviewAnomaly={onReviewAnomaly}
            />,
        );

        expect(
            screen.getByText('Fuel consumption exceeded baseline by 35%.'),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Mark anomaly reviewed' }),
        );
        fireEvent.change(
            screen.getByLabelText('Anomaly review note (optional)'),
            { target: { value: 'Verified generator transfer' } },
        );
        fireEvent.click(screen.getByRole('button', { name: 'Confirm review' }));
        expect(onReviewAnomaly).toHaveBeenCalledWith(
            9501,
            'Verified generator transfer',
        );

        // Self-logged anomaly shows explicit SoD notice to a verifier
        rerender(
            <FuelRequestDetail
                request={{
                    ...anomalyRequest,
                    requester: { id: 1, name: 'Manager Alice' },
                }}
                capabilities={createCapabilities({ verify_fuel: true })}
                currentUserId={1}
                onTransition={vi.fn()}
                onReviewAnomaly={onReviewAnomaly}
            />,
        );
        expect(
            screen.queryByRole('button', { name: 'Mark anomaly reviewed' }),
        ).toBeNull();
        expect(
            screen.getByTestId('self-anomaly-review-guard'),
        ).toHaveTextContent(/segregation of duties/i);

        // Reviewed anomaly keeps historical reason and displays reviewer metadata
        rerender(
            <FuelRequestDetail
                request={{
                    ...anomalyRequest,
                    logs: [
                        {
                            ...anomalyRequest.logs![0],
                            requires_anomaly_review: false,
                            anomaly_reviewed_at: '2026-12-05T10:00:00Z',
                            anomaly_reviewed_by: {
                                id: 2,
                                name: 'Manager Carlos',
                            },
                            anomaly_review_note: 'Verified generator transfer',
                        },
                    ],
                }}
                capabilities={createCapabilities({ verify_fuel: true })}
                currentUserId={1}
                onTransition={vi.fn()}
                onReviewAnomaly={onReviewAnomaly}
            />,
        );
        expect(
            screen.getByText('Fuel consumption exceeded baseline by 35%.'),
        ).toBeInTheDocument();
        expect(screen.getByTestId('anomaly-reviewed-meta')).toHaveTextContent(
            /Anomaly reviewed/i,
        );
        expect(screen.getByTestId('anomaly-reviewed-meta')).toHaveTextContent(
            /Manager Carlos/i,
        );
    });
});

describe('the footer beside a filtered list', () => {
    const released = (id: number) =>
        createSampleRequests().map((request) =>
            request.id === id
                ? ({
                      ...request,
                      status: { value: 'verified', label: 'Released' },
                  } as FuelRequestViewModel)
                : request,
        );
    const surface = (
        requests: FuelRequestViewModel[],
        total: number,
        keptOpenId?: number,
    ) => (
        <FuelSurface
            requests={requests.filter((request) =>
                [101, 102].includes(request.id),
            )}
            capabilities={createCapabilities()}
            pagination={{
                current_page: 1,
                last_page: 1,
                per_page: 25,
                total,
                kept_open_id: keptOpenId,
            }}
        />
    );

    beforeEach(() => forgetDecided());
    afterEach(() => vi.restoreAllMocks());

    const approveThenReturn = () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=pending&fuel_request=101',
        );
        mockPost.mockImplementation((_url, _data, options) => {
            options?.onSuccess?.();
            options?.onFinish?.();
        });
        const view = render(surface(createSampleRequests(), 2));
        fireEvent.click(
            screen.getByRole('button', { name: 'Approve & release' }),
        );
        fireEvent.click(
            within(
                screen.getByRole('dialog', { name: 'Approve & release fuel' }),
            ).getByRole('button', { name: 'Approve & release' }),
        );
        view.unmount();
    };

    it('no longer says "just" a minute later', () => {
        approveThenReturn();
        const later = Date.now() + 61_000;
        vi.spyOn(Date, 'now').mockReturnValue(later);

        render(surface(released(101), 1, 101));

        expect(screen.getByText('1 waiting, 1 also open')).toBeInTheDocument();
    });

    it('does not say "just" to someone else in the same tab', () => {
        approveThenReturn();
        mockAuthUser = { id: 2, name: 'Manager Bob' };

        render(surface(released(101), 1, 101));

        expect(screen.getByText('1 waiting, 1 also open')).toBeInTheDocument();
    });

    it('counts the released request apart from those still waiting', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=pending&fuel_request=101',
        );
        mockPost.mockImplementation((_url, _data, options) => {
            options?.onSuccess?.();
            options?.onFinish?.();
        });
        const view = render(surface(createSampleRequests(), 2));
        expect(screen.getByText('2 requests')).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Approve & release' }),
        );
        fireEvent.click(
            within(
                screen.getByRole('dialog', { name: 'Approve & release fuel' }),
            ).getByRole('button', { name: 'Approve & release' }),
        );
        view.rerender(surface(released(101), 1, 101));

        expect(
            screen.getByText('1 waiting, 1 just released'),
        ).toBeInTheDocument();
    });

    it('still says so after the section reloads with a new surface', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=pending&fuel_request=101',
        );
        mockPost.mockImplementation((_url, _data, options) => {
            options?.onSuccess?.();
            options?.onFinish?.();
        });
        const view = render(surface(createSampleRequests(), 2));
        fireEvent.click(
            screen.getByRole('button', { name: 'Approve & release' }),
        );
        fireEvent.click(
            within(
                screen.getByRole('dialog', { name: 'Approve & release fuel' }),
            ).getByRole('button', { name: 'Approve & release' }),
        );
        view.unmount();

        render(surface(released(101), 1, 101));

        expect(
            screen.getByText('1 waiting, 1 just released'),
        ).toBeInTheDocument();
    });

    it('says a request opened from a link is only kept open', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_status=pending&fuel_request=101',
        );
        render(surface(released(101), 1, 101));

        expect(screen.getByText('1 waiting, 1 also open')).toBeInTheDocument();
    });
});

describe('an export form left for an SOS', () => {
    it('is pointed out on the Fuel page', () => {
        discardDrafts('');
        const surface = (
            <FuelSurface
                requests={createSampleRequests()}
                capabilities={createCapabilities()}
            />
        );
        const first = render(surface);
        act(() => {
            window.dispatchEvent(new CustomEvent('core2:fuel-export'));
        });
        fireEvent.change(screen.getByLabelText(/^From/), {
            target: { value: '2026-12-23' },
        });
        first.unmount();

        render(surface);

        expect(
            screen.getByText(
                'Your unfinished export is kept. Open it again to go on.',
            ),
        ).toBeInTheDocument();
        discardDrafts('');
    });
});
