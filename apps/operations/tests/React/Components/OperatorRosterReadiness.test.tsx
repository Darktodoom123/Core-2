import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DispatchResources } from '@/components/workspace/dispatch-desk/dispatch-resources';
import { localDateKey } from '@/lib/date-utils';
import type {
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    Link: ({ children, href, ...props }: ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    router: { replace: vi.fn() },
    usePage: () => ({ url: '/?view=assign', props: {} }),
}));

type Readiness = DispatchResourceUserViewModel['readiness'];

function operator(
    id: number,
    name: string,
    state: Readiness['state'],
    reason: string | null,
    availability: string | null = 'available',
): DispatchResourceUserViewModel {
    return {
        id,
        name,
        role: 'crane_operator',
        role_label: 'Operator',
        is_active: true,
        suspended_at: null,
        availability_status: availability,
        has_credentials: false,
        credential_summaries: [],
        readiness: {
            state,
            reason,
            roles: [
                {
                    type: 'crane_operator',
                    label: 'Crane operator',
                    eligible: state === 'ready' || state === 'check',
                    reason: state === 'blocked' ? reason : null,
                },
                {
                    type: 'driver',
                    label: 'Driver',
                    eligible: false,
                    reason: 'No driver licence recorded',
                },
            ],
        },
    };
}

const overlapping = [1, 2].map(
    (id) =>
        ({
            id,
            reference: `DSP-${id}`,
            title: 'Lift',
            site: 'Pasig',
            status: { value: 'scheduled', label: 'Scheduled' },
            scheduled_start: new Date(2026, 11, 1, 8).toISOString(),
            scheduled_end: new Date(2026, 11, 1, 12).toISOString(),
            personnel_assignments: [{ id, user_id: 5 }],
            asset_assignments: [],
        }) as unknown as DispatchJobViewModel,
);

function renderRoster() {
    render(
        <DispatchResources
            users={[
                operator(1, 'Ready Person', 'ready', null),
                operator(
                    2,
                    'Unrecorded Person',
                    'check',
                    'Availability not recorded',
                    null,
                ),
                operator(
                    3,
                    'Leave Person',
                    'unavailable',
                    'On leave',
                    'on_leave',
                ),
                operator(
                    4,
                    'Uncertified Person',
                    'blocked',
                    'No operator certification or driver licence recorded',
                ),
                operator(5, 'Double Booked', 'ready', null),
            ]}
            assets={[]}
            jobs={overlapping}
            initialDate="2026-12-01"
            returnTo="/?view=assign"
            refreshing={false}
            fullPage
        />,
    );

    return within(screen.getByRole('region', { name: 'Resource results' }));
}

describe('Operator roster readiness', () => {
    it('groups by the server state and never calls an overlap ready', () => {
        const rows = renderRoster()
            .getAllByRole('row')
            .slice(1)
            .map((row) => row.textContent ?? '');

        expect(rows).toHaveLength(9);
        expect(rows[0]).toBe('Needs attention2');
        expect(rows[1]).toContain('Uncertified Person');
        expect(rows[1]).toContain(
            'No operator certification or driver licence recorded',
        );
        expect(rows[2]).toContain('Double Booked');
        expect(rows[2]).toContain('Overlap');
        expect(rows[3]).toBe('On leave or unavailable1');
        expect(rows[4]).toContain('Leave Person');
        expect(rows[5]).toBe('Ready to assign1');
        expect(rows[6]).toContain('Ready Person');
        expect(rows[7]).toBe('Check availability first1');
        expect(rows[8]).toContain('Unrecorded Person');
        expect(rows[8]).toContain('Not recorded');
        expect(rows[8]).not.toContain('Ready');
    });

    it('asks to check a ready person who is out on a job right now', () => {
        const now = Date.now();
        render(
            <DispatchResources
                users={[operator(5, 'Leo Manalo', 'ready', null)]}
                assets={[]}
                jobs={[
                    {
                        ...overlapping[0],
                        reference: 'DSP-77',
                        status: { value: 'en_route', label: 'En route' },
                        scheduled_start: new Date(
                            now - 3_600_000,
                        ).toISOString(),
                        scheduled_end: new Date(now + 3_600_000).toISOString(),
                    } as unknown as DispatchJobViewModel,
                ]}
                initialDate={localDateKey(new Date(now))}
                returnTo="/?view=assign"
                refreshing={false}
                fullPage
            />,
        );

        const results = within(
            screen.getByRole('region', { name: 'Resource results' }),
        );
        expect(
            results.getByText('Check availability first'),
        ).toBeInTheDocument();
        expect(results.getByText('On a job now')).toBeInTheDocument();
        expect(results.queryByText('Ready')).not.toBeInTheDocument();
    });

    it('counts match the groups and Free all day lists only ready people without jobs', () => {
        const region = renderRoster();

        expect(
            screen.getByRole('button', {
                name: "Can't be assigned or double-booked (3)",
            }),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Free all day (1)' }),
        );

        expect(region.getByText('Ready Person')).toBeInTheDocument();
        expect(region.queryByText('Unrecorded Person')).not.toBeInTheDocument();
        expect(region.queryByText('Double Booked')).not.toBeInTheDocument();
    });

    it('shows the reason and no ready claim for a blocked person in the inspector', () => {
        const region = renderRoster();
        fireEvent.click(
            region.getByRole('button', { name: /Uncertified Person/ }),
        );
        const inspector = within(
            screen.getByRole('complementary', {
                name: 'Uncertified Person details',
            }),
        );

        expect(inspector.getByText('Blocked')).toBeInTheDocument();
        expect(
            inspector.getByText(
                'No operator certification or driver licence recorded',
            ),
        ).toBeInTheDocument();
        expect(inspector.queryByText(/Ready/)).not.toBeInTheDocument();
    });

    it('names what a ready person can be assigned as', () => {
        const region = renderRoster();
        fireEvent.click(region.getByRole('button', { name: /Ready Person/ }));
        const inspector = within(
            screen.getByRole('complementary', { name: 'Ready Person details' }),
        );

        expect(inspector.getByText('Ready to assign')).toBeInTheDocument();
        expect(
            inspector.getByText('Can be assigned as: Crane operator'),
        ).toBeInTheDocument();
    });
});
