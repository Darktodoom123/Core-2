import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executionNextStep } from '@/components/dispatch-detail/execution-next-step';
import { ResourcePicker } from '@/components/dispatch-detail/resource-picker';
import { discardDrafts } from '@/hooks/use-kept-draft';
import DispatchDetail from '@/pages/dispatch-detail';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

const inertia = vi.hoisted(() => ({
    post: vi.fn(),
    reload: vi.fn(),
    pageErrors: {} as Record<string, string>,
}));

vi.mock('@inertiajs/react', async () => {
    const react = await import('react');

    return {
        usePage: () => ({
            props: {
                auth: { user: null },
                flash: null,
                errors: inertia.pageErrors,
            },
            url: `${window.location.pathname}${window.location.hash}`,
        }),
        router: {
            reload: inertia.reload,
            post: vi.fn(),
            visit: vi.fn(),
            replace: vi.fn(),
            on: vi.fn(() => () => undefined),
        },
        Link: ({
            children,
            href,
            ...props
        }: {
            children: React.ReactNode;
            href?: string;
        }) => react.createElement('a', { href, ...props }, children),
        Head: () => null,
        useForm: (initial: Record<string, unknown> = {}) => {
            const [data, setState] = react.useState(initial);
            const [errors, setErrors] = react.useState<Record<string, string>>(
                {},
            );
            const setData = react.useCallback(
                (key: unknown, value?: unknown) => {
                    setState((current) =>
                        typeof key === 'string'
                            ? { ...current, [key]: value }
                            : (key as Record<string, unknown>),
                    );
                },
                [],
            );

            return {
                data,
                setData,
                errors,
                processing: false,
                clearErrors: () => setErrors({}),
                transform: vi.fn(),
                post: (url: string, options: unknown) =>
                    inertia.post(url, options, setErrors),
            };
        },
    };
});

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
    ),
}));

type Job = DispatchDetailPageProps['job'];
type PostOptions = {
    onSuccess?: () => void;
    onError?: (errors: Record<string, string>) => void;
    onFinish?: () => void;
};

const person = (
    id: number,
    name: string,
    overrides: Partial<PersonnelCandidateViewModel> = {},
) =>
    ({
        id,
        name,
        assignment_type: 'crane_operator',
        assignment_label: 'Crane operator',
        eligible: true,
        reasons: [],
        availability: { value: 'available', label: 'Available' },
        account_status: { value: 'active', label: 'Active' },
        credential: {
            kind: 'operator_certification',
            label: 'Operator certificate',
            status: 'valid',
            expires_at: null,
        },
        schedule_conflicts: [],
        already_assigned: false,
        ...overrides,
    }) as PersonnelCandidateViewModel;

const unit = (
    id: number,
    code: string,
    kind: AssetCandidateViewModel['assignment_type'],
    overrides: Partial<AssetCandidateViewModel> = {},
) =>
    ({
        id,
        code,
        name: `${code} unit`,
        subtype: null,
        capacity: null,
        assignment_type: kind,
        assignment_label: kind,
        eligible: true,
        reasons: [],
        activation_constraints: [],
        readiness: { value: 'ready_for_service', label: 'Ready for service' },
        blocking_maintenance_count: 0,
        schedule_conflicts: [],
        already_assigned: false,
        ...overrides,
    }) as AssetCandidateViewModel;

const pageOf = <T,>(data: T[], lastPage = 1): CandidatePageViewModel<T> => ({
    data,
    job_version: 3,
    schedule_fingerprint: 'test',
    evaluated_at: '2026-12-28T01:00:00Z',
    error: null,
    pagination: {
        current_page: 1,
        last_page: lastPage,
        per_page: 25,
        total: data.length,
        from: 1,
        to: data.length,
    },
});

const crane = unit(5, 'CRN-01', 'crane');
const mobile = unit(6, 'CRN-05', 'mobile_crane');
const dina = person(1, 'Dina Cruz');

