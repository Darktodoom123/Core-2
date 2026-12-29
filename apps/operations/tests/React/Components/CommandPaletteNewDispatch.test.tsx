import { router } from '@inertiajs/react';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import type { WorkspaceNavigationItem } from '@/types/workspace';

const signedIn = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({
        props: {
            auth: { user: null, permissions: signedIn.permissions },
            flash: {},
            errors: {},
        },
        url: '/operations',
        component: 'workspace',
        version: null,
    }),
    router: {
        visit: vi.fn(),
        reload: vi.fn(),
        on: vi.fn(() => () => undefined),
    },
    Link: ({
        children,
        href,
        ...props
    }: {
        children: React.ReactNode;
        href?: string;
        [key: string]: unknown;
    }) => React.createElement('a', { href, ...props }, children),
    Head: () => null,
}));

const navigation: WorkspaceNavigationItem[] = [
    { id: 'overview', key: 'overview', label: 'Today', group: null },
    { id: 'dispatch', key: 'dispatch', label: 'Dispatch', group: null },
];

function search(section: 'overview' | 'dispatch', text: string) {
    render(
        <LiveWorkspaceShell
            navigation={navigation}
            section={section}
            stale={false}
            refreshing={false}
            onNavigate={vi.fn()}
            onSectionChange={vi.fn()}
            onRefresh={vi.fn()}
            onRefreshNotifications={vi.fn()}
        >
            <p>Page</p>
        </LiveWorkspaceShell>,
    );
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const box = screen.getByRole('combobox', { name: 'Search or jump' });
    fireEvent.change(box, { target: { value: text } });

    return box;
}

describe('New dispatch from Ctrl+K', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('fetch', vi.fn());
        signedIn.permissions = ['dispatch.create'];
    });

    it('opens the booking form from any screen', () => {
        const box = search('overview', 'new dispatch');

        expect(
            screen.getByRole('option', { name: /New dispatch/ }),
        ).toHaveAttribute('aria-selected', 'true');
        fireEvent.keyDown(box, { key: 'Enter' });

        expect(router.visit).toHaveBeenCalledWith(
            '/?view=dispatch&dispatch_view=incoming&dispatch_intake=1&dispatch_intake_mode=manual',
        );
    });

    it('lets an open desk switch to the form itself', () => {
        const desk = vi.fn((event: Event) => event.preventDefault());
        window.addEventListener('core2:dispatch-create-direct', desk);

        fireEvent.keyDown(search('dispatch', 'new disp'), { key: 'Enter' });

        expect(desk).toHaveBeenCalledOnce();
        expect(router.visit).not.toHaveBeenCalled();
        window.removeEventListener('core2:dispatch-create-direct', desk);
    });

    it('is not offered to someone who may not create a dispatch', () => {
        signedIn.permissions = ['dispatch.view_all'];
        search('overview', 'new dispatch');

        expect(
            screen.queryByRole('option', { name: /New dispatch/ }),
        ).not.toBeInTheDocument();
    });
});
