import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationCenterPopover } from '@/components/workspace/notification-center-popover';
import { NotificationsSurface } from '@/components/workspace/notifications-workspace-section';
import type { NotificationViewModel } from '@/types/workspace';

function makeNotification(
    id: string,
    overrides: Partial<NotificationViewModel> = {},
): NotificationViewModel {
    return {
        id,
        type: 'dispatch.assigned',
        status: 'unread',
        data: {
            event: 'dispatch.assigned',
            message: `Update for ${id}`,
        },
        read_at: null,
        created_at: null,
        dispatch_job: {
            id: 1,
            reference: 'DSP-101',
            title: 'Site delivery',
        },
        ...overrides,
    };
}

describe('NotificationCenterPopover', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows the unread bell indicator on load from unreadCount before notifications hydrate', () => {
        render(
            <NotificationCenterPopover
                notifications={[]}
                unreadCount={4}
                onViewAll={vi.fn()}
            />,
        );

        const trigger = screen.getByRole('button', {
            name: 'Notifications, 4 unread',
        });

        expect(trigger).toBeInTheDocument();
        expect(trigger).toHaveTextContent('4');
    });

    it('renders an accessible loading state while notifications are fetched instead of an empty flash', async () => {
        let resolveFetch: (() => void) | undefined;
        const onOpen = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    resolveFetch = resolve;
                }),
        );

        render(
            <NotificationCenterPopover
                notifications={[]}
                unreadCount={2}
                onOpen={onOpen}
                onViewAll={vi.fn()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Notifications, 2 unread' }),
        );

        const status = screen.getByRole('status');
        expect(status).toHaveAttribute('aria-busy', 'true');
        expect(status).toHaveTextContent('Loading notifications…');
        expect(
            screen.queryByText('You are all caught up.'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('No notifications yet'),
        ).not.toBeInTheDocument();

        await act(async () => {
            resolveFetch?.();
        });

        await waitFor(() => {
            expect(screen.queryByRole('status')).not.toBeInTheDocument();
        });
    });

    it('shows empty state once loading finishes with zero notifications', () => {
        const { rerender } = render(
            <NotificationCenterPopover
                notifications={[]}
                unreadCount={0}
                loading={true}
                onViewAll={vi.fn()}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
        expect(screen.getByRole('status')).toHaveTextContent(
            'Loading notifications…',
        );
        expect(
            screen.queryByText('No notifications yet'),
        ).not.toBeInTheDocument();

        rerender(
            <NotificationCenterPopover
                notifications={[]}
                unreadCount={0}
                loading={false}
                onViewAll={vi.fn()}
            />,
        );

        expect(screen.getByText('You are all caught up.')).toBeInTheDocument();
        expect(screen.getByText('No notifications yet')).toBeInTheDocument();
    });

    it('avoids double-subtracting unreadCount when server props update after marking read', () => {
        const items = [makeNotification('n-1'), makeNotification('n-2')];
        const postMock = vi.mocked(router.post);

        const { rerender } = render(
            <NotificationCenterPopover
                notifications={items}
                unreadCount={2}
                onViewAll={vi.fn()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Notifications, 2 unread' }),
        );
        fireEvent.click(
            screen.getAllByRole('button', { name: 'Mark read' })[0],
        );

        expect(
            screen.getByRole('button', { name: 'Notifications, 1 unread' }),
        ).toBeInTheDocument();

        const options = postMock.mock.calls[0]?.[2] as
            { onSuccess?: () => void } | undefined;

        act(() => {
            options?.onSuccess?.();
        });

        rerender(
            <NotificationCenterPopover
                notifications={items}
                unreadCount={1}
                onViewAll={vi.fn()}
            />,
        );

        expect(
            screen.getByRole('button', { name: 'Notifications, 1 unread' }),
        ).toBeInTheDocument();
    });
});

describe('NotificationsSurface search accessibility', () => {
    it('labels the search input, keeps focus-visible styles, and sizes the clear button accessibly', () => {
        render(
            <NotificationsSurface
                notifications={[makeNotification('n-1')]}
                unreadCount={1}
            />,
        );

        const searchInput = screen.getByLabelText('Search notifications');
        expect(searchInput).toBeInTheDocument();
        expect(searchInput.className).toContain('focus-visible:ring-2');
        expect(searchInput.className).not.toContain('focus:outline-none');

        expect(
            screen.queryByRole('button', { name: 'Clear search' }),
        ).not.toBeInTheDocument();

        fireEvent.change(searchInput, { target: { value: 'DSP-101' } });

        const clearButton = screen.getByRole('button', {
            name: 'Clear search',
        });
        expect(clearButton).toBeInTheDocument();
        expect(clearButton.className).toContain('h-11');
        expect(clearButton.className).toContain('w-11');
        expect(clearButton.className).toContain('focus-visible:ring-2');

        fireEvent.click(clearButton);
        expect(searchInput).toHaveValue('');
    });

    it('uses neutral non-gold tokens for unread bell count and notification category chips', () => {
        render(
            <>
                <NotificationCenterPopover
                    notifications={[]}
                    unreadCount={4}
                    onViewAll={vi.fn()}
                />
                <NotificationsSurface
                    notifications={[makeNotification('n-1')]}
                    unreadCount={1}
                />
            </>,
        );

        const trigger = screen.getByRole('button', {
            name: 'Notifications, 4 unread',
        });
        expect(trigger.innerHTML).not.toContain('bg-brand');

        for (const chipName of [
            /^All$/,
            /^Dispatch$/,
            /^Safety$/,
            /^Fuel$/,
            /^System$/,
            /^Unread \(\d+\)$/,
        ]) {
            const chip = screen.getByRole('button', { name: chipName });
            expect(chip.className).not.toMatch(/\bbg-brand/);
        }
    });

    it('uses solid SOS crimson for SOS View incident actions and sentence-case group headings', () => {
        render(
            <NotificationsSurface
                notifications={[
                    makeNotification('n-sos', {
                        type: 'sos.raised',
                        data: {
                            event: 'sos.raised',
                            message: 'SOS raised on DEF-CRN-5002',
                        },
                        created_at: '2026-11-09T13:28:00Z',
                    }),
                ]}
                unreadCount={1}
            />,
        );

        const viewIncident = screen.getByRole('button', {
            name: 'View incident',
        });
        expect(viewIncident).toHaveClass('bg-danger-solid');
        expect(viewIncident).not.toHaveClass('bg-brand');

        const heading = screen.getByRole('heading', { level: 2 });
        expect(heading.textContent).toMatch(/Safety$/);
        expect(heading.className).not.toContain('uppercase');
    });
});
