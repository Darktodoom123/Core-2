import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsSurface } from '@/components/workspace/reports-workspace-section';
import type {
    AttachmentViewModel,
    JobReportViewModel,
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

let mockPageErrors: Record<string, string> = {};

vi.mock('@inertiajs/react', () => {
    return {
        usePage: () => ({
            props: {
                auth: { user: { id: 1, name: 'Operations Manager' } },
                flash: {},
                errors: mockPageErrors,
            },
            url: window.location.pathname + window.location.search,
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
                post: vi.fn(),
            };
        },
        router: {
            visit: vi.fn(),
            get: vi.fn(),
            post: vi.fn(),
            put: vi.fn(),
            patch: vi.fn(),
            delete: vi.fn(),
            reload: vi.fn(),
            replace: vi.fn(({ url }: { url: string }) => {
                window.history.replaceState(window.history.state, '', url);
            }),
        },
        Link: ({ children, href, ...props }: any) =>
            React.createElement('a', { href, ...props }, children),
        Head: ({ children }: any) =>
            React.createElement(React.Fragment, null, children),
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
        view_fuel_summary: true,
        export_reports: true,
        manage_notifications: true,
        view_archive: true,
        restore_dispatch: true,
        view_sos: true,
        respond_sos: true,
        ...overrides,
    };
}

function createReport(
    id: number,
    workSummary: string,
    overrides: Partial<JobReportViewModel> = {},
): JobReportViewModel {
    return {
        id,
        dispatch_job_id: 1000 + id,
        job: {
            id: 1000 + id,
            reference: `JOB-${1000 + id}`,
            title: `Job Title ${id}`,
        },
        author: {
            id: 200 + id,
            name: `Operator ${id}`,
        },
        work_summary: workSummary,
        remarks: `Remarks for ${id}`,
        started_at: '2026-09-01T08:00:00Z',
        ended_at: '2026-09-01T14:30:00Z',
        submitted_at: '2026-09-01T15:00:00Z',
        ending_meter_value: 4520,
        meter_type: 'engine_hours',
        latitude: 14.5995,
        longitude: 120.9842,
        signer_name: 'Engr. Roberto Silva',
        signer_role: 'Site General Contractor',
        signed_at: '2026-09-01T14:45:00Z',
        delay_logs: [],
        attachments: [],
        cross_references: {},
        ...overrides,
    };
}

function lastVisitUrl(): URL {
    const calls = vi.mocked(router.get).mock.calls;

    return new URL(calls[calls.length - 1][0] as string, 'http://localhost');
}

function renderReports(
    reports: JobReportViewModel[],
    props: Partial<Parameters<typeof ReportsSurface>[0]> = {},
) {
    return render(
        <ReportsSurface
            reports={reports}
            exports={[]}
            capabilities={createCapabilities()}
            {...props}
        />,
    );
}

function openReport(reference: string) {
    fireEvent.click(
        screen.getByRole('button', { name: new RegExp(reference) }),
    );

    return screen.getByRole('region', { name: 'Completion record details' });
}

const SAMPLE = [
    createReport(1, 'Erection of tower crane mast'),
    createReport(2, 'Precast wall placement'),
    createReport(3, 'Steel beam tandem lift', {
        signer_name: null,
        signer_role: null,
        signed_at: null,
    }),
];

describe('Completion records workbench', () => {
    beforeEach(() => {
        mockPageErrors = {};
        window.history.replaceState({}, '', '/?view=reports');
        vi.clearAllMocks();
    });

    it('lists completion records with no status filters and states the range plainly', () => {
        renderReports(SAMPLE, {
            pagination: {
                current_page: 1,
                last_page: 2,
                per_page: 25,
                total: 40,
            },
        });

        // The page title is in the shell header; the list is a named region.
        expect(
            screen.getByRole('region', { name: 'Completion record list' }),
        ).toBeInTheDocument();
        const filters = screen.getByRole('group', { name: 'Report filters' });
        expect(
            within(filters).queryByRole('button', {
                name: /Pending review|Approved|Needs rework|Drafts/,
            }),
        ).toBeNull();
        expect(screen.getByText('1–25 of 40 records')).toBeInTheDocument();
    });

    it("shows each record's client sign-off in the list", () => {
        renderReports(SAMPLE);
        const list = screen.getByRole('region', {
            name: 'Completion record list',
        });

        expect(list).toHaveTextContent('Engr. Roberto Silva');
        expect(list).toHaveTextContent('No client sign-off');
    });

    it('restores search and the open record from the URL and drops the retired status filter', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=reports&report_status=approved&report_search=JOB&job_report=2',
        );

        renderReports(SAMPLE);

        expect(
            screen.getByRole('searchbox', {
                name: 'Search completion records',
            }),
        ).toHaveValue('JOB');
        expect(
            screen.getByRole('region', { name: 'Completion record details' }),
        ).toHaveTextContent('Precast wall placement');
        expect(router.get).not.toHaveBeenCalled();

        // The retired status filter is ignored, then dropped on the next change.
        openReport('JOB-1001');
        expect(window.location.search).toContain('job_report=1');
        expect(window.location.search).not.toContain('report_status');
    });

    it('searches on the server once typing stops', () => {
        vi.useFakeTimers();

        try {
            renderReports(SAMPLE);
            fireEvent.change(
                screen.getByRole('searchbox', {
                    name: 'Search completion records',
                }),
                { target: { value: 'tower' } },
            );
            expect(router.get).not.toHaveBeenCalled();

            act(() => {
                vi.advanceTimersByTime(400);
            });

            expect(lastVisitUrl().searchParams.get('report_search')).toBe(
                'tower',
            );
            expect(lastVisitUrl().searchParams.get('view')).toBe('reports');
        } finally {
            vi.useRealTimers();
        }
    });

    it('opens a record only when it is picked, and closes it again', () => {
        renderReports(SAMPLE);

        expect(
            screen.queryByRole('region', { name: 'Completion record details' }),
        ).toBeNull();

        const detail = openReport('JOB-1002');
        expect(
            within(detail).getByRole('heading', {
                level: 2,
                name: 'Job Title 2',
            }),
        ).toBeInTheDocument();
        expect(window.location.search).toContain('job_report=2');

        fireEvent.click(
            within(detail).getByRole('button', {
                name: 'Close record details',
            }),
        );
        expect(
            screen.queryByRole('region', { name: 'Completion record details' }),
        ).toBeNull();
        expect(window.location.search).not.toContain('job_report');
    });

    it('has no review step: no approve, send-back or status badge', () => {
        renderReports(SAMPLE);
        const detail = openReport('JOB-1001');

        expect(
            within(detail).queryByRole('button', {
                name: /approve|send back|rework/i,
            }),
        ).toBeNull();
        expect(
            within(detail).queryByRole('textbox', { name: /note/i }),
        ).toBeNull();
        expect(detail).not.toHaveTextContent(/submitted|approved|rejected/i);
        expect(router.post).not.toHaveBeenCalled();
    });

    it('warns when no client sign-off was recorded and shows one that was', () => {
        renderReports(SAMPLE);

        let detail = openReport('JOB-1003');
        expect(detail).toHaveTextContent(
            'No client sign-off recorded. Check the paper ticket or delivery slip.',
        );

        detail = openReport('JOB-1001');
        expect(detail).toHaveTextContent(
            'Engr. Roberto Silva, Site General Contractor',
        );
        expect(detail).not.toHaveTextContent(/ready for billing|review/i);
    });

    it('shows elapsed time and the ending meter with its unit', () => {
        renderReports([
            createReport(1, 'Hoist with an hour meter', {
                ending_meter_value: 1250,
                meter_type: 'hour_meter',
            }),
        ]);
        const detail = openReport('JOB-1001');

        expect(within(detail).getByText('Elapsed')).toBeInTheDocument();
        expect(detail).toHaveTextContent('6h 30m');
        expect(detail).toHaveTextContent('1,250 hrs');
        expect(detail).not.toHaveTextContent(/billable hours|productive/i);
    });

    it('lists files with a download link and their recorded checksum', () => {
        renderReports([
            createReport(1, 'Crane load test', {
                attachments: [
                    {
                        id: 501,
                        kind: 'site_photo',
                        original_filename: 'crane_rigging.jpg',
                        size_bytes: 204800,
                        mime_type: 'image/jpeg',
                        checksum_sha256:
                            '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
                        download_url: '/storage/attachments/501.jpg',
                    } as AttachmentViewModel,
                ],
            }),
        ]);
        const detail = openReport('JOB-1001');

        expect(within(detail).getByText('Files (1)')).toBeInTheDocument();
        expect(
            within(detail).getByRole('link', {
                name: 'Download crane_rigging.jpg',
            }),
        ).toHaveAttribute('href', '/storage/attachments/501.jpg');
        expect(detail).toHaveTextContent('SHA-256 9f86d08188');
        expect(detail).not.toHaveTextContent(/verified/i);
    });

    it('lists delays, linked inspections and fuel in the detail', () => {
        renderReports([
            createReport(1, 'Lift with standby', {
                delay_logs: [
                    {
                        id: 9,
                        duty_status: 'standby',
                        standby_reason: 'waiting_for_client',
                        is_demurrage_billable: true,
                        started_at: '2026-09-01T09:00:00Z',
                        ended_at: '2026-09-01T09:45:00Z',
                        duration_minutes: 45,
                    },
                ],
                cross_references: {
                    associated_dvirs: [
                        {
                            id: 3,
                            reference: 'DVIR-3',
                            has_defects: true,
                        },
                    ],
                    associated_fuel_requests: [
                        {
                            id: 4,
                            reference: 'FR-0192',
                            quantity_litres: '180',
                        },
                    ],
                },
            }),
        ]);
        const detail = openReport('JOB-1001');

        expect(detail).toHaveTextContent('waiting for client, 45 min');
        expect(detail).toHaveTextContent('billable demurrage');
        expect(detail).toHaveTextContent('DVIR-3 (defect flagged)');
        expect(detail).toHaveTextContent('FR-0192 (180 L)');
    });

    it('offers PDF and CSV as plain downloads', () => {
        renderReports(SAMPLE);
        const detail = openReport('JOB-1001');

        expect(
            within(detail).getByRole('link', { name: 'PDF' }),
        ).toHaveAttribute('href', '/operations/job-reports/1/pdf');
        expect(
            within(detail).getByRole('button', { name: 'CSV' }),
        ).toBeInTheDocument();
    });

    it('opens the export dialog from the toolbar', () => {
        renderReports(SAMPLE, {
            exports: [
                {
                    id: 1,
                    export_type: 'job_reports',
                    status: { value: 'completed', label: 'Ready' },
                    is_expired: false,
                    date_range: 'Past 30 Days',
                    download_url: '/storage/exports/1.csv',
                    row_count: 50,
                    file_size_bytes: 1024,
                    created_at: '2026-09-01T10:00:00Z',
                    expires_at: '2026-09-08T10:00:00Z',
                } as unknown as ReportExportViewModel,
            ],
        });

        fireEvent.click(
            within(
                screen.getByRole('group', { name: 'Report filters' }),
            ).getByRole('button', { name: 'Export records (1 ready)' }),
        );
        expect(
            screen.getByRole('dialog', { name: 'Export records' }),
        ).toBeInTheDocument();
    });

    it('hides export from people who cannot export', () => {
        renderReports(SAMPLE, {
            capabilities: createCapabilities({ export_reports: false }),
        });

        expect(
            screen.queryByRole('button', { name: /Export records/ }),
        ).toBeNull();
    });

    it('opens the asset weekly report tab only for people who can see it', () => {
        window.history.replaceState({}, '', '/?view=reports&report=asset');
        const { unmount } = renderReports(SAMPLE);
        expect(
            screen.queryByRole('group', { name: 'Report filters' }),
        ).toBeNull();
        expect(
            screen.getByRole('tab', { name: 'Asset weekly' }),
        ).toHaveAttribute('aria-selected', 'true');
        unmount();

        renderReports(SAMPLE, {
            capabilities: createCapabilities({ view_asset_reports: false }),
        });
        expect(screen.queryByRole('tab', { name: 'Asset weekly' })).toBeNull();
        expect(
            screen.getByRole('group', { name: 'Report filters' }),
        ).toBeInTheDocument();
        window.history.replaceState({}, '', '/?view=reports');
    });

    it('gives each empty list one cause and one way on', () => {
        const { unmount } = renderReports([]);
        expect(
            screen.getByText('No completion records yet'),
        ).toBeInTheDocument();
        unmount();

        window.history.replaceState({}, '', '/?view=reports&report_search=zzz');
        renderReports([]);
        expect(
            screen.getByText('No records match this search'),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
        expect(lastVisitUrl().searchParams.has('report_search')).toBe(false);
    });

    it('moves between pages on the server', () => {
        renderReports(SAMPLE, {
            pagination: {
                current_page: 1,
                last_page: 2,
                per_page: 25,
                total: 40,
            },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        expect(lastVisitUrl().searchParams.get('report_page')).toBe('2');
    });

    it('replaces the list with the record on phones and goes back', () => {
        renderReports(SAMPLE);
        openReport('JOB-1002');

        const list = screen.getByRole('region', {
            name: 'Completion record list',
        });
        expect(list).toHaveClass('hidden');
        fireEvent.click(
            screen.getByRole('button', { name: 'Back to results' }),
        );
        expect(list).not.toHaveClass('hidden');
    });

    it('words the dates in the list', () => {
        renderReports([
            ...SAMPLE,
            createReport(4, 'Saved without a time', { submitted_at: null }),
        ]);
        const list = screen.getByRole('region', {
            name: 'Completion record list',
        });

        expect(list).toHaveTextContent(/Tue 1 Sep 2026|Tue 1 Sep/);
        expect(list).toHaveTextContent('Time not recorded');
        expect(list.textContent).not.toMatch(/\d{1,2}\/\d{1,2}\//);
    });

    it('renders a calm Penpot empty state without legacy SVG illustrations and keeps Export records secondary', () => {
        const { container: emptyContainer, unmount } = render(
            <ReportsSurface
                reports={[]}
                exports={[]}
                capabilities={createCapabilities()}
            />,
        );

        expect(
            emptyContainer.querySelector('img[src*="/images/illustrations/"]'),
        ).toBeNull();
        expect(
            screen.getByText('No completion records yet'),
        ).toBeInTheDocument();
        unmount();

        renderReports(SAMPLE);

        const exportBtn = within(
            screen.getByRole('group', { name: 'Report filters' }),
        ).getByRole('button', { name: 'Export records' });
        expect(exportBtn.className).not.toMatch(/\bbg-brand\b/);

        openReport('JOB-1001');
        expect(exportBtn.className).not.toMatch(/\bbg-brand\b/);
    });

    it('exposes Inspections & maintenance, Hours, and read-only SOS incidents operational log tabs', () => {
        renderReports(SAMPLE, {
            sosHistory: [
                {
                    id: 'sos-9001-resolved',
                    category: {
                        value: 'vehicular_accident',
                        label: 'Vehicular accident',
                    },
                    status: { value: 'resolved', label: 'Resolved' },
                    note: 'Boom sensor fault.',
                    worker: { id: 12, name: 'Rodel Santos', phone: null },
                    received_at: '2026-11-10T08:00:00Z',
                    device_activated_at: '2026-11-10T07:59:55Z',
                    escalation_due_at: null,
                    escalated_at: null,
                    acknowledged_at: '2026-11-10T08:01:00Z',
                    acknowledged_by: {
                        id: 1,
                        name: 'Elena Morales',
                        phone: null,
                    },
                    resolved_at: '2026-11-10T08:15:00Z',
                    resolved_by: { id: 1, name: 'Elena Morales', phone: null },
                    resolution_code: 'worker_safe',
                    resolution_code_label: 'Worker safe',
                    resolution_notes: 'Area secured and unit locked out.',
                    cancelled_at: null,
                    cancellation_reason: null,
                    dispatch: {
                        id: 44,
                        reference: 'DSP-0044',
                        title: 'Pier 4 Lift',
                        site: 'Manila North Harbor',
                    },
                    asset: { id: 5, code: 'CRN-101', name: 'Tadano 50T' },
                    location: null,
                    delivery_attempts: [],
                    can_acknowledge: false,
                    can_resolve: false,
                    can_cancel: false,
                },
            ],
        });

        expect(
            screen.getByRole('tab', { name: 'Inspections & maintenance' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Hours' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /SOS incidents/i }));

        const log = screen.getByRole('region', { name: 'SOS incident log' });
        expect(within(log).getByText('Rodel Santos')).toBeInTheDocument();
        fireEvent.click(within(log).getByText('Rodel Santos'));

        const detail = screen.getByRole('region', {
            name: 'SOS incident record details',
        });
        expect(detail).toHaveTextContent('Area secured and unit locked out.');
        expect(
            within(detail).getByRole('link', { name: /Open full SOS record/i }),
        ).toHaveAttribute('href', '/?view=sos&sos_incident=sos-9001-resolved');
    });

    it('links Fleet assets from Inspections & maintenance using the ?asset= query parameter', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({
                data: [
                    {
                        id: 1,
                        reference: 'DVIR-000001',
                        inspection_type: 'pre_trip',
                        type: 'pre_trip',
                        status: 'passed',
                        has_defects: false,
                        critical_defects_count: 0,
                        completed_at: '2026-11-20T08:00:00+08:00',
                        received_at: '2026-11-20T08:01:00+08:00',
                        inspector_name: 'Field Operator',
                        photos: [],
                        defects: [],
                        asset: {
                            id: 17,
                            code: 'CRN-17',
                            name: '50T Mobile Crane',
                            kind: 'mobile_crane',
                            subtype: null,
                        },
                    },
                ],
                meta: { total: 1, has_more: false, next: null },
            }),
        }));
        vi.stubGlobal('fetch', fetchMock);

        try {
            renderReports(SAMPLE);
            fireEvent.click(
                screen.getByRole('tab', { name: 'Inspections & maintenance' }),
            );

            const assetBtn = await screen.findByRole('button', {
                name: 'Open CRN-17 details',
            });
            fireEvent.click(assetBtn);

            expect(router.visit).toHaveBeenCalledWith('/?view=assets&asset=17');
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('surfaces read-only meter_flag badge, Fleet and asset-weekly deep links, and Meter flagged filter', () => {
        const flagged = createReport(41, 'Completed boom lift.', {
            ending_meter_value: 3890,
            meter_type: 'engine_hours',
            meter_flag: {
                asset_id: 101,
                asset_code: 'CRN-101',
                asset_name: '50T Mobile Crane',
                reported_meter_value: 3890,
                current_meter_value: 3912,
                meter_type: 'engine_hours',
                flagged_at: '2026-11-20T09:00:00Z',
            },
        });

        renderReports([flagged]);

        expect(screen.getByText('Meter below current')).toBeInTheDocument();

        const filterBtn = screen.getByRole('button', {
            name: /Meter flagged/i,
        });
        expect(filterBtn).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(filterBtn);
        expect(router.get).toHaveBeenCalledWith(
            expect.stringContaining('report_meter_flagged=1'),
            {},
            expect.any(Object),
        );

        fireEvent.click(screen.getByRole('button', { name: /Job Title 41/i }));

        const warning = screen.getByRole('region', {
            name: 'Meter reading warning',
        });
        expect(warning).toHaveTextContent(/CRN-101 stayed at 3,912/i);
        expect(
            within(warning).getByRole('link', {
                name: 'Open CRN-101 in Fleet →',
            }),
        ).toHaveAttribute('href', '/?view=assets&asset=101');
        expect(
            within(warning).getByRole('link', { name: 'View asset weekly →' }),
        ).toHaveAttribute('href', '/?view=reports&report=asset&asset_id=101');
        // BR-REC-001: read-only completion records expose zero edit/approve/reject actions.
        expect(
            screen.queryByRole('button', { name: /edit|approve|reject/i }),
        ).not.toBeInTheDocument();
    });

    it('hides Fuel summary tab and ignores ?report=fuel when view_fuel_summary is false', () => {
        window.history.replaceState({}, '', '/?view=reports&report=fuel');
        renderReports([], {
            capabilities: createCapabilities({ view_fuel_summary: false }),
        });

        expect(
            screen.queryByRole('tab', { name: /Fuel summary/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('tab', { name: /Job reports/i }),
        ).toHaveAttribute('aria-selected', 'true');
    });

    it('defaults to Exports tab when ?view=exports without ?report=', () => {
        window.history.replaceState({}, '', '/?view=exports');
        renderReports([], {
            capabilities: createCapabilities({ export_reports: true }),
        });

        expect(screen.getByRole('tab', { name: /Exports/i })).toHaveAttribute(
            'aria-selected',
            'true',
        );
    });
});
