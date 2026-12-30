import { router } from '@inertiajs/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FuelExportModal } from '@/components/workspace/fuel/fuel-export-modal';
import { FuelSurfaceExports } from '@/components/workspace/fuel/surface/fuel-surface-export-dialogs';
import type { FuelSurfaceState } from '@/components/workspace/fuel/surface/use-fuel-surface';
import { discardDrafts } from '@/hooks/use-kept-draft';

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ props: {} }),
    Link: ({ children, href }: React.ComponentProps<'a'>) => (
        <a href={href}>{children}</a>
    ),
    router: { post: vi.fn(), reload: vi.fn(), visit: vi.fn() },
}));

function surface(
    week: string,
    overrides: Record<string, unknown> = {},
): FuelSurfaceState {
    return {
        exports: [],
        capabilities: { export_reports: true },
        hasReportsNav: true,
        state: { fuelSource: 'all' },
        exportOpen: true,
        setExportOpen: vi.fn(),
        exportSession: 1,
        exportFilterSummary: null,
        hasUnexportedListFilters: false,
        isWeekly: true,
        // The summary is still loading, or failed: there is no `data`.
        weeklyReport: { week, data: null },
        ...overrides,
    } as unknown as FuelSurfaceState;
}

const from = () => screen.getByLabelText(/^From/);
const to = () => screen.getByLabelText(/^To/);

beforeEach(() => {
    discardDrafts('');
    vi.useFakeTimers({ toFake: ['Date'] });
    // Wednesday 30 December 2026 in Manila.
    vi.setSystemTime(new Date('2026-12-30T02:00:00Z'));
    vi.mocked(router.post).mockReset();
    // The size check is not what these tests are about.
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>(() => {})),
    );
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('Fuel export dates', () => {
    it('covers Monday to Sunday of the chosen week before the summary answers', () => {
        render(<FuelSurfaceExports surface={surface('2026-11-18')} />);

        expect(from()).toHaveValue('2026-11-16');
        expect(to()).toHaveValue('2026-11-22');
    });

    it('covers the running week when no week is chosen', () => {
        render(<FuelSurfaceExports surface={surface('')} />);

        expect(from()).toHaveValue('2026-12-28');
        expect(to()).toHaveValue('2027-01-03');
    });

    it('moves the dates with the week and keeps the other choices', () => {
        const props = {
            open: true,
            initialDataset: 'weekly_fuel_consumption' as const,
            onClose: vi.fn(),
        };
        const { rerender } = render(
            <FuelExportModal
                {...props}
                initialDateFrom="2026-11-16"
                initialDateTo="2026-11-22"
            />,
        );
        fireEvent.click(
            screen.getByRole('radio', { name: /Document \(PDF\)/ }),
        );

        rerender(
            <FuelExportModal
                {...props}
                initialDateFrom="2026-11-09"
                initialDateTo="2026-11-15"
            />,
        );

        expect(from()).toHaveValue('2026-11-09');
        expect(to()).toHaveValue('2026-11-15');
        expect(
            screen.getByRole('radio', { name: /Document \(PDF\)/ }),
        ).toBeChecked();
    });

    const prepare = () => {
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onSuccess?.({
                props: { flash: { report_export_id: 'file-1' } },
            } as never);
        });
        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));
    };

    it('asks for the fuel source on screen and keeps the ready message', () => {
        render(
            <FuelSurfaceExports
                surface={surface('2026-11-18', {
                    state: { fuelSource: 'petron_partner' },
                    exportFilterSummary: 'Petron PO',
                })}
            />,
        );
        prepare();

        expect(router.post).toHaveBeenCalledWith(
            '/operations/reports/exports',
            {
                export_type: 'weekly_fuel_consumption',
                format: 'csv',
                date_from: '2026-11-16',
                date_to: '2026-11-22',
                fuel_source: 'petron_partner',
            },
            expect.objectContaining({
                only: ['reportExports', 'flash', 'sos_strip'],
            }),
        );
        expect(
            screen.getByRole('dialog', { name: 'Your file is being prepared' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: 'Open Generated files' }),
        ).toBeInTheDocument();
    });

    it('keeps the fuel source when the other fuel file is chosen, and offers only fuel files', () => {
        render(
            <FuelSurfaceExports
                surface={surface('2026-11-18', {
                    state: { fuelSource: 'petron_partner' },
                })}
            />,
        );
        const choices = screen.getByLabelText('Report');
        expect(
            Array.from(choices.querySelectorAll('option'), (o) => o.value),
        ).toEqual(['fuel_logs', 'weekly_fuel_consumption']);

        fireEvent.change(choices, { target: { value: 'fuel_logs' } });
        prepare();

        expect(vi.mocked(router.post).mock.calls[0][1]).toMatchObject({
            export_type: 'fuel_logs',
            fuel_source: 'petron_partner',
        });
    });

    it('names the list on Fuel for people without a Reports page', () => {
        render(
            <FuelSurfaceExports
                surface={surface('2026-11-18', { hasReportsNav: false })}
            />,
        );
        expect(
            screen.queryByRole('link', {
                name: 'See past fuel exports in Reports',
            }),
        ).toBeNull();
        prepare();

        const dialog = screen.getByRole('dialog', {
            name: 'Your file is being prepared',
        });
        expect(dialog).toHaveTextContent('Recent fuel exports');
        expect(dialog.querySelector('a')).toBeNull();
    });
});
