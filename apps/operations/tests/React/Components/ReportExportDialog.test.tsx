import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportExportDialog } from '@/components/workspace/reports/export/report-export-dialog';
import { discardDrafts } from '@/hooks/use-kept-draft';
import type {
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    router: { post: vi.fn(), reload: vi.fn() },
    usePage: () => ({ props: {} }),
    Link: ({
        href,
        children,
        ...rest
    }: {
        href: string;
        children: React.ReactNode;
    }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}));

const capabilities = {
    view_dispatch_report: true,
    view_operator_report: true,
    view_asset_reports: true,
    view_fuel_summary: true,
    view_sos: true,
    view_audit: false,
    view_tracking: false,
} as WorkspaceCapabilities;

const preset = {
    dataset: 'dispatch_outcomes',
    from: '2026-12-21',
    to: '2026-12-27',
    filters: { outcome: 'late' },
    filterLabels: ['Finished late'],
};

const estimate = (rows: number, pdf: string | null = null) => ({
    rows,
    limit: { csv: 10000, pdf: 1000 },
    ok: { csv: true, pdf: pdf === null },
    message: { csv: null, pdf },
    date_basis: 'Scheduled start',
});

const readyFile = {
    id: 'ready-1',
    export_type: {
        value: 'dispatch_outcomes',
        label: 'Dispatch Results Export',
    },
    format: 'CSV',
    status: { value: 'completed', label: 'Completed' },
    filters: {
        date_from: '2026-12-21',
        date_to: '2026-12-27',
    },
    created_at: '2026-12-30T01:00:00Z',
    is_downloadable: true,
    can_download: true,
    download_url: '/operations/reports/exports/ready-1/download',
} as unknown as ReportExportViewModel;

let fetchMock: ReturnType<typeof vi.fn>;

const answer = (body: unknown, status = 200) =>
    fetchMock.mockImplementation(
        async () => new Response(JSON.stringify(body), { status }),
    );

/** The server names the file it is making. */
const queued = (id: string) =>
    ({
        props: {
            flash: { tone: 'success', message: 'Asked', report_export_id: id },
        },
    }) as never;

