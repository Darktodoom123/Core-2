import { router } from '@inertiajs/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CurrentAssignments } from '@/components/dispatch-detail/current-assignments';
import { Modal } from '@/components/ui/modal';
import { ExportReadyDialog } from '@/components/workspace/reports/export/export-ready-dialog';
import {
    ExportDraftNote,
    ReportExportDialog,
} from '@/components/workspace/reports/export/report-export-dialog';
import { OperatorReport } from '@/components/workspace/reports/operator-report';
import { OverviewReport } from '@/components/workspace/reports/overview-report';
import { takeReportLink } from '@/components/workspace/reports/report-link-focus';
import { UtilizationReport } from '@/components/workspace/reports/utilization-report';
import { WorkspaceHeaderAction } from '@/components/workspace/workspace-header-action';
import {
    FlashNotice,
    StateNotice,
} from '@/components/workspace/workspace-page/workspace-page-parts';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { createReadiness } from '@/lib/section-readiness';
import type { ReportExportViewModel, WorkspaceFlash } from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    router: {
        post: vi.fn(),
        reload: vi.fn(),
        replace: ({ url }: { url: string }) =>
            window.history.replaceState({}, '', url),
    },
    usePage: () => ({
        url: window.location.pathname + window.location.search,
        props: { auth: { user: { id: 1 } } },
    }),
    Link: ({
        href,
        children,
        ...rest
    }: React.ComponentProps<'a'> & { href: string }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}));

const days = { from: '2026-12-21', to: '2026-12-27' };
const preset = { dataset: 'dispatch_outcomes', ...days };

let fetchMock: ReturnType<typeof vi.fn>;
const answer = (body: unknown) =>
    fetchMock.mockImplementation(
        async () => new Response(JSON.stringify(body), { status: 200 }),
    );

