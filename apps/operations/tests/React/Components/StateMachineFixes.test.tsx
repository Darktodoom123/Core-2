import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LifecycleControlsPanel } from '@/components/dispatch-detail/lifecycle-controls-panel';
import { ReassignmentModal } from '@/components/dispatch-detail/reassignment-modal';
import { useDispatchAssignment } from '@/components/dispatch-detail/use-dispatch-assignment';
import { useDirectDispatchForm } from '@/components/workspace/direct-dispatch/use-direct-dispatch-form';
import { DispatchBlockerAdvisory } from '@/components/workspace/dispatch-blocker-advisory';
import { readDispatchDeskState } from '@/components/workspace/dispatch-desk/use-dispatch-desk-state';
import { useDispatchSearch } from '@/components/workspace/dispatch-desk/use-dispatch-search';
import { FleetDocumentsSection } from '@/components/workspace/fleet/fleet-documents-section';
import { FleetDvirSection } from '@/components/workspace/fleet/fleet-dvir-section';
import { FleetMaintenanceSection } from '@/components/workspace/fleet/fleet-maintenance-section';
import { CoverageForm } from '@/components/workspace/project-planning/coverage';
import { AllocationForm } from '@/components/workspace/project-planning/forms';

const inertiaMocks = vi.hoisted(() => {
    const beforeHandlers = new Set<
        (event: { detail: { visit: any }; preventDefault: () => void }) => void
    >();

    return {
        beforeHandlers,
        post: vi.fn(),
        reload: vi.fn(),
        replace: vi.fn(),
        visit: vi.fn(),
        on: vi.fn((event: string, handler: any) => {
            if (event === 'before') {
                beforeHandlers.add(handler);
            }

            return () => {
                beforeHandlers.delete(handler);
            };
        }),
        emitBefore: (visit: any) => {
            let prevented = false;
            const event = {
                detail: { visit },
                preventDefault: () => {
                    prevented = true;
                },
            };
            beforeHandlers.forEach((handler) => handler(event));

            return prevented;
        },
        useForm: vi.fn((initial: Record<string, any>) => {
            const [data, setDataState] = useState<Record<string, any>>({
                ...initial,
            });
            const [errors, setErrorsState] = useState<Record<string, string>>(
                {},
            );

            return {
                data,
                errors,
                processing: false,
                setData: vi.fn((keyOrUpdater: any, value?: any) => {
                    if (typeof keyOrUpdater === 'function') {
                        setDataState((prev) => keyOrUpdater(prev));
                    } else if (typeof keyOrUpdater === 'object') {
                        setDataState((prev) => ({ ...prev, ...keyOrUpdater }));
                    } else {
                        setDataState((prev) => ({
                            ...prev,
                            [keyOrUpdater]: value,
                        }));
                    }
                }),
                reset: vi.fn(() => {
                    setDataState({ ...initial });
                }),
                clearErrors: vi.fn(() => {
                    setErrorsState({});
                }),
                setError: vi.fn((key: string, message: string) => {
                    setErrorsState((prev) => ({ ...prev, [key]: message }));
                }),
                transform: vi.fn(),
                post: vi.fn(),
                patch: vi.fn(),
            };
        }),
    };
});

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    Link: ({ children, href, ...props }: any) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    router: {
        post: inertiaMocks.post,
        reload: inertiaMocks.reload,
        replace: inertiaMocks.replace,
        visit: inertiaMocks.visit,
        on: inertiaMocks.on,
    },
    usePage: () => ({
        url: '/?view=dispatch',
        props: { errors: {}, flash: {}, auth: { user: { id: 1 } } },
    }),
    useForm: inertiaMocks.useForm,
}));