describe('ReportExportDialog', () => {
    beforeEach(() => {
        discardDrafts('');
        vi.mocked(router.post).mockReset();
        fetchMock = vi.fn();
        answer(estimate(42));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => vi.unstubAllGlobals());

    const open = (props = {}) =>
        render(
            <ReportExportDialog
                preset={preset}
                capabilities={capabilities}
                onClose={vi.fn()}
                {...props}
            />,
        );

    it('starts from the open report and its days, and says the size first', async () => {
        open();

        expect(screen.getByLabelText('Report')).toHaveValue(
            'dispatch_outcomes',
        );
        expect(screen.getByLabelText(/^From/)).toHaveValue('2026-12-21');
        expect(screen.getByText('Finished late')).toBeInTheDocument();
        expect(await screen.findByText('42 rows.')).toBeInTheDocument();
        expect(
            screen.getByText('Days count by: Scheduled start.'),
        ).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/reports/exports/estimate?export_type=dispatch_outcomes&date_from=2026-12-21&date_to=2026-12-27&outcome=late',
            expect.anything(),
        );
    });

    it('asks for the file with the same choices and then points to it', async () => {
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onSuccess?.(queued('ready-1'));
        });
        const view = open();
        await screen.findByText('42 rows.');

        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));

        expect(router.post).toHaveBeenCalledWith(
            '/operations/reports/exports',
            {
                export_type: 'dispatch_outcomes',
                format: 'csv',
                date_from: '2026-12-21',
                date_to: '2026-12-27',
                outcome: 'late',
            },
            expect.objectContaining({
                only: ['reportExports', 'flash', 'sos_strip'],
            }),
        );
        view.rerender(
            <ReportExportDialog
                preset={preset}
                capabilities={capabilities}
                onClose={vi.fn()}
                exports={[readyFile]}
            />,
        );
        expect(
            screen.getByRole('link', { name: 'Download file' }),
        ).toHaveAttribute(
            'href',
            '/operations/reports/exports/ready-1/download',
        );
        expect(
            screen.getByRole('link', { name: 'Open Generated files' }),
        ).toHaveAttribute('href', '/?view=reports&report=exports');
    });

    it('never offers a file that was already there before asking', async () => {
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onSuccess?.(queued('new-1'));
        });
        // Same report and days, made earlier, maybe with other filters.
        open({ exports: [readyFile] });
        await screen.findByText('42 rows.');

        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));

        expect(
            screen.getByRole('dialog', { name: 'Your file is being prepared' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('link', { name: 'Download file' }),
        ).toBeNull();
    });

    it('offers the file it asked for, not a newer one of the same report and days', async () => {
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onSuccess?.(queued('asked-1'));
        });
        const asked = {
            ...readyFile,
            id: 'asked-1',
            created_at: '2026-12-30T00:59:00Z',
            download_url: '/operations/reports/exports/asked-1/download',
        };
        const being = {
            ...asked,
            status: { value: 'processing', label: 'Processing' },
            is_downloadable: false,
            can_download: false,
            download_url: null,
        } as unknown as ReportExportViewModel;
        const view = open({ exports: [being] });
        await screen.findByText('42 rows.');
        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));

        const withFiles = (exports: ReportExportViewModel[]) => (
            <ReportExportDialog
                preset={preset}
                capabilities={capabilities}
                onClose={vi.fn()}
                exports={exports}
            />
        );
        view.rerender(withFiles([readyFile, being]));
        expect(
            screen.queryByRole('link', { name: 'Download file' }),
        ).toBeNull();

        view.rerender(withFiles([readyFile, asked]));
        expect(
            screen.getByRole('link', { name: 'Download file' }),
        ).toHaveAttribute(
            'href',
            '/operations/reports/exports/asked-1/download',
        );
    });

    it('shows the refusal of a period with too many refuels', async () => {
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onError?.({ to: 'Too many refuels for one file.' });
        });
        open();
        await screen.findByText('42 rows.');

        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));

        expect(
            screen.getAllByText('Too many refuels for one file.').length,
        ).toBeGreaterThan(0);
    });

    it('says why a file is too large and does not ask for it', async () => {
        answer(estimate(1500, 'A PDF holds at most 1,000 rows. Choose CSV.'));
        open();
        await screen.findByText('1,500 rows.');

        fireEvent.click(screen.getByRole('radio', { name: /PDF/ }));

        expect(
            screen.getByText('A PDF holds at most 1,000 rows. Choose CSV.'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Prepare file' }),
        ).toBeDisabled();
    });

    it('drops the filters when another report is chosen, and offers only permitted ones', async () => {
        open();
        const report = screen.getByLabelText('Report');

        expect(
            screen.queryByRole('option', { name: 'System audit trail' }),
        ).not.toBeInTheDocument();

        fireEvent.change(report, { target: { value: 'operator_summary' } });

        expect(screen.queryByText('Finished late')).not.toBeInTheDocument();
        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/reports/exports/estimate?export_type=operator_summary&date_from=2026-12-21&date_to=2026-12-27',
                expect.anything(),
            ),
        );
    });

    it('offers the audit trail to people who may read it', () => {
        open({ capabilities: { ...capabilities, view_audit: true } });

        expect(
            screen.getByRole('option', { name: 'System audit trail' }),
        ).toBeInTheDocument();
    });

    it('needs both days for totals of a period', async () => {
        open();
        fireEvent.change(screen.getByLabelText(/^From/), {
            target: { value: '' },
        });
        await act(async () => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Prepare file' }),
            );
        });

        expect(
            screen.getAllByText('Choose a start date.').length,
        ).toBeGreaterThan(0);
        expect(router.post).not.toHaveBeenCalled();
    });
});
