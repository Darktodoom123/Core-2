import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AssignWorkspace,
    assignTabFromUrl,
} from '@/components/workspace/assign/assign-workspace';

const replace = vi.fn();

vi.mock('@inertiajs/react', () => ({
    router: { replace: (...args: unknown[]) => replace(...args) },
    usePage: () => ({ url: '/?view=assign', props: {} }),
}));

vi.mock('@/components/workspace/dispatch-desk/dispatch-resources', () => ({
    DispatchResources: ({ fullPage }: { fullPage?: boolean }) => (
        <div data-testid="people-and-assets">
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
        window.history.replaceState({}, '', '/?view=assign');
    });

    it('reads the tab from the URL, People & assets by default', () => {
        expect(assignTabFromUrl('/?view=assign')).toBe('people');
        expect(assignTabFromUrl('/?view=assign&assign_tab=coverage')).toBe(
            'coverage',
        );
        expect(assignTabFromUrl('/?view=assign&assign_tab=other')).toBe(
            'people',
        );
    });

    it('opens on Operators as a full page, then switches to Equipment and Coverage plans', () => {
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

        fireEvent.click(screen.getByRole('tab', { name: 'Equipment' }));
        expect(screen.getByRole('tab', { name: 'Equipment' })).toHaveAttribute(
            'aria-selected',
            'true',
        );

        fireEvent.click(screen.getByRole('tab', { name: 'Coverage plans' }));

        expect(screen.getByTestId('coverage-plans')).toBeInTheDocument();
        expect(replace).toHaveBeenCalledWith(
            expect.objectContaining({
                url: '/?view=assign&assign_tab=coverage',
            }),
        );
    });
});
