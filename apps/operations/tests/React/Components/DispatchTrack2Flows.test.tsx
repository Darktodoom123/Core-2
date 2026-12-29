import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperatorDetailModal } from '@/components/workspace/dispatch-desk/operator-detail-modal';
import { LiveDispatchIntake } from '@/components/workspace/live-dispatch-intake';
import DispatchDetail from '@/pages/dispatch-detail';
import type {
    DispatchDetailPageProps,
    DispatchJobViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({
        children,
        back,
    }: {
        children: React.ReactNode;
        back?: {
            href: string;
            label: string;
            onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
        };
    }) => (
        <div data-testid="workspace-shell">
            {back && (
                <a href={back.href} onClick={back.onClick}>
                    {back.label}
                </a>
            )}
            {children}
        </div>
    ),
}));

const mockErrors: Record<string, string | undefined> = {};

vi.mock('@inertiajs/react', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        Head: ({ children }: { children?: React.ReactNode }) => (
            <React.Fragment>{children}</React.Fragment>
        ),
        Link: ({
            children,
            href,
            ...props
        }: {
            children?: React.ReactNode;
            href?: string;
            [key: string]: unknown;
        }) => (
            <a href={href} {...props}>
                {children}
            </a>
        ),
        usePage: () => ({
            props: {
                auth: {
                    user: {
                        id: 1,
                        name: 'Dispatch Manager',
                        email: 'manager@core2.test',
                    },
                },
                flash: {},
                errors: { ...mockErrors },
            },
            url: `${window.location.pathname}${window.location.search}${window.location.hash}`,
            component: 'dispatch-detail',
            version: null,
        }),
    };
});

function makeJob(
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id: 42,
        reference: 'DSP-2026-0042',
        client: 'Northwind Construction',
        title: 'Pier 4 Girder Lift',
        site: 'North Harbor Pier 4',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'draft', label: 'Draft' },
        scheduled_start: '2026-09-20T08:00:00Z',
        scheduled_end: '2026-09-20T16:00:00Z',
        requirements: [],
        version: 1,
        updated_at: '2026-09-20T07:00:00Z',
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

function makeDetailProps(
    overrides: Partial<DispatchDetailPageProps> = {},
): DispatchDetailPageProps {
    return {
        job: makeJob(),
        activation: {
            ready: false,
            blockers: [],
        },
        personnel_candidates: [
            {
                id: 101,
                name: 'Rico Mendoza',
                assignment_type: 'crane_operator',
                assignment_label: 'Crane operator',
                availability: { value: 'available', label: 'Available' },
                account_status: { value: 'active', label: 'Active' },
                eligible: true,
                reasons: [],
                credential: {
                    kind: 'operator_certification',
                    label: 'Operator certificate',
                    status: 'valid',
                    expires_at: '2027-10-07',
                },
                hos_summary: null,
                schedule_conflicts: [],
                already_assigned: false,
            },
        ],
        asset_candidates: [],
        timeline: [],
        capabilities: {
            assign_resources: true,
            reassign_resources: true,
            view_assignment_candidates: true,
            activate: true,
            cancel: true,
            reopen: true,
            archive: false,
            restore: false,
            request_gpt_assistance: true,
            blocker_resolution_enabled: false,
            update_dispatch: true,
            view_gpt_governance: true,
            view_reports: true,
        },
        ...overrides,
    };
}

