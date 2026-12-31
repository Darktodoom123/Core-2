import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonnelCandidates } from '@/components/dispatch-detail/personnel-candidates';
import { ReassignmentModal } from '@/components/dispatch-detail/reassignment-modal';

type Visit = {
    data: Record<string, unknown>;
    onSuccess: () => void;
    onError: (errors: Record<string, string>) => void;
    onHttpException: () => boolean | void;
    onNetworkError: () => boolean | void;
    onFinish: () => void;
};

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }));

vi.mock('@inertiajs/react', async () => ({
    ...(await vi.importActual('@inertiajs/react')),
    router: { reload, post: vi.fn() },
    usePage: () => ({ props: { auth: { user: { id: 1 } } } }),
}));

const person = (id: number, name: string, type = 'crane_operator') =>
    ({
        id,
        name,
        assignment_type: type,
        assignment_label: type === 'driver' ? 'Driver' : 'Crane operator',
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
    }) as any;

const page = (data: unknown[], total = data.length) =>
    ({
        data,
        job_version: 3,
        evaluated_at: '2026-12-28T01:00:00Z',
        error: null,
        pagination: {
            current_page: 1,
            last_page: Math.max(1, Math.ceil(total / 25)),
            per_page: 25,
            total,
            from: 1,
            to: data.length,
        },
    }) as any;

const EVERYONE = page(
    [
        person(1, 'Jayson dela Cruz'),
        person(2, 'Noel Castillo'),
        person(3, 'Dina Driver', 'driver'),
    ],
    22,
);

const server: { answer: (next: any) => void } = { answer: () => undefined };

function Picker({ onClose = vi.fn() }: { onClose?: () => void }) {
    const [current, setCurrent] = useState(EVERYONE);
    useEffect(() => {
        server.answer = setCurrent;
    }, []);

    return (
        <ReassignmentModal
            job={
                {
                    id: 42,
                    reference: 'DSP-0042',
                    status: { value: 'draft', label: 'Draft' },
                    title: 'Harbor lift',
                    version: 3,
                    scheduled_start: '2026-12-28T08:00:00+08:00',
                    scheduled_end: '2026-12-28T16:00:00+08:00',
                    personnel_assignments: [],
                    asset_assignments: [],
                } as any
            }
            target={{
                kind: 'personnel',
                id: 9,
                name: 'Old Operator',
                type: 'crane_operator',
            }}
            personnelCandidates={current.data}
            personnelPage={current}
            assetCandidates={[]}
            onClose={onClose}
        />
    );
}

const lastVisit = () => reload.mock.calls.at(-1)![0] as Visit;
const finish = (outcome: (visit: Visit) => void) =>
    act(() => {
        const visit = lastVisit();
        outcome(visit);
        visit.onFinish();
    });
const search = (label: string, text: string) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
    act(() => vi.advanceTimersByTime(300));
};

beforeEach(() => {
    vi.useFakeTimers();
    reload.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('searching for a replacement', () => {
    it('asks for the right role at once and counts what the list shows', () => {
        render(<Picker />);
        expect(lastVisit().data).toMatchObject({
            resource: 'personnel',
            type: 'crane_operator',
        });
        finish((visit) => {
            server.answer(page(EVERYONE.data.slice(0, 2), 2));
            visit.onSuccess();
        });

        expect(screen.getByText('2 results')).toBeVisible();
        expect(screen.queryByText('Dina Driver')).toBeNull();
    });

    it('filters the list and the count together', () => {
        render(<Picker />);
        finish((visit) => visit.onSuccess());
        search('Search employees', 'Jayson');
        expect(lastVisit().data).toMatchObject({ search: 'Jayson', page: 1 });
        finish((visit) => {
            server.answer(page([EVERYONE.data[0]], 1));
            visit.onSuccess();
        });

        expect(screen.getByText('1 result')).toBeVisible();
        expect(screen.getByText('Jayson dela Cruz')).toBeVisible();
        expect(screen.queryByText('Noel Castillo')).toBeNull();
    });

    it.each<[string, (visit: Visit) => boolean | void]>([
        [
            'refused',
            (visit) => visit.onError({ search: 'The search is too long.' }),
        ],
        ['a server error', (visit) => visit.onHttpException()],
        ['no connection', (visit) => visit.onNetworkError()],
    ])('says so when the search fails: %s', (_name, fail) => {
        render(<Picker />);
        finish((visit) => visit.onSuccess());
        search('Search employees', 'Jayson');
        finish((visit) => {
            fail(visit);
        });

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(
            'The search failed. This list does not match it.',
        );
        // Never the total of an unfiltered page beside a search.
        expect(screen.queryByText('22 results')).toBeNull();

        const asked = reload.mock.calls.length;
        fireEvent.click(
            within(alert).getByRole('button', { name: 'Try again' }),
        );
        expect(reload).toHaveBeenCalledTimes(asked + 1);
        finish((visit) => visit.onSuccess());
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('does not call an earlier save error a failed search', () => {
        render(<Picker />);
        finish((visit) => visit.onError({ version: 'Changed by someone.' }));

        expect(screen.queryByText(/The search failed/)).toBeNull();
    });

    it('puts the plain list back when the dialog is closed', () => {
        const onClose = vi.fn();
        render(<Picker onClose={onClose} />);
        finish((visit) => visit.onSuccess());
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(onClose).toHaveBeenCalled();
        expect(lastVisit().data).toEqual({
            resource: 'personnel',
            page: 1,
            per_page: 25,
        });
    });
});

describe('searching on the assign view', () => {
    it('says so when the search fails', () => {
        render(
            <PersonnelCandidates
                candidates={EVERYONE.data}
                page={EVERYONE}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
            />,
        );
        search('Search personnel candidates', 'Jayson');
        finish((visit) => visit.onError({ search: 'No.' }));

        expect(screen.getByRole('alert')).toHaveTextContent(
            'The search failed.',
        );
        expect(screen.queryByText(/of 22 personnel/)).toBeNull();
    });
});
