import { render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import type { CanonicalStatusValue, StatusViewModel } from '@/types/workspace';

describe('CanonicalStatusBadge', () => {
    it('renders the Penpot gold soft pill on scheduled state', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'scheduled',
            label: 'Scheduled',
        };

        const { container } = render(<CanonicalStatusBadge status={status} />);
        expect(screen.getByText('Scheduled')).toBeInTheDocument();
        expect(container.firstChild).toHaveClass('text-brand-strong');
        expect(container.firstChild).toHaveClass('bg-brand-soft');
        expect(container.firstChild).toHaveAttribute(
            'data-status-pill',
            'true',
        );
    });

    it('renders v3 tones: cancelled is neutral grey, under maintenance is danger red', () => {
        const { container: cancelled } = render(
            <CanonicalStatusBadge
                status={{ value: 'cancelled', label: 'Cancelled' }}
            />,
        );
        expect(cancelled.firstChild).toHaveClass(
            'bg-pill-neutral',
            'text-neutral-fg',
        );

        const { container: maintenance } = render(
            <CanonicalStatusBadge
                status={{
                    value: 'under_maintenance',
                    label: 'Under maintenance',
                }}
            />,
        );
        expect(maintenance.firstChild).toHaveClass(
            'bg-danger-soft',
            'text-danger',
        );
    });

    it('renders the info tone with the main info colour for active transit states', () => {
        const enRouteStatus: StatusViewModel<CanonicalStatusValue> = {
            value: 'en_route',
            label: 'En Route',
        };

        const { container } = render(
            <CanonicalStatusBadge status={enRouteStatus} />,
        );
        expect(container.firstChild).toHaveClass('text-info', 'bg-info-soft');
        expect(container.firstChild).not.toHaveClass('text-info-strong');
    });

    it('renders soft variant with background tint', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'scheduled',
            label: 'Scheduled',
        };

        const { container } = render(
            <CanonicalStatusBadge status={status} variant="soft" />,
        );
        expect(container.firstChild).toHaveClass('bg-brand-soft');
    });

    it('renders outline variant with transparent background', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'scheduled',
            label: 'Scheduled',
        };

        const { container } = render(
            <CanonicalStatusBadge status={status} variant="outline" />,
        );
        expect(container.firstChild).toHaveClass('bg-transparent');
        expect(container.firstChild).toHaveClass('border-brand-strong/40');
    });

    it('renders minimal variant for high-density tables', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'scheduled',
            label: 'Scheduled',
        };

        const { container } = render(
            <CanonicalStatusBadge status={status} variant="minimal" />,
        );
        expect(container.firstChild).toHaveClass('bg-transparent');
        expect(container.firstChild).toHaveClass('border-transparent');
    });

    it('supports an inline presentation without a capsule shape', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'available',
            label: 'Available',
        };

        const { container } = render(
            <CanonicalStatusBadge
                status={status}
                variant="minimal"
                presentation="inline"
                size="sm"
            />,
        );

        expect(container.firstChild).not.toHaveClass('rounded-full');
        expect(container.firstChild).toHaveClass('bg-transparent');
        expect(container.firstChild).toHaveClass('text-xs');
    });

    it('renders different size scales (sm, md, lg) with 12px minimum', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'scheduled',
            label: 'Scheduled',
        };

        const { container: smContainer } = render(
            <CanonicalStatusBadge status={status} size="sm" />,
        );
        expect(smContainer.firstChild).toHaveClass('min-h-5');
        expect(smContainer.firstChild).toHaveClass('text-xs');

        const { container: mdContainer } = render(
            <CanonicalStatusBadge status={status} size="md" />,
        );
        // v3 pill: 22 px tall, 12/600 label.
        expect(mdContainer.firstChild).toHaveClass('h-[22px]');
        expect(mdContainer.firstChild).toHaveClass('text-xs');

        const { container: lgContainer } = render(
            <CanonicalStatusBadge status={status} size="lg" />,
        );
        expect(lgContainer.firstChild).toHaveClass('min-h-7');
        expect(lgContainer.firstChild).toHaveClass('text-sm');
    });

    it('keeps v3 pills static for active statuses unless pulse is requested', () => {
        const liveStatus: StatusViewModel<CanonicalStatusValue> = {
            value: 'en_route',
            label: 'En Route',
        };

        render(<CanonicalStatusBadge status={liveStatus} />);
        expect(screen.queryByTestId('status-badge-ping')).toBeNull();
    });

    it('omits ping animation for static completed statuses', () => {
        const staticStatus: StatusViewModel<CanonicalStatusValue> = {
            value: 'completed',
            label: 'Completed',
        };

        render(<CanonicalStatusBadge status={staticStatus} />);
        expect(screen.queryByTestId('status-badge-ping')).toBeNull();
    });

    it('allows forcing live pulse on any status via pulse prop', () => {
        const staticStatus: StatusViewModel<CanonicalStatusValue> = {
            value: 'completed',
            label: 'Completed',
        };

        render(<CanonicalStatusBadge status={staticStatus} pulse={true} />);
        expect(screen.getByTestId('status-badge-ping')).toBeInTheDocument();
    });

    it('renders accessible semantic micro-icons when showIcon is true', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'completed',
            label: 'Completed',
        };

        render(<CanonicalStatusBadge status={status} showIcon={true} />);
        expect(screen.getByTestId('status-badge-icon')).toBeInTheDocument();
        expect(screen.queryByTestId('status-badge-ping')).toBeNull();
    });

    it('omits role="status" on static table badges to avoid live-region spam while rendering semantic icons by default', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'scheduled',
            label: 'Scheduled',
        };

        const { container } = render(<CanonicalStatusBadge status={status} />);
        expect(container.firstChild).not.toHaveAttribute('role', 'status');
        expect(screen.getByTestId('status-badge-icon')).toBeInTheDocument();
    });

    it('hides the indicator dot when showDot is false', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'completed',
            label: 'Completed',
        };

        const { container } = render(
            <CanonicalStatusBadge status={status} showDot={false} />,
        );
        expect(container.querySelector('.rounded-full.h-1\\.5')).toBeNull();
    });

    it('keeps commercial Emergency priority off solid SOS crimson', () => {
        const status: StatusViewModel<CanonicalStatusValue> = {
            value: 'emergency',
            label: 'Emergency',
        };

        const { container } = render(
            <CanonicalStatusBadge status={status} variant="soft" />,
        );
        expect(container.firstChild).toHaveClass(
            'bg-warning-soft',
            'text-warning-strong',
        );
        expect(container.firstChild).not.toHaveClass('bg-danger-solid');
    });
});