function makeJob(overrides: Partial<Job> = {}): Job {
    return {
        id: 42,
        reference: 'DSP-42',
        client: 'Northwind',
        title: 'Girder lift',
        site: 'Pier 14',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'draft', label: 'Draft' },
        scheduled_start: '2026-12-28T05:42:00Z',
        scheduled_end: '2026-12-28T09:42:00Z',
        requirements: [],
        resource_requirements: {
            personnel: { crane_operator: 1 },
            assets: { mobile_crane: 1 },
        },
        version: 3,
        updated_at: null,
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

const savedDina: Job['personnel_assignments'][number] = {
    id: 11,
    user_id: 1,
    name: 'Dina Cruz',
    type: 'crane_operator',
    response_status: { value: 'pending', label: 'Pending' },
    responded_at: null,
    response_reason: null,
};

function view({
    job = makeJob(),
    people = pageOf([dina]),
    units = pageOf([crane, mobile]),
    activation = { ready: false, blockers: [] as string[] },
}: {
    job?: Job;
    people?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    units?: CandidatePageViewModel<AssetCandidateViewModel>;
    activation?: DispatchDetailPageProps['activation'];
} = {}) {
    return (
        <DispatchDetail
            job={job}
            personnel_candidates={people}
            asset_candidates={units}
            activation={activation}
            execution={null}
            capabilities={{
                assign_resources: true,
                reassign_resources: true,
                view_assignment_candidates: true,
                activate: true,
                reschedule: true,
                cancel: true,
                reopen: false,
                archive: false,
                restore: false,
            }}
        />
    );
}

const tick = (name: string) =>
    screen.getByRole('checkbox', { name: new RegExp(name) });
const showAllTypes = () =>
    fireEvent.change(screen.getByLabelText('Filter asset type'), {
        target: { value: 'all' },
    });
const selectedRows = () =>
    document.querySelectorAll('[data-assignment-state="selected"]');
const saveForm = () =>
    fireEvent.submit(document.querySelector('#assignment-selection-form')!);

/** Answers the fresh lists the page asks for. */
function answerLists() {
    act(() => vi.advanceTimersByTime(300));
    const visits = inertia.reload.mock.calls.map(([options]) => options);
    act(() => {
        visits.forEach((visit) => {
            visit?.onSuccess?.({});
            visit?.onFinish?.({});
        });
    });
}

beforeEach(() => {
    vi.useFakeTimers();
    discardDrafts('');
    inertia.post.mockReset();
    inertia.reload.mockReset();
    inertia.pageErrors = {};
    window.history.replaceState(
        {},
        '',
        '/operations/dispatch-jobs/42#crew-candidates',
    );
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        })),
    );
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('a ticked unit that fills no open need', () => {
    const warning =
        'CRN-01 is a crane, not a mobile crane: still needs 1 mobile crane.';

    it('is said before saving, and saving stays allowed', () => {
        render(view());
        showAllTypes();
        expect(screen.queryByText(warning)).toBeNull();

        fireEvent.click(tick('CRN-01'));

        const summary = document.querySelector<HTMLElement>(
            '#assignment-summary',
        )!;
        expect(within(summary).getByText(warning)).toBeInTheDocument();
        const bar = document.querySelector<HTMLElement>(
            '#mobile-assignment-action-bar',
        )!;
        expect(within(bar).getByText(warning)).toBeInTheDocument();
        const save = within(summary).getByRole('button', {
            name: 'Save assignment',
        });
        expect(save).not.toHaveAttribute('aria-disabled');
        saveForm();
        expect(inertia.post).toHaveBeenCalledTimes(1);
    });

    it('is not said for a unit that fills the need', () => {
        render(view());
        fireEvent.click(tick('CRN-05'));

        expect(screen.queryByText(/still needs|fills no open need/)).toBeNull();
    });

    it('says so when the need is already covered', () => {
        render(view());
        showAllTypes();
        fireEvent.click(tick('CRN-05'));
        fireEvent.click(tick('CRN-01'));

        expect(
            screen.getAllByText(
                'CRN-01 fills no open need: this job already has the equipment it needs.',
            ).length,
        ).toBeGreaterThan(0);
    });

    it('opens the equipment list on the one kind still needed', () => {
        render(view());

        expect(screen.getByLabelText('Filter asset type')).toHaveValue(
            'mobile_crane',
        );
        act(() => vi.advanceTimersByTime(300));
        expect(inertia.reload).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ type: 'mobile_crane' }),
            }),
        );
    });

    it('lists the needed kinds first when more than one is needed', () => {
        render(
            view({
                job: makeJob({
                    resource_requirements: {
                        personnel: {},
                        assets: { mobile_crane: 1, equipment: 1 },
                    },
                }),
                units: pageOf([
                    unit(7, 'TRK-01', 'truck'),
                    mobile,
                    unit(8, 'EQP-01', 'equipment'),
                ]),
            }),
        );

        expect(screen.getByLabelText('Filter asset type')).toHaveValue('all');
        const groups = Array.from(
            document.querySelectorAll('#equipment-candidates legend'),
        ).map((legend) => legend.textContent);
        expect(groups).toEqual(['Mobile cranes', 'Equipment', 'Trucks']);
    });
});

