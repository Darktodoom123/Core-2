import { router } from '@inertiajs/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportsSurface } from '@/components/workspace/exports-workspace-section';
import { FuelExportModal } from '@/components/workspace/fuel/fuel-export-modal';
import {
    fuelCounts,
    overExpectedText,
    TAB_FILTERS,
} from '@/components/workspace/fuel/fuel-helpers';
import { FuelLogRecord } from '@/components/workspace/fuel/fuel-log-record';
import { FuelConsumptionTable } from '@/components/workspace/fuel/fuel-records-panel';
import { FuelRequestProgress } from '@/components/workspace/fuel/fuel-request-progress';
import { RecentFuelExportsPanel } from '@/components/workspace/fuel/surface/recent-fuel-exports-panel';
import { FuelByUnitSection } from '@/components/workspace/fuel/weekly/fuel-by-unit-section';
import { OverExpectedSection } from '@/components/workspace/fuel/weekly/over-expected-section';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import type {
    FuelLogViewModel,
    FuelRequestViewModel,
    ReportExportViewModel,
    WorkspaceCapabilities,
    WorkspaceNavigationItem,
} from '@/types/workspace';
import {
    weeklyFuelLogRow,
    weeklyFuelSummary,
    weeklyFuelUnit,
} from '../fixtures/weekly-fuel-summary';

const page = vi.hoisted(() => ({ verifyFuel: true }));

vi.mock('@inertiajs/react', () => ({
    Link: ({ children, href }: ComponentProps<'a'>) => (
        <a href={href}>{children}</a>
    ),
    router: {
        post: vi.fn(),
        reload: vi.fn(),
        visit: vi.fn(),
        on: () => () => {},
    },
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        errors: {},
        processing: false,
        setData: vi.fn(),
        post: vi.fn(),
        reset: vi.fn(),
    }),
    usePage: () => ({
        props: {
            auth: { user: { id: 1, name: 'Maria', email: 'm@example.test' } },
            capabilities: { verify_fuel: page.verifyFuel },
            flash: {},
            errors: {},
        },
        url: '/?view=fuel',
        component: 'Workspace',
        version: null,
    }),
}));

const burnReason =
    'Effective burn rate (23.10 L/hr) exceeds baseline (14.00 L/hr) by +65.0%';

function burnFlaggedLog(
    overrides: Partial<FuelLogViewModel> = {},
): FuelLogViewModel {
    return {
        ...weeklyFuelLogRow().log,
        variance_percentage: '0.00',
        variance_litres: '0.00',
        display_burn_rate: '23.10',
        display_burn_rate_unit: 'L/hr',
        is_anomaly: true,
        anomaly_reason: burnReason,
        requires_anomaly_review: true,
        over_expected: { litres: 73, cost: 4562.5, percent: 65 },
        ...overrides,
    };
}

function exportRow(
    overrides: Partial<ReportExportViewModel> = {},
): ReportExportViewModel {
    return {
        id: 'file-1',
        export_type: { value: 'fuel_logs', label: 'Fuel Logs' },
        format: 'CSV',
        status: { value: 'completed', label: 'Completed' },
        filters: { date_from: '2026-12-21', date_to: '2026-12-27' },
        period_label: 'Dec 21 – Dec 27, 2026',
        file_size_bytes: 100,
        row_count: 3,
        error_message: null,
        expires_at: null,
        created_at: '2026-12-30T02:00:00Z',
        completed_at: '2026-12-30T02:00:05Z',
        is_downloadable: true,
        can_download: true,
        is_expired: false,
        download_url: '/operations/reports/exports/file-1/download',
        retry_url: null,
        ...overrides,
    };
}

beforeEach(() => {
    page.verifyFuel = true;
    vi.mocked(router.post).mockReset();
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>(() => {})),
    );
});

afterEach(() => vi.unstubAllGlobals());

describe('after a fuel export', () => {
    it('says when the file is ready and offers the download', () => {
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onSuccess?.({
                props: { flash: { report_export_id: 'file-1' } },
            } as never);
        });
        const props = {
            open: true,
            initialDataset: 'fuel_logs' as const,
            initialDateFrom: '2026-12-21',
            initialDateTo: '2026-12-27',
            pastExportsHref: '/?view=reports&report=exports',
            onClose: vi.fn(),
        };
        const { rerender } = render(<FuelExportModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));

        expect(screen.getByRole('dialog')).toHaveTextContent(
            'Your file is being prepared',
        );
        expect(
            screen.getByRole('link', { name: 'Open Generated files' }),
        ).toHaveAttribute('href', '/?view=reports&report=exports');

        rerender(<FuelExportModal {...props} exports={[exportRow()]} />);

        expect(screen.getByRole('dialog')).toHaveTextContent(
            'Your file is ready',
        );
        expect(
            screen.getByRole('link', { name: 'Download file' }),
        ).toHaveAttribute(
            'href',
            '/operations/reports/exports/file-1/download',
        );
    });
});