beforeEach(() => {
    discardDrafts('');
    takeReportLink();
    window.history.replaceState({}, '', '/?view=reports');
    vi.mocked(router.post).mockReset();
    fetchMock = vi.fn();
    answer({ rows: 4, message: { csv: null, pdf: null } });
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const dialog = (onClose = vi.fn()) => (
    <ReportExportDialog preset={preset} onClose={onClose} />
);
const from = () => screen.getByLabelText(/^From/);
const FILLED = 'What you chose before is filled in again.';
const KEPT = 'Your unfinished export is kept. Open it again to go on.';
const RETENTION = 'Download within 24 hours. Files are deleted after 7 days.';

describe('an export form left for an SOS', () => {
    it('is filled in again on return and says so', () => {
        const first = render(dialog());
        fireEvent.change(from(), { target: { value: '2026-12-23' } });
        fireEvent.click(screen.getByRole('radio', { name: /PDF/ }));
        // Opening an SOS replaces the page without closing the dialog.
        first.unmount();

        const note = render(<ExportDraftNote dataset="dispatch_outcomes" />);
        expect(screen.getByText(KEPT)).toBeInTheDocument();
        note.unmount();

        render(dialog());
        expect(screen.getByText(FILLED)).toBeInTheDocument();
        expect(from()).toHaveValue('2026-12-23');
        expect(screen.getByRole('radio', { name: /PDF/ })).toBeChecked();
    });

    it('is forgotten when closed, but PDF stays chosen for the next one', () => {
        const onClose = vi.fn();
        const first = render(dialog(onClose));
        fireEvent.change(from(), { target: { value: '2026-12-23' } });
        fireEvent.click(screen.getByRole('radio', { name: /PDF/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalled();
        first.unmount();

        render(<ExportDraftNote dataset="dispatch_outcomes" />);
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
        render(dialog());
        expect(screen.queryByText(FILLED)).not.toBeInTheDocument();
        expect(from()).toHaveValue('2026-12-21');
        expect(screen.getByRole('radio', { name: /PDF/ })).toBeChecked();
    });
});

describe('the days of an export form', () => {
    const otherWeek = {
        dataset: 'dispatch_outcomes',
        from: '2026-12-28',
        to: '2027-01-03',
    };
    const onOtherWeek = (
        <ReportExportDialog preset={otherWeek} onClose={vi.fn()} />
    );
    const to = () => screen.getByLabelText(/^To/);

    it('are the kept ones when it opens on a screen showing other days', () => {
        const first = render(dialog());
        fireEvent.change(from(), { target: { value: '2026-12-23' } });
        first.unmount();

        render(onOtherWeek);

        expect(screen.getByText(FILLED)).toBeInTheDocument();
        expect(from()).toHaveValue('2026-12-23');
        expect(to()).toHaveValue('2026-12-27');
    });

    it('follow the screen when it moves while the form is open', () => {
        const view = render(dialog());
        fireEvent.change(from(), { target: { value: '2026-12-23' } });

        view.rerender(onOtherWeek);
        expect(from()).toHaveValue('2026-12-28');
        expect(to()).toHaveValue('2027-01-03');
        view.unmount();

        render(onOtherWeek);
        expect(from()).toHaveValue('2026-12-28');
    });
});

describe('asking for a file', () => {
    it('names the report and days, says how long it is kept, and adds no toast', () => {
        const flash = {
            tone: 'success',
            message: 'Export task requested.',
            report_export_id: 'a-1',
        } as WorkspaceFlash;
        vi.mocked(router.post).mockImplementation((_url, _data, options) => {
            options?.onSuccess?.({ props: { flash } } as never);
        });
        const view = render(dialog());
        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));

        expect(
            screen.getByText('Dispatch results, Dec 21 – Dec 27, 2026.'),
        ).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(RETENTION);
        view.unmount();

        render(<FlashNotice flash={flash} />);
        expect(
            screen.queryByText('Export task requested.'),
        ).not.toBeInTheDocument();
        render(<StateNotice tone="info" message="Other notices stay." />);
        expect(screen.getByText('Other notices stay.')).toBeInTheDocument();
    });

    it('says the same about keeping files before asking', () => {
        render(dialog());

        expect(screen.getByText(RETENTION)).toBeInTheDocument();
    });

    it('says reversed days at once, in the words of the period control', () => {
        render(dialog());
        fireEvent.change(from(), { target: { value: '2026-12-29' } });

        expect(
            screen.getAllByText('The last day must be the first day or later.')
                .length,
        ).toBeGreaterThan(0);
        fireEvent.click(screen.getByRole('button', { name: 'Prepare file' }));
        expect(router.post).not.toHaveBeenCalled();

        fireEvent.change(from(), { target: { value: '2026-12-22' } });
        expect(
            screen.queryByText('The last day must be the first day or later.'),
        ).not.toBeInTheDocument();
    });

    it('keeps the focus in the next dialog when one replaces another', async () => {
        function Swap() {
            const [asked, setAsked] = useState(false);
            const opener = useRef<HTMLButtonElement>(null);

            return (
                <>
                    <button ref={opener}>Export report</button>
                    {asked ? (
                        <Modal
                            key="ready"
                            open
                            onClose={() => {}}
                            title="Ready"
                        >
                            <button>Download</button>
                        </Modal>
                    ) : (
                        <Modal key="form" open onClose={() => {}} title="Form">
                            <button onClick={() => setAsked(true)}>Ask</button>
                        </Modal>
                    )}
                </>
            );
        }
        render(<Swap />);
        fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
        await new Promise((resolve) => setTimeout(resolve, 60));

        expect(screen.getByRole('dialog', { name: 'Ready' })).toContainElement(
            document.activeElement as HTMLElement,
        );
    });
});

const exportFile = (ready: boolean) =>
    ({
        id: 'e1',
        format: 'csv',
        status: { value: ready ? 'completed' : 'queued', label: '' },
        is_downloadable: ready,
        can_download: true,
        download_url: ready ? '/download/e1' : null,
    }) as ReportExportViewModel;

describe('the file-is-ready dialog', () => {
    const dialog = (ready: boolean) => (
        <ExportReadyDialog
            exportId="e1"
            exports={[exportFile(ready)]}
            subject="Dispatch results, Dec 14 – Dec 20, 2026"
            onClose={() => {}}
        />
    );

    it('names the format and puts focus on the download once it is there', async () => {
        const view = render(dialog(false));
        expect(screen.getByText('Format: CSV.')).toBeInTheDocument();

        view.rerender(dialog(true));

        await waitFor(() =>
            expect(
                screen.getByRole('link', { name: 'Download file' }),
            ).toHaveFocus(),
        );
    });

    it('keeps the chosen days on the way to Generated files', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=reports&from=2026-12-14&to=2026-12-20',
        );
        render(dialog(true));

        expect(
            screen.getByRole('link', { name: 'Open Generated files' }),
        ).toHaveAttribute(
            'href',
            '/?view=reports&report=exports&from=2026-12-14&to=2026-12-20',
        );
    });
});

const operatorRow = (overrides: Record<string, unknown>) => ({
    operator_id: 1,
    name: 'Ana Operator',
    is_active: true,
    jobs_assigned: 0,
    jobs_completed: 0,
    declines: 0,
    shifts: 0,
    operating_minutes: 0,
    on_duty_minutes: 0,
    days_at_warning: 0,
    days_at_cap: 0,
    qualifications: [],
    has_credential: true,
    licence: null,
    credential_issue: null,
    ...overrides,
});

const operators = (rows: unknown[]) => ({
    data: {
        totals: {
            jobs_assigned: 2,
            jobs_completed: 1,
            declines: 0,
            operating_minutes: 0,
            days_at_warning: 0,
            days_at_cap: 0,
        },
        rows,
        meta: { current_page: 1, last_page: 1, per_page: 25, total: 3 },
    },
});

describe('Operators report', () => {
    it('says "None recorded" only for someone with no certificate or licence', async () => {
        answer(
            operators([
                operatorRow({ has_credential: false }),
                operatorRow({ operator_id: 2, name: 'Ben Operator' }),
                operatorRow({
                    operator_id: 3,
                    name: 'Cora Driver',
                    licence: { expires_at: '2028-09-30' },
                }),
                operatorRow({
                    operator_id: 4,
                    name: 'Dan Driver',
                    licence: { expires_at: null },
                }),
                operatorRow({
                    operator_id: 5,
                    name: 'Eve Medic',
                    has_credential: false,
                    qualifications: [
                        {
                            name: 'First aid',
                            expires_at: '2026-12-01',
                            is_expired: true,
                        },
                    ],
                }),
            ]),
        );
        render(<OperatorReport days={days} />);

        expect(await screen.findByText('None recorded')).toBeInTheDocument();
        expect(screen.getAllByText('None expiring')).toHaveLength(1);
        expect(
            screen.getByText('Driver licence: valid until Sep 30, 2028'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Driver licence: no expiry recorded'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('No certificate or licence recorded'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Jobs with an operator assigned'),
        ).toBeInTheDocument();
    });

    it('says what Assign refuses a certificate for, instead of "None expiring"', async () => {
        answer(
            operators([
                operatorRow({
                    credential_issue: 'Operator certification is not active',
                }),
            ]),
        );
        render(<OperatorReport days={days} />);

        expect(
            await screen.findByText('Operator certification is not active'),
        ).toBeInTheDocument();
        expect(screen.queryByText('None expiring')).not.toBeInTheDocument();
    });

    it('lists first the people the link was about', async () => {
        window.history.replaceState(
            {},
            '',
            '/?view=reports&report=operators&first=expired',
        );
        answer(operators([operatorRow({})]));
        render(<OperatorReport days={days} />);

        expect(
            await screen.findByText(
                'Operators with an expired qualification are listed first.',
            ),
        ).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/reports/operators?from=2026-12-21&to=2026-12-27&page=1&first=expired',
            expect.anything(),
        );
    });
});

