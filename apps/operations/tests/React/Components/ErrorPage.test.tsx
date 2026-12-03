import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ErrorPage from '@/pages/error';
import type { WorkspaceNavigationItem } from '@/types/workspace';

describe('ErrorPage (Penpot Calm Light standalone & in-shell)', () => {
    it('renders standalone 404 card without header/footer bands, focuses h1, and copies Reference ID', async () => {
        const writeText = vi.fn(async () => undefined);
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        });

        const { container } = render(
            <ErrorPage status={404} requestId="req-404-abc" />,
        );

        const main = container.querySelector('main');
        expect(main).not.toBeNull();
        expect(main?.className).toContain('bg-canvas');
        expect(container.querySelector('header')).toBeNull();
        expect(container.querySelector('footer')).toBeNull();

        const heading = screen.getByRole('heading', {
            name: 'Page not found',
        });
        expect(heading).toHaveFocus();
        expect(
            container.querySelector('img[src*="/images/illustrations/"]'),
        ).toBeNull();

        expect(
            screen.getByText('Error 404'),
        ).not.toHaveClass('uppercase', 'tracking-wider');
        expect(
            screen.getByText(
                'Quote this ID if you contact a System Administrator.',
            ),
        ).toBeInTheDocument();
        expect(screen.getByText('req-404-abc')).toBeInTheDocument();
        expect(screen.getByText('req-404-abc').className).toContain(
            'break-all',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
        expect(writeText).toHaveBeenCalledWith('req-404-abc');
        await waitFor(() => {
            expect(screen.getByRole('status')).toHaveTextContent('Copied');
        });

        expect(
            screen.queryByText(/Call your dispatcher or site supervisor/i),
        ).toBeNull();
    });

    it('renders standalone 429 card with warning icon tile', () => {
        const { container } = render(<ErrorPage status={429} />);

        expect(
            screen.getByRole('heading', { name: 'Too many requests' }),
        ).toHaveFocus();
        expect(container.querySelector('.bg-warning-soft')).not.toBeNull();
    });

    it('renders 500 and 503 with status icon tile and static emergency line', () => {
        for (const status of [500, 503]) {
            const { container, unmount } = render(
                <ErrorPage status={status} />,
            );

            expect(
                container.querySelector('svg[aria-hidden="true"]'),
            ).not.toBeNull();
            expect(
                screen.getByText(
                    "Emergency? Call your dispatcher or site supervisor directly — this page can't show live SOS alerts.",
                ),
            ).toBeInTheDocument();

            unmount();
        }
    });

    it('renders 403 inside the workspace shell with danger icon tile and Reference ID', () => {
        const navigation: WorkspaceNavigationItem[] = [
            { id: 'overview', label: 'Today' },
        ];

        const { container } = render(
            <ErrorPage
                status={403}
                requestId="req-403-xyz"
                navigation={navigation}
            />,
        );

        expect(container.querySelector('#workspace-navigation')).not.toBeNull();
        expect(container.querySelector('.bg-danger-soft')).not.toBeNull();
        expect(screen.getByText('Error 403')).not.toHaveClass(
            'uppercase',
            'tracking-wider',
        );
        expect(screen.getByText('req-403-xyz')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Go to Today' }),
        ).toBeInTheDocument();
    });
});