describe('over-use in litres and pesos', () => {
    it('words the server figures', () => {
        expect(
            overExpectedText({ litres: 73, cost: 4562.5, percent: 65 }),
        ).toBe('About 73 L more than expected (65%), ₱4,562.50');
        expect(
            overExpectedText({ litres: -11, cost: null, percent: -10 }),
        ).toBe('About 11 L less than expected (10%)');
        expect(overExpectedText({ litres: 0, cost: 0, percent: 0 })).toBe(
            'As expected',
        );
        expect(overExpectedText({ litres: 0, cost: 0, percent: 2 })).toBe(
            'Less than 1 L more than expected (2%)',
        );
    });

    it('shows them per unit and per refuel on the weekly screen', () => {
        const data = weeklyFuelSummary();
        render(
            <OverExpectedSection
                data={data}
                onOpen={{ href: () => '/', open: vi.fn() }}
            />,
        );

        expect(
            screen.getByText('About 182 L more than expected, ₱11,830.00'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('About 133 L more than expected (80%), ₱8,645.00'),
        ).toBeInTheDocument();
    });

    it('shows the unit total in the fuel by unit table, and never zero for an unjudged unit', () => {
        render(
            <FuelByUnitSection
                units={[
                    weeklyFuelUnit(),
                    weeklyFuelUnit({
                        asset_id: 6,
                        asset_code: 'EQP-1',
                        over_percent: null,
                        over_litres: null,
                        over_cost: null,
                        anomaly_count: 0,
                    }),
                ]}
            />,
        );
        const rows = screen.getAllByRole('row');

        expect(rows[1]).toHaveTextContent(
            'About 182 L more than expected, ₱11,830.00',
        );
        expect(rows[2]).toHaveTextContent('Not evaluated');
        expect(rows[2]).not.toHaveTextContent('0 L more');
    });
});

describe('a flagged refuel', () => {
    const record = {
        reference: 'FUEL-REQ-105',
        canReviewReceipt: false,
        reviewPending: false,
        busy: false,
    };

    it('leads with the burn rate that flagged it, not a 0% quantity difference', () => {
        render(<FuelLogRecord {...record} log={burnFlaggedLog()} />);

        expect(
            screen.getByText('About 73 L more than expected (65%), ₱4,562.50'),
        ).toBeInTheDocument();
        expect(screen.queryByText(/vs requested/)).not.toBeInTheDocument();
    });

    it('leads with the quantity when the quantity flagged it', () => {
        render(
            <FuelLogRecord
                {...record}
                log={burnFlaggedLog({
                    variance_percentage: '25.00',
                    variance_litres: '20.00',
                    anomaly_reason:
                        'Quantity variance (+25.0%) exceeds 15% threshold (Requested: 80.00 L, Actual: 100.00 L)',
                    over_expected: null,
                })}
            />,
        );

        expect(screen.getByText('+25.0% vs requested')).toBeInTheDocument();
    });

    it('gives the same reason in the flagged list', () => {
        const log = burnFlaggedLog();
        const request = {
            ...weeklyFuelLogRow().request,
            status: { value: 'logged', label: 'Logged' },
            logs: [log],
        } as unknown as FuelRequestViewModel;

        render(
            <FuelConsumptionTable
                records={[{ request, log }]}
                selectedId={null}
                onSelect={vi.fn()}
            />,
        );

        expect(screen.getAllByRole('row')[1]).toHaveTextContent(
            'About 73 L more than expected (65%)',
        );
        expect(screen.getAllByRole('row')[1]).not.toHaveTextContent(
            'vs requested',
        );
    });
});

describe('one word for each state', () => {
    it('calls the released stage Released and a declined one Rejected', () => {
        const request = {
            status: { value: 'rejected', label: 'Rejected' },
            logs: [],
        } as unknown as FuelRequestViewModel;
        render(<FuelRequestProgress request={request} />);
        const progress = screen.getByRole('group', {
            name: 'Fuel request progress',
        });

        expect(
            within(progress).getByRole('listitem', {
                name: /^Rejected: rejected/,
            }),
        ).toBeInTheDocument();
        expect(progress).toHaveTextContent('Released');
        expect(progress).not.toHaveTextContent(/Verified|Declined/);
    });

    it('can filter rejected and withdrawn requests, with counts that add up', () => {
        const counts = fuelCounts(
            {
                total: 30,
                pending: 4,
                approved: 1,
                verified: 2,
                logged: 20,
                rejected: 1,
                withdrawn: 1,
                cancelled: 1,
                anomalies: 0,
                receipt_review: 0,
            },
            [],
        );

        expect(TAB_FILTERS.requests).toEqual(
            expect.arrayContaining(['rejected', 'withdrawn']),
        );
        expect([counts.rejected, counts.withdrawn]).toEqual([1, 1]);
        expect(
            counts.pending +
                counts.approved +
                counts.verified +
                counts.logged +
                counts.rejected +
                counts.withdrawn +
                counts.cancelled,
        ).toBe(counts.all);
    });
});

describe('generated files', () => {
    it('names the days each file covers', () => {
        render(
            <>
                <ExportsSurface
                    exports={[exportRow()]}
                    capabilities={
                        { export_reports: true } as WorkspaceCapabilities
                    }
                />
                <RecentFuelExportsPanel exports={[exportRow()]} />
            </>,
        );

        expect(
            screen.getAllByText(/Period: Dec 21 – Dec 27, 2026/),
        ).toHaveLength(2);
    });
});

describe('the Fuel sidebar number', () => {
    const navigation: WorkspaceNavigationItem[] = [
        { id: 'fuel', key: 'fuel', label: 'Fuel', group: null },
    ];

    function badgeTitle(verifyFuel: boolean): string | null {
        page.verifyFuel = verifyFuel;
        const view = render(
            <LiveWorkspaceShell
                navigation={navigation}
                section="fuel"
                stale={false}
                refreshing={false}
                pendingFuelCount={3}
                showNotifications={false}
                onRefreshNotifications={vi.fn()}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
            >
                <p>Fuel</p>
            </LiveWorkspaceShell>,
        );
        const title =
            view.container
                .querySelector('[title*="Requests"]')
                ?.getAttribute('title') ?? null;
        view.unmount();

        return title;
    }

    it('says what it counts', () => {
        expect(badgeTitle(true)).toBe('Requests to decide or release');
        expect(badgeTitle(false)).toBe('Requests to decide');
    });
});
