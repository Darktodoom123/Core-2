import { router } from '@inertiajs/react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ActivateConfirmDialog,
    ActivationBlockedBanner,
} from '@/components/dispatch-detail/activation-dialogs';
import { CurrentAssignments } from '@/components/dispatch-detail/current-assignments';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import { getSafeReturnTo } from '@/components/dispatch-detail/dispatch-detail-helpers';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import type { DispatchJobViewModel } from '@/types/workspace';

function sampleJob(
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id: 1,
        reference: 'DSP-1',
        client: 'Northwind Logistics',
        title: 'Crane delivery',
        site: 'North Harbor Pier 14 Heavy Lift Staging Terminal',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'scheduled', label: 'Scheduled' },
        scheduled_start: '2026-09-05T08:00:00Z',
        scheduled_end: '2026-09-05T17:00:00Z',
        requirements: [],
        version: 1,
        updated_at: '2026-09-05T07:30:00Z',
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

describe('getSafeReturnTo', () => {
    beforeEach(() => {
        window.history.replaceState({}, '', '/operations/dispatch-jobs/1');
    });

    it('preserves the desk query and hash in an in-app return path', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/1?return_to=%2F%3Fview%3Ddispatch%26dispatch_mode%3Dresources%26dispatch_job%3D1%23assignment-summary',
        );

        expect(getSafeReturnTo()).toBe(
            '/?view=dispatch&dispatch_mode=resources&dispatch_job=1#assignment-summary',
        );
    });

    it('uses a safe fallback when the requested path is invalid', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/1?return_to=https%3A%2F%2Fexample.com',
        );

        expect(getSafeReturnTo('/?view=dispatch&dispatch_job=1')).toBe(
            '/?view=dispatch&dispatch_job=1',
        );
    });

    it('rejects protocol-relative and backslash paths without a fallback', () => {
        for (const returnTo of ['//example.com', '/\\\\example.com']) {
            window.history.replaceState(
                {},
                '',
                `/operations/dispatch-jobs/1?return_to=${encodeURIComponent(returnTo)}`,
            );

            expect(getSafeReturnTo()).toBe('/');
        }
    });

    it('reads the server page URL so return navigation matches before hydration', () => {
        expect(
            getSafeReturnTo(
                null,
                '/operations/dispatch-jobs/1?return_to=%2F%3Fview%3Ddispatch%26dispatch_tab%3Din-progress',
            ),
        ).toBe('/?view=dispatch&dispatch_tab=in-progress');
    });
});

describe('dispatch-detail narrow viewport & touch target sizing', () => {
    it('wraps the site pin coordinates row and preserves accessible button sizing', () => {
        render(<DispatchContext job={sampleJob()} />);

        const pinButton = screen.getByRole('button', {
            name: 'Pin coordinates',
        });

        expect(pinButton.className).toContain('min-h-11');
        expect(pinButton.className).not.toContain('h-7');
        expect(pinButton).toHaveAttribute('aria-expanded', 'false');
        expect(pinButton.parentElement?.className).toContain('flex-wrap');
    });

    it('shows the v3 identity card (back lives in the page header) and keeps ReadinessChecks links touch-compliant', () => {
        const job = sampleJob();

        render(
            <>
                <DispatchDetailHeader job={job} />
                <ReadinessChecks
                    checks={[
                        {
                            id: 'crew',
                            title: 'Crew',
                            state: 'missing',
                            detail: 'Select at least one operator.',
                            fix: {
                                label: 'Assign crew',
                                href: '#crew-candidates',
                            },
                        },
                    ]}
                />
            </>,
        );

        const identity = screen.getByRole('region', {
            name: 'Dispatch context',
        });
        expect(
            within(identity).getByRole('heading', { level: 2 }),
        ).toHaveTextContent(job.title);
        expect(
            within(identity).queryByRole('link', { name: 'Dispatch desk' }),
        ).not.toBeInTheDocument();

        const crewLink = screen.getByRole('link', {
            name: /Crew\s*:\s*Not done/,
        });
        expect(crewLink.className).toContain('min-h-11');
        expect(crewLink.className).toContain('min-w-11');

        const fixLink = screen.getByRole('link', { name: 'Assign crew' });
        expect(fixLink.className).toContain('min-h-11');
        expect(fixLink.className).toContain('min-w-11');
    });
});