beforeEach(() => {
    inertiaMocks.beforeHandlers.clear();
    vi.clearAllMocks();

    if (typeof HTMLDialogElement !== 'undefined') {
        HTMLDialogElement.prototype.showModal ??= function () {
            this.open = true;
        };
        HTMLDialogElement.prototype.close ??= function () {
            this.open = false;
        };
    }
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('State machine fixes', () => {
    it('normalizes contradictory dispatch desk intake flags when view is not incoming', () => {
        const state = readDispatchDeskState(
            '?dispatch_view=schedule&dispatch_intake=1&dispatch_intake_mode=direct',
        );

        expect(state.view).toBe('schedule');
        expect(state.showIntake).toBe(false);
        expect(state.intakeMode).toBeNull();
    });

    it('resets useDispatchSearch pending on abort and while refreshing is true', async () => {
        vi.useFakeTimers();
        const fetchMock = vi.fn(
            (_url: string, init?: RequestInit) =>
                new Promise((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => {
                        reject(new DOMException('Aborted', 'AbortError'));
                    });
                }),
        );
        vi.stubGlobal('fetch', fetchMock);

        const state = readDispatchDeskState('?dispatch_view=history');
        const { result, rerender } = renderHook(
            ({ refreshing }) => useDispatchSearch(state, [], refreshing),
            { initialProps: { refreshing: false } },
        );

        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(result.current.pending).toBe(true);

        rerender({ refreshing: true });
        expect(result.current.pending).toBe(false);
    });

    it('does not poll DispatchBlockerAdvisory while requesting and clears pollingStoppedFor on new request', async () => {
        vi.useFakeTimers();
        const job = {
            id: 10,
            version: 2,
            reference: 'DSP-10',
            title: 'Lift',
            client: 'Acme',
            site: 'Site A',
            status: { value: 'draft', label: 'Draft', tone: 'neutral' },
            personnel_assignments: [],
            asset_assignments: [],
        } as any;
        const rec = {
            id: 55,
            subject_type: 'dispatch_job',
            subject_id: 10,
            purpose: 'dispatch_blocker_resolution',
            status: 'processing',
            recommendation: { job_version: 2, blocker: {} },
        } as any;
        const capabilities = {
            request_gpt_assistance: true,
            decide_gpt_recommendation: true,
            view_gpt_governance: false,
        } as any;

        render(
            <DispatchBlockerAdvisory
                job={job}
                recommendations={[rec]}
                capabilities={capabilities}
            />,
        );

        for (let i = 0; i < 25; i++) {
            await act(async () => {
                await vi.advanceTimersByTimeAsync(3500);
            });
        }

        expect(
            screen.getByRole('button', { name: 'Check status' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Check status' }));
        expect(
            screen.queryByRole('button', { name: 'Check status' }),
        ).not.toBeInTheDocument();
    });

    it('aborts stale DVIR history requests and syncs with asset updates in FleetDvirSection', async () => {
        const resolvers: Array<(value: any) => void> = [];
        const fetchMock = vi.fn(
            (_url: string, init?: RequestInit) =>
                new Promise((resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => {
                        reject(new DOMException('Aborted', 'AbortError'));
                    });
                    resolvers.push(resolve);
                }),
        );
        vi.stubGlobal('fetch', fetchMock);

        const baseAsset = {
            id: 1,
            code: 'CRN-01',
            name: 'Crane 1',
            inspections: [],
            dvir_inspections: [
                {
                    id: 101,
                    type: 'pre_trip',
                    status: 'pass',
                    completed_at: '2026-11-10T08:00:00Z',
                    driver_name: 'Alex',
                    checks: [],
                },
            ],
            dvir_inspections_count: 1,
        } as any;

        const { rerender } = render(<FleetDvirSection asset={baseAsset} />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Needs attention' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Pre-trip' }));

        expect(fetchMock).toHaveBeenCalledTimes(2);
        const firstSignal = fetchMock.mock.calls[0][1]?.signal as AbortSignal;
        expect(firstSignal.aborted).toBe(true);

        await act(async () => {
            resolvers[1]({
                ok: true,
                json: async () => ({
                    data: [],
                    meta: { total: 0, next: null },
                }),
            });
        });

        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        await act(async () => {
            resolvers[2]({
                ok: true,
                json: async () => ({
                    data: baseAsset.dvir_inspections,
                    meta: { total: 1, next: null },
                }),
            });
        });

        const updatedAsset = {
            ...baseAsset,
            dvir_inspections: [
                ...baseAsset.dvir_inspections,
                {
                    id: 102,
                    type: 'post_trip',
                    status: 'pass',
                    completed_at: '2026-11-11T08:00:00Z',
                    driver_name: 'Sam',
                    checks: [],
                },
            ],
            dvir_inspections_count: 2,
        };

        rerender(<FleetDvirSection asset={updatedAsset} />);
        expect(screen.getByText('2 total records')).toBeInTheDocument();
        expect(screen.getAllByText('Post-trip').length).toBeGreaterThan(1);
    });

    it('exempts background reloads and sibling dispatch mutations from navigation guards', () => {
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

        const { result: directForm } = renderHook(() =>
            useDirectDispatchForm({
                onDirtyChange: vi.fn(),
            }),
        );

        act(() => {
            directForm.current.form.setData('title', 'Modified Title');
        });

        const bgPrevented = inertiaMocks.emitBefore({
            method: 'get',
            preserveUrl: true,
            only: ['workspace'],
            url: new URL(window.location.href),
        });
        expect(bgPrevented).toBe(false);
        expect(confirmSpy).not.toHaveBeenCalled();

        const { result: assignment } = renderHook(() =>
            useDispatchAssignment(
                42,
                {
                    personnel: [
                        {
                            id: 99,
                            name: 'Alex',
                            assignment_type: 'driver',
                            eligible: true,
                            already_assigned: false,
                            reasons: [],
                        } as any,
                    ],
                    assets: [],
                },
                2,
                1,
            ),
        );

        act(() => {
            assignment.current.togglePersonnel({
                id: 99,
                name: 'Alex',
                assignment_type: 'driver',
                eligible: true,
                already_assigned: false,
                reasons: [],
            } as any);
        });

        const activatePrevented = inertiaMocks.emitBefore({
            method: 'post',
            preserveUrl: false,
            only: [],
            url: new URL(
                '/operations/dispatch-jobs/42/activate',
                window.location.origin,
            ),
        });
        expect(activatePrevented).toBe(false);
        expect(confirmSpy).not.toHaveBeenCalled();

        // Emergency SOS navigation (view=sos or legacy section=sos) must never be blocked
        expect(
            inertiaMocks.emitBefore({
                method: 'get',
                preserveUrl: false,
                only: [],
                url: new URL('/?view=sos', window.location.origin),
            }),
        ).toBe(false);
        expect(
            inertiaMocks.emitBefore({
                method: 'get',
                preserveUrl: false,
                only: [],
                url: new URL('/?section=sos', window.location.origin),
            }),
        ).toBe(false);
        // Acting on an SOS incident from the strip is never held back either
        expect(
            inertiaMocks.emitBefore({
                method: 'post',
                preserveUrl: false,
                only: [],
                url: new URL(
                    '/operations/sos-incidents/7/acknowledge',
                    window.location.origin,
                ),
            }),
        ).toBe(false);
        expect(assignment.current.leaveQuestion.isAsking).toBe(false);

        // Leaving for another page with unsaved selections asks first and stays when declined
        const fleet = {
            method: 'get',
            preserveUrl: false,
            only: [],
            url: new URL('/operations/fleet', window.location.origin),
        };
        let isHeld = false;
        act(() => {
            isHeld = inertiaMocks.emitBefore(fleet);
        });
        expect(isHeld).toBe(true);
        expect(assignment.current.leaveQuestion.isAsking).toBe(true);
        act(() => assignment.current.leaveQuestion.stay());
        expect(assignment.current.leaveQuestion.isAsking).toBe(false);
        expect(inertiaMocks.visit).not.toHaveBeenCalled();

        // Answering yes replays the very same visit, which is let through
        inertiaMocks.visit.mockImplementationOnce(() => {
            expect(inertiaMocks.emitBefore(fleet)).toBe(false);
        });
        act(() => {
            inertiaMocks.emitBefore(fleet);
        });
        act(() => assignment.current.leaveQuestion.leave());
        expect(inertiaMocks.visit).toHaveBeenCalledExactlyOnceWith(
            fleet.url,
            fleet,
        );
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    it('keeps CoverageForm expected reactive to plan reloads before local edits', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({
                data: [
                    {
                        id: 2,
                        name: 'Alex',
                        assignment_type: 'crane_operator',
                        eligible: true,
                        reasons: [],
                        commitments: [],
                    },
                ],
                meta: { total: 1, current_page: 1, last_page: 1 },
            }),
        }));
        vi.stubGlobal('fetch', fetchMock);

        const plan = {
            id: 1,
            version: 3,
            status: 'approved',
            phases: [],
        } as any;
        const phase = {
            id: 2,
            starts_at: '2026-11-20T08:00:00Z',
            ends_at: '2026-11-20T17:00:00Z',
            coverage: { crane_operator: 1, driver: 0, rigger: 0 },
        } as any;
        const shift = {
            id: 5,
            reference: 'SH-5',
            version: 1,
            starts_at: '2026-11-20T08:00:00Z',
            ends_at: '2026-11-20T17:00:00Z',
            personnel: [],
        } as any;

        const { rerender } = render(
            <CoverageForm
                plan={plan}
                phase={phase}
                shift={shift}
                onClose={vi.fn()}
            />,
        );
        rerender(
            <CoverageForm
                plan={{ ...plan, version: 9 }}
                phase={phase}
                shift={{ ...shift, version: 4 }}
                onClose={vi.fn()}
            />,
        );

        fireEvent.click(await screen.findByRole('button', { name: 'Assign' }));
        fireEvent.change(screen.getByLabelText('Crew change reason'), {
            target: { value: 'Fill shift' },
        });
        fireEvent.click(
            await screen.findByRole('button', {
                name: 'Review crew coverage change',
            }),
        );
        fireEvent.click(
            await screen.findByRole('button', { name: 'Confirm crew' }),
        );

        expect(inertiaMocks.post).toHaveBeenCalledWith(
            '/operations/project-plans/1/shifts/5/roster',
            expect.objectContaining({ version: 9, shift_version: 4 }),
            expect.any(Object),
        );
    });

    it('resets AllocationForm loading when form input invalidates in-flight preview', async () => {
        const fetchMock = vi.fn(() => new Promise(() => undefined));
        vi.stubGlobal('fetch', fetchMock);

        const plan = {
            id: 1,
            version: 3,
            status: 'approved',
            phases: [],
        } as any;
        const phase = {
            id: 2,
            starts_at: '2026-11-20T08:00:00Z',
            ends_at: '2026-11-20T17:00:00Z',
            coverage: { crane_operator: 1, driver: 0, rigger: 0 },
        } as any;

        render(
            <AllocationForm
                plan={plan}
                phase={phase}
                assets={[
                    {
                        id: 7,
                        code: 'A-7',
                        name: 'Crane',
                        status: { label: 'Ready' },
                    } as any,
                ]}
                onClose={vi.fn()}
            />,
        );

        fireEvent.change(screen.getByLabelText('Asset'), {
            target: { value: '7' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Review change' }));
        const submitButton = screen.getByRole('button', {
            name: /Checking|Review change/i,
        });
        expect(submitButton).toBeDisabled();

        fireEvent.change(screen.getByLabelText('Notes'), {
            target: { value: 'Changed' },
        });
        expect(
            screen.getByRole('button', { name: 'Review change' }),
        ).toBeEnabled();
    });

    it('opens only one lifecycle action at a time in LifecycleControlsPanel', () => {
        render(
            <LifecycleControlsPanel
                job={
                    { id: 1, version: 1, status: { value: 'cancelled' } } as any
                }
                capabilities={
                    {
                        cancel: true,
                        reopen: true,
                        archive: true,
                        restore: false,
                    } as any
                }
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Reopen job as draft' }),
        );
        expect(screen.getByText('Reopen dispatch job')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        expect(
            screen.queryByText('Reopen dispatch job'),
        ).not.toBeInTheDocument();
    });

    it('enforces eligible candidate selection in ReassignmentModal', () => {
        const ineligible = {
            id: 20,
            name: 'Busy Driver',
            assignment_type: 'driver',
            assignment_label: 'Driver',
            eligible: false,
            already_assigned: false,
            availability: { label: 'Unavailable', tone: 'danger' },
            account_status: { label: 'Active', tone: 'success' },
            credential: {
                kind: null,
                status: 'not_required',
                status_label: 'Not required',
            },
            credential_status: { label: 'Valid', tone: 'success' },
            conflicting_assignments: [],
            compliance_issues: [],
            schedule_conflicts: [],
            blockers: ['Busy'],
            reasons: ['Busy'],
        } as any;

        render(
            <ReassignmentModal
                job={
                    {
                        id: 1,
                        version: 1,
                        reference: 'DSP-1',
                        title: 'Lift',
                        status: { value: 'scheduled', label: 'Scheduled' },
                        client: 'Acme',
                        site: 'Yard',
                        scheduled_start: '2026-11-20T08:00:00Z',
                        scheduled_end: '2026-11-20T17:00:00Z',
                        personnel_assignments: [],
                        asset_assignments: [],
                    } as any
                }
                target={{
                    kind: 'personnel',
                    id: 9,
                    type: 'driver',
                    name: 'Old Driver',
                }}
                personnelCandidates={[ineligible]}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );

        const confirmButtons = screen
            .getAllByRole('button')
            .filter(
                (btn) =>
                    btn.textContent?.includes('Replace') ||
                    btn.textContent?.includes('Confirm'),
            );
        expect(confirmButtons.length).toBeGreaterThan(0);
        confirmButtons.forEach((btn) => expect(btn).toBeDisabled());
    });

    it('resets FleetDocumentsSection renewal state when closing or opening blank upload', () => {
        const asset = {
            id: 1,
            code: 'CRN-1',
            name: 'Crane',
            documents: [
                {
                    id: 77,
                    category: 'road_permits',
                    title: 'LTO Permit',
                    status: 'active',
                    issuing_authority: 'LTO',
                    validity_status: 'expired',
                    is_expired: true,
                    expires_soon: false,
                },
            ],
            permit_compliance: {
                items: [
                    {
                        category: 'road_permits',
                        label: 'Road Permit',
                        document_id: 77,
                        status: 'expired',
                        document_title: 'LTO Permit',
                        expires_at: null,
                        days_remaining: null,
                    },
                ],
                expired_count: 1,
                expiring_soon_count: 0,
                missing_count: 0,
            },
        } as any;

        render(<FleetDocumentsSection asset={asset} canManage />);

        fireEvent.click(screen.getByRole('button', { name: /Renew/i }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByDisplayValue('LTO Permit')).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Close document dialog' }),
        );
        fireEvent.click(screen.getByRole('button', { name: /Add Document/i }));
        expect(
            screen.queryByDisplayValue('LTO Permit'),
        ).not.toBeInTheDocument();
    });

    it('resets maintenance completeForm when switching work orders', () => {
        const asset = {
            id: 1,
            code: 'CRN-1',
            name: 'Crane',
            inspections: [],
            dvir_inspections: [],
            maintenance_work_orders: [
                {
                    id: 11,
                    defect: 'Brake leak',
                    dispatch_blocking: true,
                    created_at: '2026-11-10T08:00:00Z',
                    completed_at: null,
                    released_at: null,
                    work_performed: [],
                    parts: [],
                },
                {
                    id: 12,
                    defect: 'Horn fault',
                    dispatch_blocking: false,
                    created_at: '2026-11-10T09:00:00Z',
                    completed_at: null,
                    released_at: null,
                    work_performed: [],
                    parts: [],
                },
            ],
        } as any;

        render(<FleetMaintenanceSection asset={asset} canMaintain />);

        const buttons = screen.getAllByRole('button', {
            name: 'Record repair completion',
        });
        fireEvent.click(buttons[0]);
        const textarea = screen.getByLabelText(/Work performed/i);
        fireEvent.change(textarea, { target: { value: 'Replaced line' } });

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        fireEvent.click(
            screen.getAllByRole('button', {
                name: 'Record repair completion',
            })[1],
        );
        expect(screen.getByLabelText(/Work performed/i)).toHaveValue('');
    });
});