describe('a save refused because someone else changed the dispatch', () => {
    const message =
        'Someone else changed this dispatch. Refresh to see the latest, your ticks are kept.';

    function refuse() {
        inertia.post.mockImplementation(
            (
                _url: string,
                options: PostOptions,
                setErrors: (errors: Record<string, string>) => void,
            ) => {
                const errors = { version: 'Changed.' };
                inertia.pageErrors = errors;
                setErrors(errors);
                options.onError?.(errors);
                options.onFinish?.();
            },
        );
    }

    it('says so beside Save, once, with Refresh, and keeps the ticks', () => {
        render(view());
        fireEvent.click(tick('Dina Cruz'));
        refuse();
        saveForm();

        const summary = document.querySelector<HTMLElement>(
            '#assignment-summary',
        )!;
        const alert = within(summary).getByRole('alert');
        expect(alert).toHaveTextContent(message);
        expect(
            screen.queryByText('Dispatch update needs review'),
        ).not.toBeInTheDocument();
        expect(tick('Dina Cruz')).toBeChecked();

        // Pressing Save again must not slip past the other person's change.
        const saves = inertia.post.mock.calls.length;
        saveForm();
        expect(inertia.post).toHaveBeenCalledTimes(saves);
        document
            .querySelectorAll('[data-primary-action="save"]')
            .forEach((button) => expect(button).toBeDisabled());

        fireEvent.click(within(alert).getByRole('button', { name: 'Refresh' }));
        const options = inertia.reload.mock.calls.at(-1)![0];
        expect(options).toMatchObject({ preserveUrl: true });
        act(() => options.onSuccess({}));
        expect(screen.queryByText(message)).toBeNull();
        expect(tick('Dina Cruz')).toBeChecked();
    });

    it('after Refresh names who is saved already and warns about one too many', () => {
        const noel = person(2, 'Noel Castillo');
        const people = pageOf([dina, noel]);
        const { rerender } = render(view({ people }));
        fireEvent.click(tick('Noel Castillo'));
        refuse();
        saveForm();
        fireEvent.click(screen.getAllByRole('button', { name: 'Refresh' })[0]);
        const options = inertia.reload.mock.calls.at(-1)![0];
        const latest = makeJob({
            version: 4,
            personnel_assignments: [savedDina],
        });
        rerender(view({ people, job: latest }));
        act(() => options.onSuccess({}));

        const tooMany =
            'This job asks for 1 crane operator; 2 are chosen. Untick one, or save to send both.';
        ['#assignment-summary', '#mobile-assignment-action-bar'].forEach(
            (id) => {
                const area = within(document.querySelector<HTMLElement>(id)!);
                expect(area.getByText(tooMany)).toBeInTheDocument();
                expect(area.getByRole('status')).toHaveTextContent(
                    'Already saved on this dispatch: Dina Cruz (crane operator).',
                );
                expect(
                    area.getByRole('button', { name: 'Save assignment' }),
                ).toHaveAccessibleDescription(
                    expect.stringContaining(tooMany) as unknown as string,
                );
            },
        );

        inertia.post.mockImplementation((_url: string, saved: PostOptions) => {
            saved.onSuccess?.();
            saved.onFinish?.();
        });
        act(() => saveForm());
        expect(screen.queryByText(/Already saved on this dispatch/)).toBeNull();
    });

    it('stops counting a tick that is now saved', () => {
        const { rerender } = render(view());
        fireEvent.click(tick('Dina Cruz'));
        expect(screen.getByText('1 of 1 selected')).toBeInTheDocument();

        rerender(
            view({
                job: makeJob({
                    version: 4,
                    personnel_assignments: [savedDina],
                }),
            }),
        );

        expect(screen.getByText('1 of 1 selected')).toBeInTheDocument();
        expect(screen.queryByText('2 of 1 selected')).toBeNull();
        expect(selectedRows()).toHaveLength(0);
    });
});

