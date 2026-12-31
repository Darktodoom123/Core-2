import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReassignmentModal } from '@/components/dispatch-detail/reassignment-modal';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { person, unit } from '../support/assign-page';
import { inertia } from '../support/crane-inertia';
import type { PostOptions } from '../support/crane-inertia';

vi.mock('@inertiajs/react', async () => {
    const { inertiaMock } = await import('../support/crane-inertia');

    return inertiaMock();
});

const LABEL = 'I checked that this person may operate this crane';
const towerCertificate = {
    status: 'mismatch' as const,
    types: ['tower_cranes' as const],
    names: ['Tower crane operation'],
};
const job = {
    id: 42,
    reference: 'DSP-42',
    title: 'Girder lift',
    site: 'Pier 14',
    status: { value: 'draft', label: 'Draft' },
    version: 3,
    scheduled_start: '2026-12-28T05:42:00Z',
    scheduled_end: '2026-12-28T09:42:00Z',
    personnel_assignments: [
        {
            id: 70,
            user_id: 9,
            name: 'Old Operator',
            type: 'crane_operator',
            crane_certificate: {
                status: 'match',
                types: ['mobile_cranes'],
                names: [],
            },
        },
    ],
    asset_assignments: [
        {
            id: 90,
            operational_asset_id: 5,
            code: 'CRN-05',
            type: 'mobile_crane',
            crane_type: 'mobile_cranes',
        },
    ],
} as any;
const ramon = person(12, 'Ramon Tower', {
    crane_certificate: towerCertificate,
});
const target = {
    kind: 'personnel' as const,
    id: 70,
    name: 'Old Operator',
    type: 'crane_operator',
};

function replace(name: string) {
    fireEvent.click(screen.getByLabelText(new RegExp(`Select ${name}`)));
    fireEvent.click(screen.getByRole('button', { name: 'Replace operator' }));
}

function open(
    overrides: Partial<React.ComponentProps<typeof ReassignmentModal>> = {},
) {
    return render(
        <ReassignmentModal
            job={job}
            target={target}
            personnelCandidates={[ramon]}
            assetCandidates={[]}
            onClose={vi.fn()}
            {...overrides}
        />,
    );
}

beforeEach(() => {
    discardDrafts('');
    inertia.routerPost.mockReset();
    inertia.pageProps = {};
});

describe('crane check on a replacement', () => {
    it('asks for the replacement and saves nothing without the tick', () => {
        open();
        replace('Ramon Tower');

        expect(inertia.routerPost).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Tick the crane check for Ramon Tower before saving.',
        );
        expect(screen.getByRole('checkbox', { name: LABEL })).toHaveFocus();
    });

    it('sends the tick with the version', () => {
        open();
        fireEvent.click(screen.getByLabelText(/Select Ramon Tower/));
        fireEvent.click(screen.getByRole('checkbox', { name: LABEL }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Replace operator' }),
        );

        expect(inertia.routerPost.mock.calls[0][1]).toMatchObject({
            version: 3,
            crane_type_confirmations: [
                { user_id: 12, crane_type: 'mobile_cranes' },
            ],
        });
    });

    it('asks for the saved operator when the unit is swapped to another type', () => {
        open({
            target: {
                kind: 'asset',
                id: 90,
                name: 'CRN-05',
                type: 'mobile_crane',
            },
            personnelCandidates: [],
            assetCandidates: [
                {
                    ...unit(6, 'CRN-06'),
                    assignment_type: 'mobile_crane',
                    crane_type: 'tower_cranes',
                },
            ],
        });
        fireEvent.click(screen.getByRole('radio', { name: /CRN-06/ }));

        expect(
            screen.getByRole('checkbox', { name: LABEL }),
        ).toHaveAccessibleDescription(
            /Old Operator's certificate names a mobile crane; this job is for a tower crane/,
        );
    });

    it('opens the tick the server asks for, and clears it on a stale version', () => {
        const unstated = person(13, 'Nina Note', {
            crane_certificate: { status: 'not_stated', types: [], names: [] },
        });
        const refuse = (errors: Record<string, string>) =>
            inertia.routerPost.mockImplementation(
                (_url: string, _data: unknown, options: PostOptions) => {
                    options.onError?.(errors);
                    options.onFinish?.();
                },
            );
        refuse({
            'crane_type_confirmations.13.mobile_cranes':
                'No crane operator on this job has a certificate that names a mobile crane. Tick that you checked Nina Note may operate it.',
        });
        open({ personnelCandidates: [unstated] });
        replace('Nina Note');

        const box = screen.getByRole('checkbox', { name: LABEL });
        expect(box).toHaveFocus();
        expect(
            screen.queryByText(/Reassignment could not be saved/),
        ).not.toBeInTheDocument();

        fireEvent.click(box);
        refuse({ version: 'Changed.' });
        fireEvent.click(
            screen.getByRole('button', { name: 'Replace operator' }),
        );

        expect(screen.queryByRole('checkbox', { name: LABEL })).toBeNull();
        expect(screen.getByRole('alert')).toHaveTextContent('Changed.');
    });
});
