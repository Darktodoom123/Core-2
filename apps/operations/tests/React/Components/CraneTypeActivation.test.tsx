import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivateConfirmDialog } from '@/components/dispatch-detail/activation-dialogs';
import { CrewCautions } from '@/components/dispatch-detail/crew-caution';
import { useActivation } from '@/components/dispatch-detail/use-activation';
import type { DispatchCrewCaution } from '@/types/workspace';
import { inertia, refuseWith } from '../support/crane-inertia';

vi.mock('@inertiajs/react', async () => {
    const { inertiaMock } = await import('../support/crane-inertia');

    return inertiaMock();
});

const LABEL = 'I checked that this person may operate this crane';
const job = {
    id: 42,
    reference: 'DSP-42',
    title: 'Girder lift',
    site: 'Pier 14',
    version: 3,
    scheduled_start: '2026-12-28T05:42:00Z',
    scheduled_end: '2026-12-28T09:42:00Z',
    asset_assignments: [],
    personnel_assignments: [
        { id: 1, user_id: 12, name: 'Ramon Tower', type: 'crane_operator' },
        { id: 2, user_id: 13, name: 'Mina Mobile', type: 'crane_operator' },
    ],
} as any;

const mismatch: DispatchCrewCaution = {
    user_id: 12,
    name: 'Ramon Tower',
    code: 'crane_type_mismatch',
    severity: 'warning',
    message: 'Certificate names a tower crane; this job is for a mobile crane.',
    summary:
        "Ramon Tower's certificate names a tower crane; this job is for a mobile crane",
    crane_type: 'mobile_cranes',
    certificate_names: ['Tower crane operation'],
    confirmed_by: null,
};

function Harness({ cautions }: { cautions: DispatchCrewCaution[] }) {
    const activation = useActivation(job);
    const [open, setOpen] = React.useState(true);

    return (
        <ActivateConfirmDialog
            open={open}
            job={job}
            cautions={cautions}
            refusal={activation.craneRefusal}
            processing={activation.processing}
            onClose={() => setOpen(false)}
            onConfirm={(confirmations) =>
                activation.activate({
                    confirmations,
                    onClose: () => setOpen(false),
                })
            }
        />
    );
}

const dialog = () => screen.getByRole('dialog');
const activate = () =>
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Activate' }));

beforeEach(() => {
    inertia.post.mockReset();
    inertia.pageProps = {};
});
afterEach(() => vi.unstubAllGlobals());

describe('crane check at activation', () => {
    it('says what is missing and does not send without the tick', () => {
        render(<Harness cautions={[mismatch]} />);

        activate();

        expect(inertia.post).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Tick the crane check for Ramon Tower before activating.',
        );
        expect(screen.getByRole('checkbox', { name: LABEL })).toHaveFocus();
        expect(screen.getAllByText(/names a tower crane/)).toHaveLength(1);
    });

    it('sends the tick with the version', () => {
        render(<Harness cautions={[mismatch]} />);
        fireEvent.click(screen.getByRole('checkbox', { name: LABEL }));
        activate();

        expect(inertia.post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/activate',
            {
                version: 3,
                crane_type_confirmations: [
                    { user_id: 12, crane_type: 'mobile_cranes' },
                ],
            },
            expect.any(Object),
            expect.any(Function),
        );
    });

    it('shows who checked and asks for nothing', () => {
        render(
            <Harness
                cautions={[
                    {
                        ...mismatch,
                        confirmed_by: { name: 'Maria Manager', at: null },
                    },
                ]}
            />,
        );

        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(screen.getByText('Checked by Maria Manager')).toBeVisible();
        activate();
        expect(inertia.post.mock.calls[0][1]).toEqual({ version: 3 });
    });

    it('takes one tick for whichever person was checked on an uncovered type', () => {
        render(
            <Harness
                cautions={[
                    {
                        ...mismatch,
                        code: 'crane_type_not_covered',
                        summary:
                            'No certificate on this job names a tower crane',
                        crane_type: 'tower_cranes',
                        certificate_names: [],
                        people: [
                            { user_id: 12, name: 'Ramon Tower' },
                            { user_id: 13, name: 'Mina Mobile' },
                        ],
                    },
                ]}
            />,
        );
        fireEvent.click(screen.getByRole('checkbox', { name: LABEL }));
        fireEvent.change(screen.getByLabelText('Person you checked'), {
            target: { value: '13' },
        });
        expect(screen.getByRole('checkbox', { name: LABEL })).not.toBeChecked();

        fireEvent.click(screen.getByRole('checkbox', { name: LABEL }));
        activate();

        expect(inertia.post.mock.calls[0][1]).toMatchObject({
            crane_type_confirmations: [
                { user_id: 13, crane_type: 'tower_cranes' },
            ],
        });
    });

    it('stays open with the tick the server asks for, though the page knew of none', () => {
        inertia.post.mockImplementation(
            refuseWith({
                'crane_type_confirmations.12.mobile_cranes':
                    "Ramon Tower's certificate names a tower crane; this job is for a mobile crane. Tick that you checked they may operate it.",
            }),
        );
        render(<Harness cautions={[]} />);

        act(() => activate());

        expect(dialog()).toBeVisible();
        const box = screen.getByRole('checkbox', { name: LABEL });
        expect(box).toHaveFocus();
        expect(box).toHaveAccessibleDescription(/Tick that you checked/);
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Tick the crane check for Ramon Tower before activating.',
        );
    });

    it('closes on any other refusal, so a stale one keeps no tick', async () => {
        inertia.post.mockImplementation(refuseWith({ version: 'Changed.' }));
        render(<Harness cautions={[mismatch]} />);
        fireEvent.click(screen.getByRole('checkbox', { name: LABEL }));
        activate();

        await waitFor(() =>
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        );
    });

    it('names who checked beside a saved crew caution', () => {
        render(
            <CrewCautions
                cautions={[
                    {
                        ...mismatch,
                        confirmed_by: { name: 'Maria Manager', at: null },
                    },
                ]}
            />,
        );

        expect(screen.getByRole('listitem')).toHaveTextContent(
            'Ramon Tower: Certificate names a tower crane; this job is for a mobile crane. Checked by Maria Manager.',
        );
    });
});
