import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AssignWorkspace,
    assignTabFromUrl,
    operatorSearchFromUrl,
} from '@/components/workspace/assign/assign-workspace';

const replace = vi.fn();
let currentPageUrl = '/?view=assign';

vi.mock('@inertiajs/react', () => ({
    Link: ({ children, href, ...props }: ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    router: { replace: (...args: unknown[]) => replace(...args) },
    usePage: () => ({ url: currentPageUrl, props: {} }),
}));

vi.mock('@/components/workspace/dispatch-desk/dispatch-resources', () => ({
    DispatchResources: ({
        fullPage,
        initialQuery,
    }: {
        fullPage?: boolean;
        initialQuery?: string;
    }) => (
        <div
            data-testid="people-and-assets"
            data-initial-query={initialQuery ?? ''}
        >
            {fullPage ? 'full page' : 'panel'}
        </div>
    ),
}));

vi.mock('@/components/workspace/project-planning-workspace', () => ({
    ResourceCoverageWorkspace: () => <div data-testid="coverage-plans" />,
}));

describe('Assign', () => {
    beforeEach(() => {
        replace.mockClear();
        currentPageUrl = '/?view=assign';
        window.history.replaceState({}, '', '/?view=assign');
    });

    it('reads the tab from the URL, Operators by default', () => {
        expect(assignTabFromUrl('/?view=assign')).toBe('people');
        expect(assignTabFromUrl('/?view=assign&assign_tab=coverage')).toBe(
            'coverage',
        );
        expect(assignTabFromUrl('/?view=assign&assign_tab=hours')).toBe(
            'hours',
        );
        expect(assignTabFromUrl('/?view=assign&assign_tab=other')).toBe(
            'people',
        );
        expect(
            operatorSearchFromUrl('/?view=assign&operator_search=Rico'),
        ).toBe('Rico');
    });

    it('opens on Operators as a full page with Fleet availability link and switches to Coverage plans', () => {
        render(
            <AssignWorkspace
                users={[]}
                assets={[]}
                jobs={[]}
                planning={null}
                refreshing={false}
            />,
        );

        expect(screen.getByRole('tab', { name: 'Operators' })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(screen.getByTestId('people-and-assets')).toHaveTextContent(
            'full page',
        );
        expect(
            screen.getByRole('link', { name: /Fleet availability/i }),
        ).toHaveAttribute('href', '/?view=assets');

        fireEvent.click(screen.getByRole('tab', { name: 'Coverage plans' }));

        expect(screen.getByTestId('coverage-plans')).toBeInTheDocument();
        expect(replace).toHaveBeenCalledWith(
            expect.objectContaining({
                url: '/?view=assign&assign_tab=coverage',
            }),
        );
    });

    it('holds a new coverage plan request until the plans have loaded', () => {
        const opened = vi.fn();
        window.addEventListener('core2:coverage-open-create', opened);
        const props = { users: [], assets: [], jobs: [], refreshing: false };

        try {
            const { rerender } = render(
                <AssignWorkspace {...props} planning={null} />,
            );
            fireEvent(window, new CustomEvent('core2:assign-new-coverage'));
            expect(opened).not.toHaveBeenCalled();

            rerender(
                <AssignWorkspace
                    {...props}
                    planning={
                        {
                            projects: [],
                            total: 0,
                            can_edit: true,
                        } as unknown as ComponentProps<
                            typeof AssignWorkspace
                        >['planning']
                    }
                />,
            );
            expect(opened).toHaveBeenCalledOnce();
        } finally {
            window.removeEventListener('core2:coverage-open-create', opened);
        }
    });

    it('syncs active tab and operator_search when Inertia page URL updates', () => {
        currentPageUrl = '/?view=assign&operator_search=Rico';
        const { rerender } = render(
            <AssignWorkspace
                users={[]}
                assets={[]}
                jobs={[]}
                planning={null}
                refreshing={false}
            />,
        );

        expect(screen.getByTestId('people-and-assets')).toHaveAttribute(
            'data-initial-query',
            'Rico',
        );

        currentPageUrl = '/?view=assign&assign_tab=coverage';
        rerender(
            <AssignWorkspace
                users={[]}
                assets={[]}
                jobs={[]}
                planning={null}
                refreshing={false}
            />,
        );

        expect(screen.getByTestId('coverage-plans')).toBeInTheDocument();
        expect(
            screen.getByRole('tab', { name: 'Coverage plans' }),
        ).toHaveAttribute('aria-selected', 'true');
    });

    it('counts every operator the server lists', () => {
        const listed = [1, 2].map((id) => ({
            id,
            name: `Operator ${id}`,
            role: 'crane_operator',
            role_label: 'Operator',
            is_active: true,
            suspended_at: null,
            availability_status: null,
            has_credentials: false,
            readiness: {
                state: 'blocked' as const,
                reason: 'No operator certification or driver licence recorded',
                roles: [],
            },
        }));

        render(
            <AssignWorkspace
                users={listed}
                assets={[]}
                jobs={[]}
                planning={null}
                refreshing={false}
            />,
        );

        expect(
            screen.getByRole('tab', { name: /Operators/ }),
        ).toHaveTextContent('2');
    });
});
