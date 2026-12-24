import { router } from '@inertiajs/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportsSurface } from '@/components/workspace/exports-workspace-section';
import type {
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    router: {
        post: vi.fn(),
        reload: vi.fn(),
    },
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        errors: {},
        processing: false,
        setData: vi.fn(),
        post: vi.fn(),
        reset: vi.fn(),
    }),
}));

const capabilities: WorkspaceCapabilities = {
    create_dispatch: false,
    convert_service_request: false,
    create_rental_dispatch: false,
    view_tracking: false,
    forward_fuel: false,
    approve_fuel: false,
    verify_fuel: false,
    decide_approval: false,
    update_asset_status: false,
    safety_lockdown_asset: false,
    inspect_asset: false,
    maintain_asset: false,
    request_gpt_assistance: false,
    decide_gpt_recommendation: false,
    retry_gpt_recommendation: false,
    attachment_policy: {
        owner_type: 'job_report',
        max_bytes: 1,
        max_count: 1,
        accepted_mime_types: [],
    },
    view_asset_reports: false,
    export_reports: true,
    manage_notifications: false,
    view_archive: false,
    restore_dispatch: false,
    view_sos: false,
    respond_sos: false,
};

function makeExport(
    overrides: Partial<ReportExportViewModel> = {},
): ReportExportViewModel {
    return {
        id: 'exp-1',
        export_type: { value: 'fuel_logs', label: 'Fuel receipts & logs' },
        format: 'CSV',
        status: { value: 'failed', label: 'Failed' },
        filters: { fuel_source: 'petron_partner' },
        file_size_bytes: null,
        row_count: null,
        error_message: 'Export timed out.',
        expires_at: null,
        created_at: '2026-12-20T08:00:00Z',
        completed_at: null,
        is_downloadable: false,
        can_download: false,
        is_expired: false,
        download_url: null,
        can_retry: false,
        retry_url: null,
        ...overrides,
    };
}

describe('ExportsSurface', () => {
    beforeEach(() => {
        vi.mocked(router.post).mockReset();
        vi.mocked(router.reload).mockReset();
    });

    it('gates Retry strictly on can_retry and retry_url, never on non-owner or expired rows', () => {
        render(
            <ExportsSurface
                capabilities={capabilities}
                exports={[
                    makeExport({
                        id: 'failed-no-perm',
                        status: { value: 'failed', label: 'Failed' },
                        can_retry: false,
                        retry_url: null,
                    }),
                    makeExport({
                        id: 'expired-row',
                        export_type: {
                            value: 'dispatches',
                            label: 'Dispatch lifecycle',
                        },
                        format: 'PDF',
                        status: { value: 'expired', label: 'Expired' },
                        is_expired: true,
                        can_retry: false,
                        retry_url: null,
                        error_message: null,
                    }),
                    makeExport({
                        id: 'failed-allowed',
                        export_type: {
                            value: 'job_reports',
                            label: 'Completion records',
                        },
                        format: 'CSV',
                        status: { value: 'failed', label: 'Failed' },
                        can_retry: true,
                        retry_url:
                            '/operations/reports/exports/failed-allowed/retry',
                    }),
                ]}
            />,
        );

        expect(screen.getAllByRole('button', { name: /Retry/i })).toHaveLength(
            1,
        );
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Retry Completion records CSV',
            }),
        );
        expect(router.post).toHaveBeenCalledWith(
            '/operations/reports/exports/failed-allowed/retry',
            {},
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('posts a fresh export request when Request again is clicked on an expired row', () => {
        render(
            <ExportsSurface
                capabilities={capabilities}
                exports={[
                    makeExport({
                        id: 'expired-1',
                        export_type: {
                            value: 'fuel_logs',
                            label: 'Fuel receipts & logs',
                        },
                        format: 'CSV',
                        filters: {
                            date_from: '2026-12-01',
                            fuel_source: 'petron_partner',
                        },
                        status: { value: 'expired', label: 'Expired' },
                        is_expired: true,
                        can_retry: false,
                        retry_url: null,
                        error_message: null,
                    }),
                ]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Request again Fuel receipts & logs CSV',
            }),
        );
        expect(router.post).toHaveBeenCalledWith(
            '/operations/reports/exports',
            {
                export_type: 'fuel_logs',
                format: 'csv',
                date_from: '2026-12-01',
                fuel_source: 'petron_partner',
            },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('gates system_audit option in embedded RequestExportForm on capabilities.view_audit', () => {
        const { rerender } = render(
            <ExportsSurface
                embedded
                capabilities={{ ...capabilities, view_audit: false }}
                exports={[]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Request data export' }),
        );
        expect(
            screen.queryByRole('option', { name: 'System audit' }),
        ).not.toBeInTheDocument();

        rerender(
            <ExportsSurface
                embedded
                capabilities={{ ...capabilities, view_audit: true }}
                exports={[]}
            />,
        );
        expect(
            screen.getByRole('option', { name: 'System audit' }),
        ).toBeInTheDocument();
    });
});
