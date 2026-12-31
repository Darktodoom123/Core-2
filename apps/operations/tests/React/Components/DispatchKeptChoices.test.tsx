import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discardDrafts } from '@/hooks/use-kept-draft';
import DispatchDetail from '@/pages/dispatch-detail';
import type {
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({
        children,
        back,
    }: {
        children: React.ReactNode;
        back: {
            label: string;
            onClick: (event: { preventDefault: () => void }) => void;
        };
    }) => (
        <div>
            <button type="button" onClick={(event) => back.onClick(event)}>
                {back.label}
            </button>
            {children}
        </div>
    ),
}));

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

const listOf = (
    data: PersonnelCandidateViewModel[],
    lastPage = 1,
): CandidatePageViewModel<PersonnelCandidateViewModel> => ({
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

const everyone = [person(1, 'Dina Cruz'), person(2, 'Noel Castillo')];

function view(
    people: CandidatePageViewModel<PersonnelCandidateViewModel>,
    overrides: Partial<DispatchDetailPageProps['job']> = {},
) {
    return (
        <DispatchDetail
            job={{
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
                resource_requirements: null,
                version: 3,
                updated_at: null,
                personnel_assignments: [],
                asset_assignments: [],
                ...overrides,
            }}
            personnel_candidates={people}
            asset_candidates={[]}
            activation={{ ready: false, blockers: [] }}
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

/** Ticks people on the assign view, then leaves for an SOS (the page is replaced). */
function tickAndLeave(...names: string[]) {
    window.history.replaceState(
        {},
        '',
        '/operations/dispatch-jobs/42#crew-candidates',
    );
    const { unmount } = render(view(listOf(everyone)));
    names.forEach((name) => fireEvent.click(tick(name)));
    unmount();
    window.history.replaceState({}, '', '/operations/dispatch-jobs/42');
    vi.mocked(router.reload).mockClear();
}

/** Answers the fresh list the page asks for after choices came back. */
function answerPeople() {
    act(() => vi.advanceTimersByTime(300));
    const visit = vi
        .mocked(router.reload)
        .mock.calls.map(([options]) => options!)
        .find((options) => options.only?.includes('personnel_candidates'))!;
    act(() => {
        visit.onSuccess?.({} as never);
        visit.onFinish?.({} as never);
    });
}

beforeEach(() => {
    vi.useFakeTimers();
    discardDrafts('');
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

describe('ticked crew after an SOS took the screen', () => {
    it('is still ticked on return, on the assign view, and says so', () => {
        tickAndLeave('Dina Cruz');
        render(view(listOf(everyone)));

        expect(tick('Dina Cruz')).toBeChecked();
        expect(tick('Noel Castillo')).not.toBeChecked();
        expect(
            screen.getByText('Your unsaved choices are still here: Dina Cruz.'),
        ).toBeVisible();

        answerPeople();
        expect(tick('Dina Cruz')).toBeChecked();
        expect(screen.queryByText(/Taken out/)).toBeNull();
    });

    it('takes out a person who is no longer eligible and one who is gone', () => {
        tickAndLeave('Dina Cruz', 'Noel Castillo');
        render(
            view(
                listOf([
                    person(1, 'Dina Cruz', {
                        eligible: false,
                        reasons: ['Booked on DSP-50.'],
                    }),
                ]),
            ),
        );
        answerPeople();

        expect(
            screen.getByText(
                'Taken out, no longer available: Dina Cruz, Noel Castillo.',
            ),
        ).toBeVisible();
        expect(
            screen.queryByText(/Your unsaved choices are still here/),
        ).toBeNull();
        expect(
            document.querySelectorAll('[data-assignment-state="selected"]'),
        ).toHaveLength(0);
    });

    it('keeps a person who is only on another page of a long list', () => {
        tickAndLeave('Noel Castillo');
        render(view(listOf([person(1, 'Dina Cruz')], 3)));
        answerPeople();

        expect(screen.queryByText(/Taken out/)).toBeNull();
        expect(
            screen.getByRole('button', {
                name: 'Remove Noel Castillo from the selection',
            }),
        ).toBeInTheDocument();
    });

    it('is forgotten after Clear choices', () => {
        tickAndLeave('Dina Cruz');
        const { unmount } = render(view(listOf(everyone)));
        fireEvent.click(screen.getByRole('button', { name: 'Clear choices' }));
        expect(tick('Dina Cruz')).not.toBeChecked();
        unmount();

        render(view(listOf(everyone)));
        expect(screen.queryByText(/unsaved choices/)).toBeNull();
    });

    it('is forgotten after leaving on purpose', () => {
        tickAndLeave('Dina Cruz');
        const { unmount } = render(view(listOf(everyone)));
        fireEvent.click(
            screen.getByRole('button', { name: 'Back to dispatch' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Leave dispatch' }));
        unmount();

        render(view(listOf(everyone)));
        expect(screen.queryByText(/unsaved choices/)).toBeNull();
    });

    it('asks in the dialog before another visit drops ticked choices', () => {
        const listeners: Array<(event: unknown) => void> = [];
        vi.spyOn(router, 'on').mockImplementation(((
            name: string,
            listen: (event: unknown) => void,
        ) => {
            if (name === 'before') {
                listeners.push(listen);
            }

            return () => listeners.splice(listeners.indexOf(listen), 1);
        }) as never);
        const replay = vi.spyOn(router, 'visit').mockImplementation(() => {});
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#crew-candidates',
        );
        render(view(listOf(everyone)));
        fireEvent.click(tick('Dina Cruz'));
        const event = {
            detail: {
                visit: {
                    method: 'get',
                    only: [],
                    url: new URL('/?view=assets', window.location.origin),
                },
            },
            preventDefault: vi.fn(),
        };

        act(() => [...listeners].forEach((listen) => listen(event)));

        expect(event.preventDefault).toHaveBeenCalled();
        expect(screen.getByText('Leave without assigning?')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Leave dispatch' }));
        expect(replay).toHaveBeenCalledExactlyOnceWith(
            event.detail.visit.url,
            event.detail.visit,
        );
    });

    it('stays with its own job and never opens on one that was cancelled', () => {
        tickAndLeave('Dina Cruz');
        const other = render(view(listOf(everyone), { id: 4 }));
        expect(screen.queryByText(/unsaved choices/)).toBeNull();
        other.unmount();

        render(
            view(listOf(everyone), {
                status: { value: 'cancelled', label: 'Cancelled' },
            }),
        );
        expect(screen.queryByText(/unsaved choices/)).toBeNull();
        fireEvent.click(
            screen.getByRole('button', { name: 'Back to dispatch' }),
        );
        expect(screen.queryByText('Leave without assigning?')).toBeNull();
    });
});

describe('a half-typed reschedule reason', () => {
    const open = () => {
        fireEvent.click(
            screen.getByRole('button', { name: 'More dispatch actions' }),
        );
        fireEvent.click(
            screen.getByRole('menuitem', { name: 'Change date and time' }),
        );

        return screen.getByRole('dialog', { name: /Change date and time/ });
    };

    it('comes back after an SOS, and is gone after Cancel', () => {
        const first = render(view(listOf([])));
        fireEvent.change(
            within(open()).getByPlaceholderText(/Explain why the schedule/),
            { target: { value: 'Crane late' } },
        );
        first.unmount();

        const second = render(view(listOf([])));
        const dialog = open();
        expect(
            within(dialog).getByPlaceholderText(/Explain why the schedule/),
        ).toHaveValue('Crane late');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        second.unmount();

        render(view(listOf([])));
        expect(
            within(open()).getByPlaceholderText(/Explain why the schedule/),
        ).toHaveValue('');
    });
});
