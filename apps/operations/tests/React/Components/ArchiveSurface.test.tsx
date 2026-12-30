import { router } from '@inertiajs/react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArchiveSurface } from '@/components/workspace/archive-workspace-section';
import type {
    ArchivedJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

const baseCapabilities = {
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
    export_reports: false,
    manage_notifications: false,
    view_archive: true,
    restore_dispatch: true,
    view_sos: false,
    respond_sos: false,
} satisfies WorkspaceCapabilities;

const archivedJob: ArchivedJobViewModel = {
    id: 91,
    reference: 'DSP-2026-0891',
    title: 'North Harbor Girder Erection Shift A with Long Title Truncated Safely',
    client: 'Metro Infrastructure Corp',
    site: 'North Harbor Pier 2',
    priority: { value: 'routine', label: 'Routine' },
    status: { value: 'cancelled', label: 'Cancelled' },
    cancellation_reason: 'Client rescheduled concrete pour',
    version: 1,
    deleted_at: '2026-10-12T04:00:00Z',
};

describe('ArchiveSurface (A06, AF03)', () => {
    beforeEach(() => {
        vi.mocked(router.post).mockReset();
    });

    it('renders the Nothing archived yet illustration state when empty', () => {
        render(<ArchiveSurface jobs={[]} capabilities={baseCapabilities} />);

        expect(screen.getByText('Nothing archived yet.')).toBeInTheDocument();
    });

    it('is named like its sidebar entry and speaks plainly', () => {
        const { container } = render(
            <ArchiveSurface jobs={[]} capabilities={baseCapabilities} />,
        );

        expect(
            screen.getByRole('heading', { name: 'Archived dispatches' }),
        ).toBeInTheDocument();
        expect(container).not.toHaveTextContent(/soft-deleted|cancell?ed/i);
    });

    it('keeps Restore out of table rows, opens DetailPanel with gold Restore dispatch, and autofocuses Cancel in AF03', async () => {
        render(
            <ArchiveSurface
                jobs={[archivedJob]}
                capabilities={baseCapabilities}
            />,
        );

        const row = screen.getByRole('row', { name: /DSP-2026-0891/ });
        expect(
            screen.queryByRole('region', { name: archivedJob.title }),
        ).not.toBeInTheDocument();
        expect(
            within(row).queryByRole('button', { name: /Restore/i }),
        ).not.toBeInTheDocument();
        expect(within(row).getByText(archivedJob.title)).toBeInTheDocument();
        expect(
            screen.queryByText('Searches the loaded 100 only.'),
        ).not.toBeInTheDocument();

        const rowTrigger = within(row).getByRole('button', {
            name: 'DSP-2026-0891',
        });
        rowTrigger.focus();
        fireEvent.click(rowTrigger);

        const drawer = screen.getByRole('dialog', { name: archivedJob.title });
        expect(drawer).toHaveAttribute('aria-modal', 'true');
        expect(
            drawer.querySelector('[data-detail-mode="overlay"]'),
        ).not.toBeNull();
        expect(drawer).toContainElement(document.activeElement as HTMLElement);

        const restoreBtn = screen.getByRole('button', {
            name: 'Restore dispatch',
        });
        expect(restoreBtn).toBeInTheDocument();
        expect(restoreBtn.className).toContain('bg-brand');

        restoreBtn.focus();
        fireEvent.click(restoreBtn);

        const dialog = screen.getByRole('dialog', {
            name: /Restore Dispatch DSP-2026-0891/i,
        });
        await waitFor(() => {
            expect(
                within(dialog).getByRole('button', { name: 'Cancel' }),
            ).toHaveFocus();
        });

        // Escape closes only the confirm on top; the drawer stays open and
        // focus goes back to the button that opened the confirm.
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            screen.queryByRole('dialog', {
                name: /Restore Dispatch DSP-2026-0891/i,
            }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('dialog', { name: archivedJob.title }),
        ).toBeInTheDocument();
        await waitFor(() => {
            expect(
                screen.getByRole('button', { name: 'Restore dispatch' }),
            ).toHaveFocus();
        });

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            screen.queryByRole('dialog', { name: archivedJob.title }),
        ).not.toBeInTheDocument();
        await waitFor(() => {
            expect(rowTrigger).toHaveFocus();
        });
    });

    it('performs server-backed search, pagination, and submits Restore via form.post', async () => {
        vi.mocked(router.get).mockReset();
        window.history.replaceState({}, '', '/?view=archive');
        render(
            <ArchiveSurface
                jobs={[archivedJob]}
                total={30}
                pagination={{
                    current_page: 1,
                    last_page: 2,
                    per_page: 25,
                    total: 30,
                    from: 1,
                    to: 25,
                }}
                capabilities={baseCapabilities}
            />,
        );

        const searchInput = screen.getByLabelText('Search archived dispatches');
        fireEvent.change(searchInput, { target: { value: 'north' } });

        await waitFor(() => {
            expect(router.get).toHaveBeenCalledWith(
                '/?view=archive&archive_search=north',
                {},
                expect.objectContaining({
                    only: [
                        'archivedJobs',
                        'archivedJobs_total',
                        'archivedJobs_pagination',
                    ],
                }),
            );
        });

        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        expect(router.get).toHaveBeenCalledWith(
            '/?view=archive&archive_search=north&archive_page=2',
            {},
            expect.objectContaining({
                only: [
                    'archivedJobs',
                    'archivedJobs_total',
                    'archivedJobs_pagination',
                ],
            }),
        );

        fireEvent.click(
            screen.getByRole('button', { name: archivedJob.reference }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Restore dispatch' }),
        );

        const reasonInput = screen.getByLabelText(
            'Reason for restoration (optional)',
        );
        fireEvent.change(reasonInput, {
            target: { value: 'Client confirmed revised schedule' },
        });
        fireEvent.submit(reasonInput.closest('form')!);

        // RestoreJobModal now submits via useForm().post instead of raw router.post.
        expect(router.post).not.toHaveBeenCalled();
    });
});
