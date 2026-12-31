import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DispatchDetail from '@/pages/dispatch-detail';
import type {
    DispatchDetailPageProps,
    DispatchJobViewModel,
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
                errors: {},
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

const PLAN_BLOCKER =
    'Record at least one required crew type before activation.';

/** A saved draft with crew and crane, and no resource plan. */
function unplannedProps(): DispatchDetailPageProps {
    const base = makeDetailProps();

    return {
        ...base,
        job: makeJob({
            personnel_assignments: [
                {
                    id: 1,
                    user_id: 101,
                    name: 'Rico Mendoza',
                    type: 'crane_operator',
                    response_status: { value: 'pending', label: 'Pending' },
                },
            ] as DispatchJobViewModel['personnel_assignments'],
            asset_assignments: [
                {
                    id: 2,
                    operational_asset_id: 5,
                    code: 'CRN-1',
                    name: 'Crane',
                },
            ] as DispatchJobViewModel['asset_assignments'],
        }),
        activation: { ready: false, blockers: [PLAN_BLOCKER] },
        capabilities: { ...base.capabilities, update_requirements: true },
    };
}

const section = () =>
    document.getElementById('dispatch-details') as HTMLDetailsElement;

describe('a saved draft without a resource plan', () => {
    const scrolled = vi.fn();

    beforeEach(() => {
        scrolled.mockClear();
        Element.prototype.scrollIntoView = scrolled;
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
    });

    it('offers the plan beside the locked reason, on the summary and the phone bar', async () => {
        render(<DispatchDetail {...unplannedProps()} />);

        const summary = document.getElementById('assignment-summary')!;
        const bar = document.getElementById('mobile-assignment-action-bar')!;
        expect(
            within(bar).getByRole('button', { name: 'Add the resource plan' }),
        ).toBeInTheDocument();
        expect(section().open).toBe(false);

        fireEvent.click(
            within(summary).getByRole('button', {
                name: 'Add the resource plan',
            }),
        );

        expect(section().open).toBe(true);
        expect(scrolled.mock.contexts).toContain(section());
        const dialog = await screen.findByRole('dialog', {
            name: 'Edit resource requirements',
        });
        await waitFor(() =>
            expect(within(dialog).getByLabelText('Drivers')).toHaveFocus(),
        );
    });

    it('opens the plan when the page is reached through its own link', async () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42?return_to=%2F#resource-plan',
        );

        render(<DispatchDetail {...unplannedProps()} />);

        expect(
            await screen.findByRole('dialog', {
                name: 'Edit resource requirements',
            }),
        ).toBeInTheDocument();
        expect(section().open).toBe(true);
        expect(document.getElementById('resource-plan')).not.toBeNull();
    });

    it('offers nothing to someone who may not record the plan', () => {
        const props = unplannedProps();

        render(
            <DispatchDetail
                {...props}
                capabilities={{
                    ...props.capabilities,
                    update_requirements: false,
                }}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Add the resource plan' }),
        ).not.toBeInTheDocument();
    });
});