describe('DispatchDetail Track 2 fixes', () => {
    beforeEach(() => {
        for (const key of Object.keys(mockErrors)) {
            delete mockErrors[key];
        }

        window.history.replaceState({}, '', '/operations/dispatch-jobs/42');
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('hides readiness, AI card, Set site pin, and Cancel menu on cancelled dispatches and wires Reopen', async () => {
        render(
            <DispatchDetail
                {...makeDetailProps({
                    job: makeJob({
                        status: { value: 'cancelled', label: 'Cancelled' },
                        cancellation_reason: 'Client rescheduled lift',
                    }),
                })}
            />,
        );

        expect(
            screen.queryByRole('heading', { name: 'Readiness checks' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: /AI suggestion/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Set site pin' }),
        ).not.toBeInTheDocument();

        const reopenButtons = screen.getAllByRole('button', {
            name: /Reopen/i,
        });
        expect(reopenButtons.length).toBeGreaterThan(0);
        fireEvent.click(reopenButtons[0]);

        await waitFor(() => {
            expect(screen.getByLabelText(/Reopen reason/i)).toBeInTheDocument();
        });
    });

    it('renders pending approval banner linking to approvals workspace and DispatchAdvisoryCard AI panel', () => {
        render(
            <DispatchDetail
                {...makeDetailProps({
                    pending_approval: {
                        id: 88,
                        kind: 'dispatch_activation',
                        can_decide: true,
                        review_url: '/?view=approvals',
                    },
                })}
            />,
        );

        expect(screen.getByText(/Approval pending:/i)).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: /Open Approvals/i }),
        ).toHaveAttribute('href', '/?view=approvals');

        expect(
            screen.getByRole('region', { name: 'AI suggestion' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Request now' }),
        ).toBeInTheDocument();
        expect(screen.queryByText('Suggested')).not.toBeInTheDocument();
        expect(
            screen.queryByRole('link', { name: /Review & apply/i }),
        ).not.toBeInTheDocument();
    });

    it('hides Return to resource coverage link when project_context.return_url is null and offers a date change in the More menu', () => {
        const base = makeDetailProps({
            project_context: {
                name: 'Pier 4 Expansion',
                phase: 'Phase 1',
                return_url: null,
            },
        });
        render(
            <DispatchDetail
                {...base}
                capabilities={{ ...base.capabilities, reschedule: true }}
            />,
        );

        expect(
            screen.queryByRole('link', { name: 'Return to resource coverage' }),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'More dispatch actions' }),
        );
        expect(
            screen.getByRole('menuitem', { name: 'Change date and time' }),
        ).toBeInTheDocument();
    });

    it('recognizes /?view=assign&assign_tab=coverage as Resource coverage return and announces resource_requirements errors', () => {
        mockErrors.resource_requirements =
            'Crane operator requirement is not satisfied yet.';
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42?return_to=%2F%3Fview%3Dassign%26assign_tab%3Dcoverage%26project%3D9',
        );

        render(
            <DispatchDetail
                {...makeDetailProps({
                    project_context: {
                        name: 'Pier 4 Expansion',
                        phase: 'Phase 1',
                        return_url: '/?view=assign&assign_tab=coverage',
                    },
                })}
            />,
        );

        expect(
            screen.getByRole('link', { name: 'Return to resource coverage' }),
        ).toHaveAttribute(
            'href',
            '/?view=assign&assign_tab=coverage&project=9',
        );
        expect(
            screen.getByText(
                'Crane operator requirement is not satisfied yet.',
            ),
        ).toBeInTheDocument();
    });

    it('warns before leaving Assign mode when unsaved selections exist', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );

        render(<DispatchDetail {...makeDetailProps()} />);

        const checkbox = screen.getByRole('checkbox', {
            name: /Rico Mendoza/i,
        });
        fireEvent.click(checkbox);

        fireEvent.click(
            screen.getByRole('link', { name: /Back to dispatch/i }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Leave without assigning?',
        });
        expect(dialog).toBeInTheDocument();
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Stay on dispatch' }),
        );
        expect(
            screen.getByRole('link', { name: /Back to dispatch/i }),
        ).toBeInTheDocument();
    });

    it('preserves Assign mode across same-job redirects without a hash and resets on job change', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#dispatch-context',
        );

        const { container, rerender } = render(
            <DispatchDetail {...makeDetailProps()} />,
        );
        expect(container.querySelector('#dispatch-details')).not.toBeNull();
        expect(container.querySelector('#dispatch-context')).not.toBeNull();

        window.history.replaceState({}, '', '/operations/dispatch-jobs/42');
        rerender(<DispatchDetail {...makeDetailProps()} />);
        expect(container.querySelector('#dispatch-details')).not.toBeNull();
        expect(container.querySelector('#dispatch-context')).not.toBeNull();

        window.history.replaceState({}, '', '/operations/dispatch-jobs/43');
        rerender(
            <DispatchDetail
                {...makeDetailProps({
                    job: makeJob({ id: 43, reference: 'DSP-2026-0043' }),
                })}
            />,
        );
        expect(container.querySelector('#dispatch-details')).toBeNull();
        expect(container.querySelector('#dispatch-context')).toBeNull();
    });
});

