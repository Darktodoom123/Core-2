import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoverageForm } from '@/components/workspace/project-planning/coverage';
import { SwapAssetForm } from '@/components/workspace/project-planning/forms';
import { discardDrafts } from '@/hooks/use-kept-draft';

const inertia = vi.hoisted(() => ({
    post: vi.fn(),
    errors: {} as Record<string, string>,
}));
vi.mock('@inertiajs/react', () => ({
    router: { post: inertia.post, get: vi.fn() },
    usePage: () => ({
        url: '/?view=assign',
        props: { errors: inertia.errors },
    }),
}));

const LABEL = 'I checked that this person may operate this crane';
const phase = {
    id: 1,
    name: 'Lifting',
    coverage: { crane_operator: 1, driver: 0 },
    allocations: [
        {
            operational_asset_id: 2,
            kind: 'reservation',
            code: 'CR-2',
            crane_type: 'tower_cranes',
        },
    ],
    shifts: [],
} as any;
const plan = { id: 1, version: 4, status: 'approved' } as any;
const shift = {
    id: 1,
    reference: 'DSP-1',
    version: 1,
    locked: false,
    starts_at: '2026-09-04T07:00:00Z',
    ends_at: '2026-09-04T15:00:00Z',
    personnel: [],
    assets: [],
    crane_types: ['mobile_cranes'],
} as any;

const candidate = (certificate: object | null) => ({
    id: 2,
    name: 'Alex Reyes',
    eligible: true,
    reasons: [],
    commitments: [],
    crane_certificate: certificate,
});

function answerWith(certificate: object | null) {
    vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [candidate(certificate)],
                current_page: 1,
                last_page: 1,
                total: 1,
            }),
        }),
    );
}

const tower = {
    status: 'mismatch',
    types: ['tower_cranes'],
    names: ['Tower crane operation'],
};

async function fillRoster() {
    render(
        <CoverageForm
            plan={plan}
            phase={phase}
            shift={shift}
            onClose={vi.fn()}
        />,
    );
    const dialog = screen.getByRole('dialog');
    fireEvent.click(
        await within(dialog).findByRole('button', { name: 'Assign' }),
    );
    fireEvent.change(within(dialog).getByLabelText('Crew change reason'), {
        target: { value: 'Replace absent operator' },
    });
    fireEvent.click(
        within(dialog).getByRole('button', {
            name: 'Review crew coverage change',
        }),
    );

    return dialog;
}

const confirmCrew = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Confirm crew' }));

beforeEach(() => {
    discardDrafts('');
    inertia.post.mockReset();
    inertia.errors = {};
});

describe('crane check on a project shift roster', () => {
    it('asks for an added mismatch and sends the tick with the version', async () => {
        answerWith(tower);
        const dialog = await fillRoster();

        confirmCrew();
        expect(inertia.post).not.toHaveBeenCalled();
        expect(
            within(dialog).getByText(
                'Tick the crane check for Alex Reyes before saving.',
            ),
        ).toBeVisible();
        const box = within(dialog).getByRole('checkbox', { name: LABEL });
        expect(box).toHaveFocus();

        fireEvent.click(box);
        confirmCrew();

        expect(inertia.post.mock.calls[0][1]).toMatchObject({
            version: 4,
            crane_type_confirmations: [
                { user_id: 2, crane_type: 'mobile_cranes' },
            ],
        });
    });

    it('clears the tick when the person is removed and picked again', async () => {
        answerWith(tower);
        const dialog = await fillRoster();
        fireEvent.click(within(dialog).getByRole('checkbox', { name: LABEL }));

        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Remove Alex Reyes from Operators',
            }),
        );
        expect(
            within(dialog).queryByRole('checkbox', { name: LABEL }),
        ).toBeNull();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Assign' }));

        expect(
            within(dialog).getByRole('checkbox', { name: LABEL }),
        ).not.toBeChecked();
    });

    it('notes a certificate with no type and opens the tick the server asks for', async () => {
        answerWith({ status: 'not_stated', types: [], names: [] });
        const message =
            'No crane operator on this job has a certificate that names a mobile crane. Tick that you checked Alex Reyes may operate it.';
        inertia.post.mockImplementation((_url, _data, options) => {
            options.onError({
                'crane_type_confirmations.2.mobile_cranes': message,
            });
            options.onFinish();
        });
        const dialog = await fillRoster();
        expect(
            within(dialog).getByText('Crane type not stated on certificate'),
        ).toBeVisible();
        expect(
            within(dialog).queryByRole('checkbox', { name: LABEL }),
        ).toBeNull();

        confirmCrew();

        expect(
            within(dialog).getByRole('checkbox', { name: LABEL }),
        ).toHaveFocus();
        expect(within(dialog).getAllByText(message)).toHaveLength(1);
    });
});

describe('crane check on a unit swap', () => {
    it('asks for the saved operator when the swap changes the crane type', () => {
        render(
            <SwapAssetForm
                plan={plan}
                allocations={phase.allocations}
                shift={{
                    ...shift,
                    personnel: [
                        {
                            user_id: 7,
                            name: 'Mina Mobile',
                            assignment_type: 'crane_operator',
                            response: 'accepted',
                            crane_certificate: {
                                status: 'match',
                                types: ['mobile_cranes'],
                                names: ['Mobile crane operation'],
                            },
                        },
                    ],
                    assets: [
                        {
                            id: 1,
                            code: 'CR-1',
                            name: 'Crane',
                            status: 'assigned',
                            crane_type: 'mobile_cranes',
                        },
                    ],
                }}
                assets={[
                    {
                        id: 2,
                        code: 'CR-2',
                        name: 'Tower',
                        status: { label: 'Available' },
                    } as any,
                ]}
                onClose={vi.fn()}
            />,
        );
        fireEvent.change(screen.getByLabelText(/Replacement unit/), {
            target: { value: '2' },
        });
        fireEvent.change(screen.getByLabelText(/Swap reason/), {
            target: { value: 'Breakdown' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Swap unit' }));
        expect(inertia.post).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('checkbox', { name: LABEL }));
        fireEvent.click(screen.getByRole('button', { name: 'Swap unit' }));

        expect(inertia.post.mock.calls[0][1]).toMatchObject({
            version: 4,
            crane_type_confirmations: [
                { user_id: 7, crane_type: 'tower_cranes' },
            ],
        });
    });
});
