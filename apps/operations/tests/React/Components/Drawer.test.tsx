import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Drawer } from '@/components/ui/drawer';
import { Modal } from '@/components/ui/modal';

function Shell({ children }: { children: React.ReactNode }) {
    return (
        <div>
            <div id="sos-alert-strip">
                <button type="button">Open SOS</button>
            </div>
            <aside id="workspace-navigation">
                <a href="#records">Records</a>
            </aside>
            <main id="workspace-content" tabIndex={-1}>
                {children}
            </main>
        </div>
    );
}

function DrawerWithConfirm() {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);

    return (
        <Shell>
            <button type="button" onClick={() => setDrawerOpen(true)}>
                Open record
            </button>
            <Drawer
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                aria-label="Record details"
            >
                <button type="button" onClick={() => setConfirmOpen(true)}>
                    Restore record
                </button>
            </Drawer>
            {/* Rendered inside the inert page on purpose: Modal must escape it. */}
            <Modal
                open={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                title="Restore this record?"
                footer={
                    <button
                        type="button"
                        autoFocus
                        onClick={() => setConfirmOpen(false)}
                    >
                        Cancel
                    </button>
                }
            >
                <p>Restoring returns it to active work.</p>
            </Modal>
        </Shell>
    );
}

describe('Drawer', () => {
    it('is a named modal dialog rendered outside the page, with the page inert and SOS reachable', () => {
        render(
            <Shell>
                <Drawer open onClose={vi.fn()} aria-label="Record details">
                    <button type="button">Inside</button>
                </Drawer>
            </Shell>,
        );

        const drawer = screen.getByRole('dialog', { name: 'Record details' });
        expect(drawer).toHaveAttribute('aria-modal', 'true');
        expect(
            document.getElementById('workspace-content')?.contains(drawer),
        ).toBe(false);
        expect(document.getElementById('workspace-content')).toHaveAttribute(
            'inert',
        );
        expect(document.getElementById('workspace-navigation')).toHaveAttribute(
            'inert',
        );
        expect(document.getElementById('sos-alert-strip')).not.toHaveAttribute(
            'inert',
        );
        expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
    });

    it('uses the drawer width tokens and goes full width for phones', () => {
        const { rerender } = render(
            <Drawer open onClose={vi.fn()} aria-label="Details">
                <p>Body</p>
            </Drawer>,
        );
        expect(screen.getByRole('dialog').className).toContain(
            'w-[min(var(--drawer-w),100%)]',
        );

        rerender(
            <Drawer open onClose={vi.fn()} aria-label="Details" width="wide">
                <p>Body</p>
            </Drawer>,
        );
        expect(screen.getByRole('dialog').className).toContain(
            'w-[min(var(--drawer-w-wide),100%)]',
        );

        rerender(
            <Drawer open onClose={vi.fn()} aria-label="Details" width="full">
                <p>Body</p>
            </Drawer>,
        );
        expect(screen.getByRole('dialog').className).toContain('w-full');
    });

    it('closes from the scrim', () => {
        const onClose = vi.fn();
        render(
            <Drawer open onClose={onClose} aria-label="Details">
                <p>Body</p>
            </Drawer>,
        );

        const scrim = document.querySelector('[data-drawer-scrim]');
        expect(scrim).not.toBeNull();
        fireEvent.click(scrim as Element);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('lets Escape close only the confirm on top, then the drawer, returning focus each time', async () => {
        render(<DrawerWithConfirm />);

        const opener = screen.getByRole('button', { name: 'Open record' });
        opener.focus();
        fireEvent.click(opener);

        const restore = screen.getByRole('button', { name: 'Restore record' });
        restore.focus();
        fireEvent.click(restore);

        const confirm = screen.getByRole('dialog', {
            name: 'Restore this record?',
        });
        // The confirm is usable even though the page it was declared in is inert.
        expect(
            document.getElementById('workspace-content')?.contains(confirm),
        ).toBe(false);
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Cancel' }),
            ).toHaveFocus(),
        );

        fireEvent.keyDown(window, { key: 'Escape' });
        await waitFor(() =>
            expect(
                screen.queryByRole('dialog', { name: 'Restore this record?' }),
            ).toBeNull(),
        );
        expect(
            screen.getByRole('dialog', { name: 'Record details' }),
        ).toBeInTheDocument();
        await waitFor(() => expect(restore).toHaveFocus());

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            screen.queryByRole('dialog', { name: 'Record details' }),
        ).toBeNull();
        expect(
            document.getElementById('workspace-content'),
        ).not.toHaveAttribute('inert');
        await waitFor(() => expect(opener).toHaveFocus());
    });

    it('does not trap Tab inside the drawer while a confirm is open above it', () => {
        render(<DrawerWithConfirm />);

        fireEvent.click(screen.getByRole('button', { name: 'Open record' }));
        fireEvent.click(screen.getByRole('button', { name: 'Restore record' }));

        const cancel = screen.getByRole('button', { name: 'Cancel' });
        cancel.focus();
        fireEvent.keyDown(window, { key: 'Tab' });

        const confirm = screen.getByRole('dialog', {
            name: 'Restore this record?',
        });
        expect(confirm).toContainElement(document.activeElement as HTMLElement);
    });

    it('renders a Go to active SOS link inside Drawer when #sos-alert-strip is present', () => {
        render(
            <Shell>
                <Drawer open onClose={vi.fn()} aria-label="Details drawer">
                    <button type="button">Drawer action</button>
                </Drawer>
            </Shell>,
        );

        const skipLink = screen.getByRole('link', { name: 'Go to active SOS' });
        expect(skipLink).toHaveAttribute('href', '#sos-alert-strip');
        fireEvent.click(skipLink);
        expect(
            screen.getByRole('button', { name: 'Open SOS' }),
        ).toHaveFocus();
    });
});
