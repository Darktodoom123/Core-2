import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReassignmentModal } from '@/components/dispatch-detail/reassignment-modal';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { AssignPage, listOf, person, unit } from '../support/assign-page';

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
    ),
}));

const people = listOf([person(1, 'Dina Cruz')]);
const units = listOf([unit(5, 'CRN-01')]);

/** Every visit that finishes is heard by whoever still listens. */
const listeners = new Set<(event: unknown) => void>();

function finishVisit(
    query = '',
    visit: Partial<{ only: string[]; method: string; completed: boolean }> = {},
) {
    act(() => {
        listeners.forEach((listener) =>
            listener({
                detail: {
                    visit: {
                        method: 'get',
                        only: [],
                        data: {},
                        completed: true,
                        url: new URL(
                            `${window.location.pathname}${query}`,
                            window.location.origin,
                        ),
                        ...visit,
                    },
                },
            }),
        );
        vi.advanceTimersByTime(300);
    });
}

const asked = () =>
    vi
        .mocked(router.reload)
        .mock.calls.map(([options]) => options!.data as Record<string, unknown>)
        .filter(Boolean);

function type(label: string, value: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    act(() => vi.advanceTimersByTime(300));
    vi.mocked(router.reload).mockClear();
}

beforeEach(() => {
    vi.useFakeTimers();
    discardDrafts('');
    listeners.clear();
    vi.mocked(router.on).mockImplementation(((
        name: string,
        listener: (event: unknown) => void,
    ) => {
        if (name === 'finish') {
            listeners.add(listener);
        }

        return () => listeners.delete(listener);
    }) as never);
    vi.mocked(router.reload).mockClear();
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
    window.history.replaceState({}, '', '/');
});

describe('picker filters after a refresh', () => {
    it('are still set and asked again after the lists were loaded anew', () => {
        const page = render(<AssignPage people={people} units={units} />);
        type('Search personnel candidates', 'din');
        type('Search asset candidates', 'crn');
        fireEvent.click(
            screen.getAllByRole('checkbox', { name: /Show eligible only/ })[0],
        );

        // A full reload leaves the deferred lists out until they arrive again.
        page.rerender(<AssignPage />);
        page.rerender(<AssignPage people={people} units={units} />);
        act(() => vi.advanceTimersByTime(300));

        expect(
            screen.getByLabelText('Search personnel candidates'),
        ).toHaveValue('din');
        expect(screen.getByLabelText('Search asset candidates')).toHaveValue(
            'crn',
        );
        expect(asked()).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    resource: 'personnel',
                    search: 'din',
                    eligible_only: true,
                }),
                expect.objectContaining({ resource: 'assets', search: 'crn' }),
            ]),
        );
    });

    it.each([
        ['a background refresh', '', {}],
        [
            'a refresh of the lists only',
            '',
            { only: ['personnel_candidates', 'asset_candidates'] },
        ],
        ['a saved change', '', { method: 'post' }],
    ])('are asked again after %s', (_, query, visit) => {
        render(<AssignPage people={people} units={units} />);
        type('Search personnel candidates', 'din');

        finishVisit(query, visit);

        expect(asked()).toEqual([
            expect.objectContaining({ resource: 'personnel', search: 'din' }),
        ]);
    });

    it.each([
        ['its own search', '?resource=personnel&eligible_only=false', {}],
        ['another prop', '', { only: ['job'] }],
        ['a visit that was cancelled', '', { completed: false }],
    ])('are not asked again after %s', (_, query, visit) => {
        render(<AssignPage people={people} units={units} />);
        type('Search personnel candidates', 'din');

        finishVisit(query, visit);

        expect(asked()).toEqual([]);
    });

    it('asks nothing when no filter is set', () => {
        render(<AssignPage people={people} units={units} />);

        finishVisit();

        expect(asked()).toEqual([]);
    });

    it('keeps the reassignment picker search through a refresh', () => {
        render(
            <ReassignmentModal
                job={
                    {
                        id: 42,
                        reference: 'DSP-42',
                        title: 'Girder lift',
                        version: 3,
                        status: { value: 'draft', label: 'Draft' },
                        scheduled_start: '2026-12-28T08:00:00+08:00',
                        scheduled_end: '2026-12-28T16:00:00+08:00',
                        personnel_assignments: [],
                        asset_assignments: [],
                    } as never
                }
                target={{
                    kind: 'personnel',
                    id: 91,
                    name: 'Old Operator',
                    type: 'crane_operator',
                }}
                personnelCandidates={people.data}
                personnelPage={people}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );
        type('Search employees', 'din');

        finishVisit();

        expect(screen.getByLabelText('Search employees')).toHaveValue('din');
        expect(asked()).toEqual([
            expect.objectContaining({
                resource: 'personnel',
                search: 'din',
                type: 'crane_operator',
            }),
        ]);
    });
});
