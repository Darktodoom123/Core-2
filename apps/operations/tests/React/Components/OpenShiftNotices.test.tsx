import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenShiftNotices } from '@/components/workspace/open-shift-notices';
import { discardDrafts } from '@/hooks/use-kept-draft';

const page = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
vi.mock('@inertiajs/react', () => ({
    usePage: () => page,
    Link: ({ href, children, ...props }: React.ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}));

const shift = {
    user_id: 9,
    name: 'Old Operator',
    hours_url: '/?view=reports&report_tab=hours',
    can_close: true,
};

const flash = (notice: object) => ({
    auth: { user: { id: 1 } },
    flash: { open_shifts: [notice] },
});

beforeEach(() => {
    discardDrafts('');
    page.props = flash(shift);
});

/** The live region: it has no role, so it never poses as a page status. */
const announced = () => document.querySelector('[aria-live="polite"]');

describe('open shift notice after a reassignment', () => {
    it('is announced, names the person and links to Hours', () => {
        render(<OpenShiftNotices />);

        expect(announced()).toHaveTextContent(
            "Old Operator's shift is still open. They end it in the app, or you can close it in Hours.",
        );
        expect(
            screen.getByRole('link', { name: /Open Hours/ }),
        ).toHaveAttribute('href', shift.hours_url);
    });

    it('offers only what this user may do', () => {
        page.props = flash({ ...shift, hours_url: null, can_close: false });
        render(<OpenShiftNotices />);

        expect(announced()).toHaveTextContent(
            "Old Operator's shift is still open. They end it in the app.",
        );
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('stays through other pages and reloads until dismissed, and does not return', () => {
        const flashed = page.props;
        const view = render(<OpenShiftNotices />);

        // Another page without the flash keeps it on screen.
        page.props = { auth: { user: { id: 1 } }, flash: {} };
        view.unmount();
        const next = render(<OpenShiftNotices />);
        expect(announced()).toHaveTextContent('Old Operator');

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Dismiss the open shift notice for Old Operator',
            }),
        );
        // A background partial reload hands back the same flash.
        page.props = flashed;
        next.rerender(<OpenShiftNotices />);

        expect(announced()).toBeEmptyDOMElement();
    });
});
