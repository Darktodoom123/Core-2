import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ActivateConfirmDialog,
    ActivationBlockedBanner,
} from '@/components/dispatch-detail/activation-dialogs';
import { CurrentAssignments } from '@/components/dispatch-detail/current-assignments';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import { getSafeReturnTo } from '@/components/dispatch-detail/dispatch-detail-helpers';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import { useDispatchAssignment } from '@/components/dispatch-detail/use-dispatch-assignment';
import { discardDrafts } from '@/hooks/use-kept-draft';
import DispatchDetail from '@/pages/dispatch-detail';
import type {
    AssetCandidateViewModel,
    DispatchJobViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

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

afterEach(() => {
    discardDrafts('');
});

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
            within(dialog).getByText(
                /^Rodel Santos \((?:crane operator|driver)\)$/,
            ),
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

    it('opens the normal assignment picker prefilled from suggestion_prefill and saves with expected_version and advice_id without option_id (D1)', () => {
        vi.mocked(router.post).mockReset();

        const driverCandidate: PersonnelCandidateViewModel = {
            id: 21,
            name: 'Carlo Driver',
            assignment_type: 'driver',
            assignment_label: 'Driver',
            already_assigned: false,
            eligible: true,
            reasons: [],
            account_status: { value: 'active', label: 'Active' },
            availability: { value: 'available', label: 'Available' },
            credential: {
                kind: 'driver_license',
                status: 'valid',
                label: 'Valid',
                expires_at: null,
            },
            schedule_conflicts: [],
        };
        const mobileCraneCandidate: AssetCandidateViewModel = {
            id: 44,
            code: 'MCR-44',
            name: '50T Mobile Crane',
            subtype: 'mobile_crane',
            capacity: '50 t',
            assignment_type: 'crane',
            assignment_label: 'Crane',
            already_assigned: false,
            eligible: true,
            reasons: [],
            readiness: { value: 'available', label: 'Available' },
            blocking_maintenance_count: 0,
            schedule_conflicts: [],
            activation_constraints: [],
        };

        render(
            <DispatchDetail
                job={sampleJob({ id: 10, version: 4 })}
                personnel_candidates={[driverCandidate]}
                asset_candidates={[mobileCraneCandidate]}
                activation={{ ready: false, blockers: ['Assign crew'] }}
                execution={null}
                suggestion_prefill={{
                    advice_id: 99,
                    expected_version: 4,
                    personnel: [driverCandidate],
                    assets: [mobileCraneCandidate],
                }}
                capabilities={{
                    assign_resources: true,
                    reassign_resources: false,
                    view_assignment_candidates: true,
                    activate: false,
                    cancel: false,
                    reopen: false,
                    archive: false,
                    restore: false,
                    request_gpt_assistance: true,
                    decide_gpt_recommendation: true,
                    retry_gpt_recommendation: true,
                }}
            />,
        );

        expect(
            screen.getByText(/Prefilled from AI suggestion #99/i),
        ).toBeInTheDocument();
        expect(screen.getAllByText(/Carlo Driver/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/MCR-44/).length).toBeGreaterThan(0);

        const suggestionPrefill = {
            advice_id: 99,
            expected_version: 4,
            personnel: [driverCandidate],
            assets: [mobileCraneCandidate],
        };
        const { result } = renderHook(() =>
            useDispatchAssignment(
                10,
                {
                    personnel: [driverCandidate],
                    assets: [mobileCraneCandidate],
                },
                2,
                4,
                null,
                suggestionPrefill,
            ),
        );

        expect(result.current.form.data).toEqual({
            personnel: [{ user_id: 21, assignment_type: 'driver' }],
            assets: [{ operational_asset_id: 44, assignment_type: 'crane' }],
            version: 4,
            advice_id: 99,
            option_id: undefined,
        });

        result.current.submit({
            preventDefault: vi.fn(),
        } as unknown as React.FormEvent);

        expect(result.current.form.post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/10/assignments',
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('keeps manager edits in useDispatchAssignment even when suggestion_prefill props change (D1-1)', () => {
        const op21: PersonnelCandidateViewModel = {
            id: 21,
            name: 'Carlo Driver',
            assignment_type: 'driver',
            assignment_label: 'Driver',
            already_assigned: false,
            eligible: true,
            reasons: [],
            account_status: { value: 'active', label: 'Active' },
            availability: { value: 'available', label: 'Available' },
            credential: {
                kind: 'driver_license',
                status: 'valid',
                label: 'Valid',
                expires_at: null,
            },
            schedule_conflicts: [],
        };
        const op77: PersonnelCandidateViewModel = {
            ...op21,
            id: 77,
            name: 'Manual Operator',
            assignment_type: 'crane_operator',
            assignment_label: 'Crane operator',
        };

        const { result, rerender } = renderHook(
            ({ prefill }) =>
                useDispatchAssignment(
                    10,
                    { personnel: [op21, op77], assets: [] },
                    2,
                    4,
                    null,
                    prefill,
                ),
            {
                initialProps: {
                    prefill: {
                        advice_id: 99,
                        expected_version: 4,
                        personnel: [op21],
                        assets: [],
                    },
                },
            },
        );

        act(() => {
            result.current.togglePersonnel(op77);
        });

        expect(result.current.form.data.personnel).toEqual([
            { user_id: 21, assignment_type: 'driver' },
            { user_id: 77, assignment_type: 'crane_operator' },
        ]);

        // Re-render with updated prefill (e.g. different version or subset):
        // must never wipe the manager's manual addition of op77.
        rerender({
            prefill: {
                advice_id: 99,
                expected_version: 5,
                personnel: [op21],
                assets: [],
            },
        });

        expect(result.current.form.data.personnel).toEqual([
            { user_id: 21, assignment_type: 'driver' },
            { user_id: 77, assignment_type: 'crane_operator' },
        ]);
    });

    it('preserves prefilled selections and sends expected_version + advice_id on a refused save (D1-3)', () => {
        const op21: PersonnelCandidateViewModel = {
            id: 21,
            name: 'Carlo Driver',
            assignment_type: 'driver',
            assignment_label: 'Driver',
            already_assigned: false,
            eligible: true,
            reasons: [],
            account_status: { value: 'active', label: 'Active' },
            availability: { value: 'available', label: 'Available' },
            credential: {
                kind: 'driver_license',
                status: 'valid',
                label: 'Valid',
                expires_at: null,
            },
            schedule_conflicts: [],
        };

        const { result } = renderHook(() =>
            useDispatchAssignment(
                10,
                { personnel: [op21], assets: [] },
                2,
                4,
                null,
                {
                    advice_id: 99,
                    expected_version: 4,
                    personnel: [op21],
                    assets: [],
                },
            ),
        );

        let transformedPayload: unknown = null;
        vi.mocked(result.current.form.transform).mockImplementation((cb) => {
            transformedPayload = cb(result.current.form.data);

            return result.current.form;
        });
        vi.mocked(result.current.form.post).mockImplementation(
            (_url, options) => {
                // Simulate 422/409 refusal: onSuccess is NOT called.
                options?.onError?.({
                    version: 'Dispatch job version is stale.',
                });
                options?.onFinish?.({} as never);
            },
        );

        act(() => {
            result.current.submit({
                preventDefault: vi.fn(),
            } as unknown as React.FormEvent);
        });

        expect(transformedPayload).toEqual({
            personnel: [{ user_id: 21, assignment_type: 'driver' }],
            assets: [],
            version: 4,
            advice_id: 99,
            option_id: undefined,
        });
        // Refused save keeps selections intact so the manager can review/retry.
        expect(result.current.form.data.personnel).toEqual([
            { user_id: 21, assignment_type: 'driver' },
        ]);
    });

    it('renders advice_notice and opens an empty picker when suggestion_prefill is null (D1-3)', () => {
        render(
            <DispatchDetail
                job={sampleJob({ id: 10, version: 4 })}
                personnel_candidates={[]}
                asset_candidates={[]}
                activation={{ ready: false, blockers: ['Assign crew'] }}
                execution={null}
                suggestion_prefill={null}
                advice_notice="That suggestion is no longer current. Review available resources manually."
                capabilities={{
                    assign_resources: true,
                    reassign_resources: false,
                    view_assignment_candidates: true,
                    activate: false,
                    cancel: false,
                    reopen: false,
                    archive: false,
                    restore: false,
                    request_gpt_assistance: true,
                    decide_gpt_recommendation: true,
                    retry_gpt_recommendation: true,
                }}
            />,
        );

        const notice = screen
            .getAllByRole('alert')
            .find((el) =>
                el.textContent?.includes(
                    'That suggestion is no longer current',
                ),
            );
        expect(notice).toBeDefined();
        expect(notice).toHaveTextContent(
            'That suggestion is no longer current. Review available resources manually.',
        );
        expect(
            screen.queryByText(/Prefilled from AI suggestion/i),
        ).not.toBeInTheDocument();

        const { result } = renderHook(() =>
            useDispatchAssignment(
                10,
                { personnel: [], assets: [] },
                2,
                4,
                null,
                null,
            ),
        );
        expect(result.current.form.data).toEqual({
            personnel: [],
            assets: [],
            version: 4,
            advice_id: undefined,
            option_id: undefined,
        });
    });

    it('keeps the assignment form mounted while deferred candidates load so Save assignment submits prefilled AI suggestions', () => {
        const op21: PersonnelCandidateViewModel = {
            id: 21,
            name: 'Carlo Operator',
            assignment_type: 'crane_operator',
            assignment_label: 'Crane operator',
            already_assigned: false,
            eligible: true,
            reasons: [],
            account_status: { value: 'active', label: 'Active' },
            availability: { value: 'available', label: 'Available' },
            credential: {
                kind: 'operator_certification',
                status: 'valid',
                label: 'Valid',
                expires_at: null,
            },
            schedule_conflicts: [],
        };

        render(
            <DispatchDetail
                job={sampleJob({ id: 10, version: 4 })}
                personnel_candidates={undefined}
                asset_candidates={undefined}
                activation={{ ready: false, blockers: ['Assign crew'] }}
                execution={null}
                suggestion_prefill={{
                    advice_id: 99,
                    expected_version: 4,
                    personnel: [op21],
                    assets: [],
                }}
                capabilities={{
                    assign_resources: true,
                    reassign_resources: false,
                    view_assignment_candidates: true,
                    activate: false,
                    cancel: false,
                    reopen: false,
                    archive: false,
                    restore: false,
                    request_gpt_assistance: true,
                    decide_gpt_recommendation: true,
                    retry_gpt_recommendation: true,
                }}
            />,
        );

        const summary = screen.getByRole('region', {
            name: 'Assignment summary',
        });
        const saveButton = within(summary).getByRole('button', {
            name: 'Save assignment',
        });
        expect(saveButton).toBeEnabled();

        const formId = saveButton.getAttribute('form');
        expect(formId).toBeTruthy();
        const formEl = document.getElementById(formId!);
        expect(formEl).toBeInstanceOf(HTMLFormElement);

        const onSubmitSpy = vi.fn();
        formEl?.addEventListener('submit', onSubmitSpy);
        fireEvent.click(saveButton);
        expect(onSubmitSpy).toHaveBeenCalledTimes(1);
    });
});