const NOTE = '2 shifts (9.5 h) name no unit and are not counted here';

describe('unit use with shifts that name no unit', () => {
    it('says so on the Overview, and a report link asks for its heading', async () => {
        answer({
            data: {
                unnamed_note: NOTE,
                modules: [
                    {
                        module: 'fleet',
                        label: 'Fleet',
                        headline: '0 of 2 trucks used, 0.0 hours',
                        figures: [],
                        attention: [],
                        href: '/?view=reports&report=utilization',
                    },
                ],
            },
        });
        render(<OverviewReport days={days} />);

        expect(
            await screen.findByText(`Fleet and Equipment: ${NOTE}.`),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('link', { name: /Fleet/ }));
        expect(takeReportLink()).toBe('/?view=reports&report=utilization');
    });

    it('says so on the Fleet use report', async () => {
        answer({
            data: {
                unnamed_note: NOTE,
                totals: {
                    units: 1,
                    used_minutes: 0,
                    scheduled_minutes: 0,
                    utilization_percent: null,
                    is_capped: false,
                    actual_percent: null,
                    idle_units: 1,
                    over_scheduled_units: 0,
                    unscheduled_units: 0,
                },
                rows: [],
                meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
            },
        });
        render(<UtilizationReport days={days} group="fleet" />);

        await waitFor(() =>
            expect(screen.getByText(`${NOTE}.`)).toBeInTheDocument(),
        );
    });
});

describe('crew of a completed dispatch', () => {
    it('shows who and what did the job, without calling them active', () => {
        render(
            <CurrentAssignments
                job={
                    {
                        id: 1,
                        version: 1,
                        status: { value: 'completed', label: 'Completed' },
                        personnel_assignments: [
                            {
                                id: 1,
                                name: 'Ana Operator',
                                type: 'crane_operator',
                                response_status: {
                                    value: 'accepted',
                                    label: 'Accepted',
                                },
                            },
                        ],
                        asset_assignments: [
                            {
                                id: 2,
                                code: 'CRN-201',
                                name: 'Mobile crane',
                                type: 'primary_crane',
                            },
                        ],
                    } as never
                }
                capabilities={{} as never}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByRole('heading', { name: 'Crew and units on this job' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Ana Operator')).toBeInTheDocument();
        expect(screen.getByText('CRN-201')).toBeInTheDocument();
        expect(screen.queryByText(/active resource/i)).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Reassign|End/ }),
        ).not.toBeInTheDocument();
    });
});

describe('a header button for a section that is still loading', () => {
    it('cannot be pressed until the section listens', () => {
        const readiness = createReadiness();
        const onClick = vi.fn();
        render(
            <WorkspaceHeaderAction
                action={{ label: 'Export fuel', onClick, readiness }}
                isQuiet={false}
                isBesideBackLink={false}
            />,
        );
        const button = screen.getByRole('button', {
            name: 'Export fuel, still loading',
        });
        expect(button).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(button);
        expect(onClick).not.toHaveBeenCalled();

        let stop = () => {};
        React.act(() => {
            stop = readiness.listen();
        });
        const ready = screen.getByRole('button', { name: 'Export fuel' });
        expect(ready).not.toHaveAttribute('aria-disabled');
        fireEvent.click(ready);
        expect(onClick).toHaveBeenCalledTimes(1);
        React.act(() => stop());
    });
});