describe('OperatorDetailModal Track 2 fixes', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('queries hos-shifts by operator_id, preserves return_to on Open dispatch, and formats stale HoS cleanly', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [],
            }),
        });
        vi.stubGlobal('fetch', fetchMock);

        render(
            <OperatorDetailModal
                open
                date="2026-09-20"
                returnTo="/?view=assign&operator_search=Rico"
                onClose={vi.fn()}
                row={{
                    id: 14,
                    name: 'Rico Mendoza',
                    detail: 'Crane operator',
                    status: 'Available',
                    unrecorded: false,
                    warning: true,
                    hasOverlap: false,
                    commitments: [makeJob({ id: 77, reference: 'DSP-77' })],
                    user: {
                        id: 14,
                        name: 'Rico Mendoza',
                        role: 'crane_operator',
                        role_label: 'Crane operator',
                        is_active: true,
                        suspended_at: null,
                        readiness: {
                            state: 'blocked',
                            reason: 'No operator certification or driver licence recorded',
                            roles: [],
                        },
                        availability_status: 'available',
                        has_credentials: true,
                        credential_summaries: [],
                        hos_summary: {
                            shift_active: true,
                            current_duty_status: 'Driving / Transit',
                            hours_elapsed: 560.1,
                            limit_warning_hours: 9,
                            limit_cap_hours: 10,
                            dole_warning: true,
                            dole_limit_reached: true,
                            is_stale: true,
                            fatigue_status: 'violation',
                        },
                    },
                }}
            />,
        );

        expect(screen.getByText(/Unclosed shift \(>24 h/)).toBeInTheDocument();
        expect(screen.queryByText(/560\.1/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /Leave & schedule/i }));
        expect(
            screen.getByRole('link', { name: 'Open dispatch' }),
        ).toHaveAttribute(
            'href',
            '/operations/dispatch-jobs/77?return_to=%2F%3Fview%3Dassign%26operator_search%3DRico',
        );

        fireEvent.click(
            screen.getByRole('tab', { name: /Hours & dispatches/i }),
        );

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalled();
        });

        const requestedUrl = String(fetchMock.mock.calls[0][0]);
        expect(requestedUrl).toContain('operator_id=14');
        expect(requestedUrl).not.toContain('search=');
    });
});

describe('LiveDispatchIntake classic service row selection', () => {
    it('selects the clicked service request immediately in ServiceIntakeSection', () => {
        const requests: ServiceRequestViewModel[] = [
            {
                id: 301,
                reference: 'SR-301',
                project_name: 'Pier 1 Lift',
                service_type: 'crane_rental',
                location: 'Manila Port',
                site_notes: null,
                scheduled_date: '2026-09-21T08:00:00Z',
                priority: { value: 'routine', label: 'Routine' },
                status: { value: 'submitted', label: 'Submitted' },
                dispatch_jobs_count: 0,
                requirements: [],
                client: {
                    id: 1,
                    code: 'CLI-1',
                    company_name: 'Alpha Builders',
                },
            },
            {
                id: 302,
                reference: 'SR-302',
                project_name: 'Bridge Span B',
                service_type: 'crane_rental',
                location: 'Cavite Yard',
                site_notes: null,
                scheduled_date: '2026-09-22T09:00:00Z',
                priority: { value: 'priority', label: 'Priority' },
                status: { value: 'submitted', label: 'Submitted' },
                dispatch_jobs_count: 0,
                requirements: [],
                client: {
                    id: 2,
                    code: 'CLI-2',
                    company_name: 'Beta Civil',
                },
            },
        ];

        render(
            <LiveDispatchIntake
                clients={[]}
                serviceRequests={requests}
                rentalHandoffs={[]}
                capabilities={
                    {
                        create_dispatch: true,
                        convert_service_request: true,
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
                    } as WorkspaceCapabilities
                }
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Review Service request: SR-302',
            }),
        );

        expect(screen.getByText('Bridge Span B')).toBeInTheDocument();
        expect(
            screen.getByRole('combobox', { name: /Service request/i }),
        ).toHaveValue('302');
    });
});
