import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { AssignPage, listOf, person, unit } from '../support/assign-page';
import { inertia, refuseWith } from '../support/crane-inertia';

vi.mock('@inertiajs/react', async () => {
    const { inertiaMock } = await import('../support/crane-inertia');

    return inertiaMock();
});

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
    ),
}));

const LABEL = 'I checked that this person may operate this crane';
const tower = {
    status: 'mismatch' as const,
    types: ['tower_cranes' as const],
    names: ['Tower crane operation'],
};
const ramon = person(12, 'Ramon Tower', { crane_certificate: tower });
const nina = person(13, 'Nina Note', {
    crane_certificate: { status: 'not_stated', types: [], names: ['NC II'] },
});
const crane = { ...unit(5, 'CRN-05'), crane_type: 'mobile_cranes' as const };
const savedCrane = {
    id: 90,
    operational_asset_id: 5,
    code: 'CRN-05',
    name: 'Mobile crane',
    type: 'mobile_crane',
    crane_type: 'mobile_cranes' as const,
};

const craneJob = {
    asset_assignments: [savedCrane],
    crane_types: ['mobile_cranes' as const],
};

const pick = (name: string) =>
    fireEvent.click(
        screen.getByRole('checkbox', { name: new RegExp(`^${name}`) }),
    );
const ticks = () => screen.queryAllByRole('checkbox', { name: LABEL });
const save = () =>
    fireEvent.click(
        screen.getAllByRole('button', { name: /^Save assignment/ })[0],
    );

beforeEach(() => {
    discardDrafts('');
    inertia.post.mockReset();
    inertia.pageProps = {};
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
afterEach(() => vi.unstubAllGlobals());

describe('crane check on the assign view', () => {
    it('appears for a picked mismatch beside each Save button and stops a save without it', () => {
        render(
            <AssignPage
                job={craneJob}
                people={listOf([ramon])}
                units={listOf([])}
            />,
        );
        expect(ticks()).toHaveLength(0);

        pick('Ramon Tower');

        // One beside the card's button, one in the phone bar.
        expect(ticks()).toHaveLength(2);
        expect(
            within(
                document.getElementById('mobile-assignment-action-bar')!,
            ).getByRole('checkbox', { name: LABEL }),
        ).toHaveAccessibleDescription(
            "Ramon Tower's certificate (Tower crane operation) names a tower crane; this job is for a mobile crane.",
        );

        save();

        expect(inertia.post).not.toHaveBeenCalled();
        expect(
            screen.getAllByText(
                'Tick the crane check for Ramon Tower before saving.',
            )[0],
        ).toBeVisible();
        expect(ticks()[0]).toHaveFocus();
    });

    it('sends the tick with the version', () => {
        render(
            <AssignPage
                job={craneJob}
                people={listOf([ramon])}
                units={listOf([])}
            />,
        );
        pick('Ramon Tower');
        fireEvent.click(ticks()[0]);
        save();

        expect(inertia.post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/assignments',
            expect.objectContaining({
                version: 3,
                crane_type_confirmations: [
                    { user_id: 12, crane_type: 'mobile_cranes' },
                ],
            }),
            expect.any(Object),
            expect.any(Function),
        );
    });

    it('clears when the person or the crane changes', () => {
        render(
            <AssignPage
                job={craneJob}
                people={listOf([ramon])}
                units={listOf([{ ...crane, id: 6, code: 'CRN-06' }])}
            />,
        );
        pick('Ramon Tower');
        fireEvent.click(ticks()[0]);

        pick('Ramon Tower');
        expect(ticks()).toHaveLength(0);
        pick('Ramon Tower');
        expect(ticks()[0]).not.toBeChecked();

        fireEvent.click(ticks()[0]);
        fireEvent.click(screen.getByRole('checkbox', { name: /CRN-06/ }));
        expect(ticks()[0]).not.toBeChecked();
    });

    it('appears for a saved person when a crane is picked, unless already confirmed', () => {
        const job = {
            personnel_assignments: [
                {
                    id: 70,
                    user_id: 12,
                    name: 'Ramon Tower',
                    type: 'crane_operator',
                    response_status: {
                        value: 'pending' as const,
                        label: 'Pending',
                    },
                    responded_at: null,
                    response_reason: null,
                    crane_certificate: {
                        ...tower,
                        status: 'not_compared' as const,
                    },
                },
            ],
        };
        render(
            <AssignPage
                job={job}
                people={listOf<typeof ramon>([])}
                units={listOf([crane])}
            />,
        );
        expect(ticks()).toHaveLength(0);

        fireEvent.click(screen.getByRole('checkbox', { name: /CRN-05/ }));

        expect(ticks()).toHaveLength(2);
    });

    it('notes a certificate with no type, without a caution or a tick', () => {
        render(
            <AssignPage
                job={craneJob}
                people={listOf([nina])}
                units={listOf([])}
            />,
        );

        expect(
            screen.getByText('Crane type not stated on certificate'),
        ).toBeVisible();
        expect(screen.queryByText('Caution')).not.toBeInTheDocument();
        pick('Nina Note');
        expect(ticks()).toHaveLength(0);
    });

    it('opens the tick the server asks for, and drops ticks after a stale refusal', () => {
        inertia.post.mockImplementation(
            refuseWith({
                'crane_type_confirmations.13.mobile_cranes':
                    'No crane operator on this job has a certificate that names a mobile crane. Tick that you checked Nina Note may operate it.',
            }),
        );
        render(
            <AssignPage
                job={craneJob}
                people={listOf([nina])}
                units={listOf([])}
            />,
        );
        pick('Nina Note');
        save();

        expect(ticks()).toHaveLength(2);
        expect(ticks()[0]).toHaveFocus();
        expect(
            screen.getAllByText(
                'Tick the crane check for Nina Note before saving.',
            )[0],
        ).toBeVisible();

        fireEvent.click(ticks()[0]);
        inertia.post.mockImplementation(refuseWith({ version: 'Changed.' }));
        save();
        expect(inertia.post.mock.calls[1][1]).toMatchObject({
            crane_type_confirmations: [
                { user_id: 13, crane_type: 'mobile_cranes' },
            ],
        });
        expect(
            ticks().filter((box) => (box as HTMLInputElement).checked),
        ).toEqual([]);
    });

    it('never comes back ticked with a restored choice', () => {
        const view = render(
            <AssignPage
                job={craneJob}
                people={listOf([ramon])}
                units={listOf([])}
            />,
        );
        pick('Ramon Tower');
        fireEvent.click(ticks()[0]);
        view.unmount();

        render(
            <AssignPage
                job={craneJob}
                people={listOf([ramon])}
                units={listOf([])}
            />,
        );

        expect(ticks()[0]).not.toBeChecked();
    });
});