describe('small things after ticking and saving', () => {
    const drivers = pageOf([dina, person(2, 'Noel Castillo')]);

    function tickAndLeave(name: string) {
        const { unmount } = render(view({ people: drivers }));
        fireEvent.click(tick(name));
        unmount();
        inertia.reload.mockReset();
    }

    it('marks a restored tick the fresh list could not confirm, until it is seen', () => {
        tickAndLeave('Noel Castillo');
        const { rerender } = render(view({ people: pageOf([dina], 3) }));
        answerLists();

        expect(screen.getByText(/Not checked again yet/)).toBeInTheDocument();

        rerender(view({ people: drivers }));
        expect(screen.queryByText(/Not checked again yet/)).toBeNull();
        expect(selectedRows()).toHaveLength(1);
    });

    it('does not save when Enter is pressed in a search box', () => {
        render(view());

        expect(
            fireEvent.keyDown(
                screen.getByRole('textbox', {
                    name: 'Search personnel candidates',
                }),
                { key: 'Enter' },
            ),
        ).toBe(false);
    });

    it('moves focus to the People heading after Clear choices', () => {
        tickAndLeave('Dina Cruz');
        render(view({ people: drivers }));

        fireEvent.click(screen.getByRole('button', { name: 'Clear choices' }));

        expect(screen.getByRole('heading', { name: 'People' })).toHaveFocus();
    });

    it('moves focus to Activate dispatch after Save assignment', () => {
        const { rerender } = render(view());
        fireEvent.click(tick('Dina Cruz'));
        inertia.post.mockImplementation(
            (_url: string, options: PostOptions) => {
                rerender(
                    view({
                        job: makeJob({
                            version: 4,
                            personnel_assignments: [savedDina],
                        }),
                        activation: { ready: true, blockers: [] },
                    }),
                );
                options.onSuccess?.();
                options.onFinish?.();
            },
        );

        act(() => {
            saveForm();
        });

        expect(document.activeElement).toHaveAttribute(
            'data-primary-action',
            'activate',
        );
    });

    it('offers the main action before the long lists in the tab order', () => {
        render(view());
        fireEvent.click(tick('Dina Cruz'));

        const skip = screen.getByRole('button', {
            name: 'Skip to the main action',
        });
        expect(
            skip.compareDocumentPosition(tick('Dina Cruz')) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        fireEvent.click(skip);
        expect(document.activeElement).toHaveAttribute('data-primary-action');
    });
});

describe('replacing shows the same state as the assign list', () => {
    function picker(
        target: 'asset' | 'personnel',
        rows: {
            people?: PersonnelCandidateViewModel[];
            units?: AssetCandidateViewModel[];
        },
    ) {
        return render(
            <ResourcePicker
                open
                job={makeJob()}
                target={
                    target === 'asset'
                        ? {
                              kind: 'asset',
                              id: 9,
                              name: 'CRN-09',
                              type: 'mobile_crane',
                          }
                        : {
                              kind: 'personnel',
                              id: 9,
                              name: 'Old Hand',
                              type: 'crane_operator',
                          }
                }
                personnelCandidates={rows.people ?? []}
                assetCandidates={rows.units ?? []}
                selectedPersonnelIds={[]}
                selectedAssetIds={[]}
                canSelect
                onTogglePersonnel={vi.fn()}
                onToggleAsset={vi.fn()}
                onClose={vi.fn()}
                onConfirm={vi.fn()}
            />,
        );
    }

    it('says a unit cannot be dispatched yet, and why', () => {
        picker('asset', {
            units: [
                unit(12, 'CRN-204', 'mobile_crane', {
                    activation_constraints: [
                        'A passing workshop inspection is still required.',
                    ],
                }),
            ],
        });

        expect(
            screen.getByText("Can assign · Can't be dispatched yet"),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'Before activation: A passing workshop inspection is still required.',
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText(/Ready for service/)).toBeNull();
    });

    it('gives the same danger as the assign list when the job passes 10 h', () => {
        const message =
            '9.6 h so far today; this 3 h job would take them to about 12.6 h. The limit is 10 h.';
        picker('personnel', {
            people: [
                person(3, 'Lee Ong', {
                    warnings: [
                        {
                            code: 'hos_would_pass_10h',
                            severity: 'danger',
                            message,
                        },
                    ],
                }),
            ],
        });

        expect(screen.getByText('Would pass 10 h today')).toBeInTheDocument();
        expect(screen.getByText(message).parentElement).toHaveClass(
            'text-danger-strong',
        );
        expect(screen.queryByText(/Can assign/)).toBeNull();
    });

    it('gives a person the same caution as the assign list', () => {
        picker('personnel', {
            people: [
                person(3, 'Lee Ong', {
                    on_job_now: {
                        id: 9,
                        reference: 'DSP-9',
                        title: 'Lift',
                        status: { value: 'working', label: 'Working' },
                    },
                    warnings: [
                        {
                            code: 'on_job_now',
                            severity: 'warning',
                            message: 'On a job now.',
                        },
                    ],
                }),
            ],
        });

        expect(screen.getByText('Can assign · Caution')).toBeInTheDocument();
    });
});

describe('the next step of a running job', () => {
    const working = (delays: unknown[]) =>
        executionNextStep(makeJob(), {
            status: { value: 'working', label: 'Working' },
            delays,
        } as unknown as NonNullable<DispatchDetailPageProps['execution']>);

    it('says Working, delayed while a delay is reported', () => {
        expect(working([{ id: 1 }])).toBe(
            'Working, delayed. Next, the crew completes the job and records how it finished.',
        );
        expect(working([])).toBe(
            'Work is under way. Next, the crew completes the job and records how it finished.',
        );
    });
});
