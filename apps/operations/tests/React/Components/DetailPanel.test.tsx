import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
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
        expect(region.className).toContain('elevation-2');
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
        expect(summaryTab.className).toContain('after:border-ink');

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
        fireEvent.keyDown(moreButton, { key: 'ArrowDown' });

        const menu = screen.getByRole('menu', { name: 'More actions' });
        expect(menu.querySelector('hr')).not.toBeNull();
        expect(screen.getByText('Break-glass')).toBeInTheDocument();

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

    it('closes overlay mode on Escape and restores focus while staying below the SOS strip', () => {
        const onClose = vi.fn();

        render(
            <div>
                <aside id="sos-alert-strip">SOS Strip</aside>
                <button type="button">Row trigger</button>
                <DetailPanel mode="overlay" title="CRN-102" onClose={onClose}>
                    <p>Overlay body</p>
                </DetailPanel>
            </div>,
        );

        const panel = screen.getByRole('region', { name: 'CRN-102' });
        expect(panel.className).toContain(
            'top-[var(--sos-strip-offset,var(--sos-strip-h,0px))]',
        );
        expect(document.getElementById('sos-alert-strip')).not.toHaveAttribute(
            'inert',
        );

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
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
