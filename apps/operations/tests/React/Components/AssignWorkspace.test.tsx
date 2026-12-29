import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AssignWorkspace,
    assignTabFromUrl,
} from '@/components/workspace/assign/assign-workspace';
import { operatorRow, rosterPage } from '../support/operator-roster';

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
    DispatchResources: ({ fullPage }: { fullPage?: boolean }) => (
        <div data-testid="equipment">{fullPage ? 'full page' : 'panel'}</div>
    ),
}));

vi.mock('@/components/workspace/assign/roster/operator-roster', () => ({
    OperatorRoster: ({ canViewReports }: { canViewReports: boolean }) => (
        <div data-testid="operator-roster">
            {canViewReports ? 'with reports' : 'no reports'}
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
        // Hours moved to Reports; the server redirects the old address.
        expect(assignTabFromUrl('/?view=assign&assign_tab=hours')).toBe(
            'people',
        );
        expect(assignTabFromUrl('/?view=assign&assign_tab=other')).toBe(
            'people',
        );
    });

    it('opens on Operators as a full page with Fleet availability link and switches to Coverage plans', () => {
        render(
            <AssignWorkspace
                operators={rosterPage([])}
                canViewReports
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
        expect(screen.getByTestId('operator-roster')).toHaveTextContent(
            'with reports',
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
        const props = {
            operators: rosterPage([]),
            canViewReports: true,
            assets: [],
            jobs: [],
            refreshing: false,
        };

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

    it('follows the tab when the page address changes', () => {
        const props = {
            operators: rosterPage([]),
            canViewReports: false,
            assets: [],
            jobs: [],
            refreshing: false,
        };
        const { rerender } = render(<AssignWorkspace {...props} />);
        expect(screen.getByTestId('operator-roster')).toHaveTextContent(
            'no reports',
        );

        currentPageUrl = '/?view=assign&assign_tab=coverage';
        rerender(<AssignWorkspace {...props} />);

        expect(screen.getByTestId('coverage-plans')).toBeInTheDocument();
        expect(
            screen.getByRole('tab', { name: 'Coverage plans' }),
        ).toHaveAttribute('aria-selected', 'true');

        currentPageUrl = '/?view=assign&assign_tab=equipment';
        rerender(<AssignWorkspace {...props} />);
        expect(screen.getByTestId('equipment')).toHaveTextContent('full page');
    });

    it('counts every operator on the server, whatever the list shows', () => {
        const props = {
            canViewReports: true,
            assets: [],
            jobs: [],
            refreshing: false,
        };
        const { rerender } = render(
            <AssignWorkspace
                {...props}
                operators={rosterPage([operatorRow(1, 'Operator 1')], {
                    total: 1,
                    state: 'ready',
                    roster_total: 22,
                })}
            />,
        );
        expect(
            screen.getByRole('tab', { name: /Operators/ }),
        ).toHaveTextContent('22');

        rerender(<AssignWorkspace {...props} operators={undefined} />);
        expect(
            screen.getByRole('tab', { name: /Operators/ }),
        ).toHaveTextContent(/^Operators$/);
    });
});