describe('CurrentAssignments Class B DestructiveDialog', () => {
    it('confirms ending an assignment via Class B DestructiveDialog without window.confirm', async () => {
        const confirmSpy = vi.spyOn(window, 'confirm');
        const postSpy = vi.mocked(router.post);
        postSpy.mockClear();

        const job = sampleJob({
            id: 42,
            version: 7,
            personnel_assignments: [
                {
                    id: 19,
                    user_id: 5,
                    name: 'Rico Mendoza',
                    type: 'crane_operator',
                    response_status: { value: 'accepted', label: 'Accepted' },
                    response_reason: null,
                    responded_at: '2026-09-05T07:35:00Z',
                    credential: null,
                },
            ],
            asset_assignments: [],
        });

        render(
            <CurrentAssignments
                job={job}
                capabilities={{
                    assign_resources: false,
                    reassign_resources: true,
                    view_assignment_candidates: false,
                    activate: false,
                    cancel: false,
                    reopen: false,
                    archive: false,
                    restore: false,
                    request_gpt_assistance: false,
                }}
                personnelCandidates={[]}
                assetCandidates={[]}
                embedded="personnel"
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'End Rico Mendoza' }),
        );
        expect(confirmSpy).not.toHaveBeenCalled();

        const dialog = screen.getByRole('dialog', { name: 'End assignment?' });
        expect(dialog).toBeInTheDocument();

        const safeButton = screen.getByRole('button', {
            name: 'Keep assignment',
        });
        expect(safeButton).toHaveFocus();
        fireEvent.click(safeButton);
        expect(postSpy).not.toHaveBeenCalled();

        await waitFor(() => {
            expect(
                screen.queryByRole('dialog', { name: 'End assignment?' }),
            ).not.toBeInTheDocument();
        });

        fireEvent.click(
            screen.getByRole('button', { name: 'End Rico Mendoza' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'End assignment' }));

        expect(postSpy).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/reassign',
            {
                end_personnel_assignment_ids: [19],
                version: 7,
            },
            expect.objectContaining({ preserveScroll: true }),
        );
    });
});

describe('F34 ActivateConfirmDialog and F34b ActivationBlockedBanner', () => {
    it('opens F34 confirmation with autofocus on Cancel, lists crew/equipment summary, and fires confirm', () => {
        const onClose = vi.fn();
        const onConfirm = vi.fn();
        const job = sampleJob({
            reference: 'DSP-2026-0103',
            title: 'Transformer placement',
            personnel_assignments: [
                {
                    id: 1,
                    user_id: 10,
                    name: 'Rodel Santos',
                    type: 'crane_operator',
                    response_status: { value: 'pending', label: 'Pending' },
                    response_reason: null,
                    responded_at: null,
                    credential: null,
                },
            ],
            asset_assignments: [
                {
                    id: 2,
                    operational_asset_id: 20,
                    code: 'CRN-101',
                    name: 'Liebherr LTM 1050',
                    type: 'mobile_crane',
                },
            ],
        });

        render(
            <ActivateConfirmDialog
                open
                job={job}
                processing={false}
                onClose={onClose}
                onConfirm={onConfirm}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Activate DSP-2026-0103?',
        });
        expect(
            within(dialog).getByText(/Rodel Santos \(Operator\)/),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(/CRN-101 \(Liebherr LTM 1050\)/),
        ).toBeInTheDocument();

        const cancelButton = within(dialog).getByRole('button', {
            name: 'Cancel',
        });
        expect(cancelButton).toHaveFocus();

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Activate' }),
        );
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('focuses F34b ActivationBlockedBanner on mount and routes crew vs equipment blockers', () => {
        const onAssign = vi.fn();
        const onClose = vi.fn();

        render(
            <>
                <DispatchDetailHeader
                    job={sampleJob({ reference: 'DSP-2026-0103' })}
                    activationBlocked
                />
                <ActivationBlockedBanner
                    reference="DSP-2026-0103"
                    blockers={[
                        'CRN-101: workshop inspection not completed',
                        'Jomar Villanueva: operator certification expired',
                    ]}
                    onAssign={onAssign}
                    onClose={onClose}
                />
            </>,
        );

        expect(screen.getByText('Activation blocked')).toBeInTheDocument();

        const alert = screen.getByRole('alert');
        expect(alert).toHaveFocus();
        expect(
            within(alert).getByText(
                /Can't activate DSP-2026-0103 yet \(rechecked on server\)/,
            ),
        ).toBeInTheDocument();
        expect(
            within(alert).getByRole('link', { name: 'Fix in Fleet →' }),
        ).toHaveAttribute('href', '/?view=assets');

        fireEvent.click(
            within(alert).getByRole('button', { name: 'Fix in Assign →' }),
        );
        expect(onAssign).toHaveBeenCalledTimes(1);

        fireEvent.click(within(alert).getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(1);

        // P2-4: no duplicate Go to Assign footer button, and Open Fleet is demoted to secondary.
        expect(
            within(alert).queryByRole('button', { name: /Go to Assign/i }),
        ).not.toBeInTheDocument();
        expect(
            within(alert).getByRole('link', { name: 'Open Fleet' }).className,
        ).toContain('bg-surface');
    });

    it('renders ReadinessChecks without dead in-page anchors when interactive is false while keeping external fix links', () => {
        render(
            <ReadinessChecks
                interactive={false}
                checks={[
                    {
                        id: 'crew',
                        title: 'Crew',
                        state: 'missing',
                        detail: 'Select at least one operator.',
                    },
                    {
                        id: 'before',
                        title: 'Before activation',
                        state: 'blocked',
                        detail: 'Pass workshop inspection first.',
                        fix: {
                            label: 'Open Fleet',
                            href: '/?view=assets',
                        },
                    },
                ]}
            />,
        );

        expect(
            screen.queryByRole('link', { name: /Crew/i }),
        ).not.toBeInTheDocument();
        expect(screen.getByText('Crew')).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: 'Open Fleet' }),
        ).toHaveAttribute('href', '/?view=assets');
    });
});
