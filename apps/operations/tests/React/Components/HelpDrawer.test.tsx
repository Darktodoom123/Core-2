import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HelpDrawer } from '@/components/workspace/help-drawer';

const TITLE = 'How dispatches progress';

describe('HelpDrawer', () => {
    it('explains how dispatches progress on the Dispatch page only', () => {
        const props = { open: true, onClose: vi.fn(), pageTitle: 'Dispatch' };
        const { rerender } = render(
            <HelpDrawer {...props} section="dispatch" />,
        );

        const heading = screen.getByRole('heading', { name: TITLE });
        expect(
            within(heading.parentElement!).getAllByRole('listitem').length,
        ).toBeGreaterThan(2);

        rerender(<HelpDrawer {...props} section="fuel" />);
        expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    });
});
