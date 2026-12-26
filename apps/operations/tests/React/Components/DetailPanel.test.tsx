import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Badge } from '@/components/ui/badge';
import {
    DetailLayoutContainer,
    DetailPanel,
} from '@/components/ui/detail-panel';

describe('DetailPanel', () => {
    it('renders DS4 docked header, action bar with locked reason, readiness, tabs, and audit footer', () => {
        const onPrimary = vi.fn();
        const headingRef = createRef<HTMLHeadingElement>();

        render(
            <DetailPanel
                mode="docked"
                referenceId="DSP-2026-0103"
                status={<Badge variant="info">Scheduled</Badge>}
                title="Crane lift at Ayala North"
                subtitle="CRN-101 · Rodel Santos"
                headingRef={headingRef}
                onClose={vi.fn()}
                primaryAction={{
                    label: 'Activate',
                    onClick: onPrimary,
                    locked: true,
                    lockedReason: 'Pass workshop inspection first.',
                }}
                secondaryActions={[
                    {
                        id: 'assign',
                        label: 'Assign crew',
                        onClick: vi.fn(),
                    },
                ]}
                readiness={<div>Workshop inspection missing</div>}
                tabs={[
                    {
                        id: 'summary',
                        label: 'Summary',
                        content: <p>Summary body</p>,
                    },
                    {
                        id: 'permits',
                        label: 'Permits',
                        count: 2,
                        content: <p>Permits body</p>,
                    },
                ]}
                auditFooter="Created by Alex Reyes · 10 Nov 2026"
            />,
        );

        const region = screen.getByRole('region', {
            name: 'Crane lift at Ayala North',
        });
        expect(region).toHaveAttribute('data-detail-mode', 'docked');
        expect(region.className).toContain('detail-panel-docked');
        expect(headingRef.current).toHaveTextContent(
            'Crane lift at Ayala North',
        );

        const activateBtn = screen.getByRole('button', { name: 'Activate' });
        expect(activateBtn).toHaveAttribute('aria-disabled', 'true');
        expect(
            screen.getByText('Pass workshop inspection first.'),
        ).toBeInTheDocument();
        fireEvent.click(activateBtn);
        expect(onPrimary).not.toHaveBeenCalled();

        // Tab keyboard switching and forced-colors border marker
        const tablist = screen.getByRole('tablist');
        expect(tablist.className).toContain('flex-nowrap');

        const summaryTab = screen.getByRole('tab', { name: 'Summary' });
        const permitsTab = screen.getByRole('tab', { name: /Permits/ });
        expect(summaryTab).toHaveAttribute('aria-selected', 'true');
        expect(summaryTab.className).toContain('after:border-brand');

        fireEvent.keyDown(summaryTab, { key: 'ArrowRight' });
        expect(permitsTab).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByText('Permits body')).toBeInTheDocument();
        expect(
            screen.getByText('Created by Alex Reyes · 10 Nov 2026'),
        ).toBeInTheDocument();
    });

    it('supports More menu Break-glass divider, arrow navigation, and Esc focus return', () => {
        const onForceAbort = vi.fn();

        render(
            <DetailPanel
                mode="docked"
                title="Dispatch DSP-2026-0105"
                moreActions={[
                    {
                        id: 'duplicate',
                        label: 'Duplicate draft',
                        onClick: vi.fn(),
                    },
                    {
                        id: 'abort',
                        label: 'Force-abort dispatch',
                        section: 'break-glass',
                        onClick: onForceAbort,
                    },
                ]}
            />,
        );

        const moreButton = screen.getByRole('button', { name: 'More actions' });
        expect(moreButton.className).toContain('h-9');
        expect(moreButton.className).toContain('w-9');
        expect(
            moreButton.closest('[data-detail-action-bar="true"]')?.className,
        ).toContain('flex-wrap');
        expect(
            moreButton.closest('[data-detail-action-bar="true"]')?.className,
        ).toContain('gap-2');
        fireEvent.keyDown(moreButton, { key: 'ArrowDown' });

        const menu = screen.getByRole('menu', { name: 'More actions' });
        expect(menu).toHaveClass('z-(--z-drawer)');
        expect(menu.querySelector('hr')).not.toBeNull();
        const breakGlassHeading = screen.getByText('Break-glass');
        expect(breakGlassHeading).toBeInTheDocument();
        expect(breakGlassHeading).toHaveClass('text-danger');
        expect(breakGlassHeading).not.toHaveClass('uppercase');

        const items = screen.getAllByRole('menuitem');
        fireEvent.keyDown(menu, { key: 'ArrowDown' });
        expect(items[1]).toHaveFocus();

        fireEvent.keyDown(menu, { key: 'Escape' });
        expect(screen.queryByRole('menu')).toBeNull();
        expect(moreButton).toHaveFocus();

        // Open by click and activate Break-glass item
        fireEvent.click(moreButton);
        fireEvent.click(
            screen.getByRole('menuitem', { name: 'Force-abort dispatch' }),
        );
        expect(onForceAbort).toHaveBeenCalledTimes(1);
    });

    it('closes a More menu whose items are all locked with Escape', () => {
        render(
            <DetailPanel
                mode="docked"
                title="Dispatch DSP-2026-0106"
                moreActions={[
                    {
                        id: 'abort',
                        label: 'Force-abort dispatch',
                        onClick: vi.fn(),
                        disabled: true,
                    },
                ]}
            />,
        );

        const moreButton = screen.getByRole('button', { name: 'More actions' });
        fireEvent.click(moreButton);
        const menu = screen.getByRole('menu', { name: 'More actions' });
        expect(menu.contains(document.activeElement)).toBe(true);

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        expect(screen.queryByRole('menu')).toBeNull();
        expect(moreButton).toHaveFocus();
    });

    it('keeps locked reasons readable for buttons when a note is shown', () => {
        render(
            <DetailPanel
                mode="docked"
                title="Dispatch DSP-2026-0107"
                actionNote="Waiting for the inspection."
                primaryAction={{ label: 'Activate', onClick: vi.fn() }}
                secondaryActions={[
                    {
                        id: 'assign',
                        label: 'Assign crew',
                        onClick: vi.fn(),
                        locked: true,
                        lockedReason: 'Plan the resources first.',
                    },
                ]}
            />,
        );

        expect(
            screen.getByRole('button', { name: 'Assign crew' }),
        ).toHaveAccessibleDescription('Plan the resources first.');
    });

    it('renders loading, empty, error with Retry, and dirty states', () => {
        const onRetry = vi.fn();

        const { rerender } = render(
            <DetailPanel mode="docked" title="Asset" state="loading" />,
        );
        expect(screen.getByRole('status')).toHaveTextContent(
            'Loading details…',
        );

        rerender(
            <DetailPanel
                mode="docked"
                title="Asset"
                state="empty"
                emptyTitle="No asset selected"
            />,
        );
        expect(screen.getByText('No asset selected')).toBeInTheDocument();

        rerender(
            <DetailPanel
                mode="docked"
                title="Asset"
                state="error"
                errorMessage="Network timeout."
                onRetry={onRetry}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(onRetry).toHaveBeenCalledTimes(1);

        rerender(<DetailPanel mode="docked" title="Asset" state="dirty" />);
        expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    });

    it('renders overlay mode as a modal drawer below the SOS strip that traps focus and closes on Escape', () => {
        const onClose = vi.fn();

        render(
            <div>
                <aside id="sos-alert-strip">SOS Strip</aside>
                <aside id="workspace-navigation">Sidebar</aside>
                <main id="workspace-content" tabIndex={-1}>
                    <button type="button">Row trigger</button>
                </main>
                <DetailPanel mode="overlay" title="CRN-102" onClose={onClose}>
                    <button type="button">Inside action</button>
                </DetailPanel>
            </div>,
        );

        const drawer = screen.getByRole('dialog', { name: 'CRN-102' });
        expect(drawer).toHaveAttribute('aria-modal', 'true');
        expect(drawer.parentElement?.className).toContain(
            'top-[var(--sos-strip-offset,var(--sos-strip-h,0px))]',
        );

        // Page and sidebar go inert; the SOS strip never does.
        expect(document.getElementById('workspace-content')).toHaveAttribute(
            'inert',
        );
        expect(document.getElementById('workspace-navigation')).toHaveAttribute(
            'inert',
        );
        expect(document.getElementById('sos-alert-strip')).not.toHaveAttribute(
            'inert',
        );

        // Focus lands on the drawer heading.
        expect(screen.getByRole('heading', { name: 'CRN-102' })).toHaveFocus();

        // Tab from the last control wraps back to the first focusable item in
        // the drawer (Go to active SOS when an SOS strip is active, then Close).
        const sosSkipLink = within(drawer).getByRole('link', {
            name: 'Go to active SOS',
        });
        const insideAction = screen.getByRole('button', {
            name: 'Inside action',
        });
        insideAction.focus();
        fireEvent.keyDown(window, { key: 'Tab' });
        expect(sosSkipLink).toHaveFocus();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('lifts inert and returns focus to the trigger when the overlay closes', async () => {
        function Harness() {
            const [open, setOpen] = useState(false);

            return (
                <div>
                    <main id="workspace-content" tabIndex={-1}>
                        <button type="button" onClick={() => setOpen(true)}>
                            Open record
                        </button>
                    </main>
                    <DetailPanel
                        open={open}
                        mode="overlay"
                        title="CRN-103"
                        onClose={() => setOpen(false)}
                    />
                </div>
            );
        }

        render(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Open record' });
        trigger.focus();
        fireEvent.click(trigger);
        expect(
            screen.getByRole('dialog', { name: 'CRN-103' }),
        ).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'Escape' });

        expect(screen.queryByRole('dialog', { name: 'CRN-103' })).toBeNull();
        expect(
            document.getElementById('workspace-content'),
        ).not.toHaveAttribute('inert');
        await waitFor(() => expect(trigger).toHaveFocus());
    });

    it('renders sheet mode as a full-width modal drawer', () => {
        render(<DetailPanel mode="sheet" title="CRN-104" onClose={vi.fn()} />);

        const drawer = screen.getByRole('dialog', { name: 'CRN-104' });
        expect(drawer.className).toContain('w-full');
    });

    it('allocates the 25rem docked column in DetailLayoutContainer only when detail is present', () => {
        const { container, rerender } = render(
            <DetailLayoutContainer hasDetail={false}>
                <div>List content</div>
            </DetailLayoutContainer>,
        );

        expect(container.firstElementChild?.className).not.toContain(
            '@[64rem]:grid-cols-[minmax(0,1fr)_25rem]',
        );

        rerender(
            <DetailLayoutContainer hasDetail>
                <div>List content</div>
                <div>Detail content</div>
            </DetailLayoutContainer>,
        );

        expect(container.firstElementChild?.className).toContain(
            '@[64rem]:grid-cols-[minmax(0,1fr)_25rem]',
        );

        rerender(
            <DetailLayoutContainer>
                <div>List content</div>
            </DetailLayoutContainer>,
        );

        expect(container.firstElementChild?.className).toContain(
            "has-[>[data-detail-mode='docked']]:@[64rem]:grid-cols-[minmax(0,1fr)_25rem]",
        );
    });
});
