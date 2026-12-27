import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LiveTrackingMap } from '@/components/live-tracking-map';
import type { LocationUpdateViewModel } from '@/types/workspace';

vi.mock('@/components/maplibre/maplibre-map', () => ({
    MapLibreMap: () => null,
}));

const location: LocationUpdateViewModel = {
    id: 1,
    user: { id: 1, name: 'Crane operator' },
    asset: {
        id: 1,
        code: 'CRN-101',
        name: 'Mobile crane',
        kind: 'mobile_crane',
        subtype: 'All-terrain mobile crane',
        category: 'mobile_cranes',
    },
    job: null,
    latitude: 14.6,
    longitude: 121,
    accuracy_metres: 4,
    speed: null,
    remarks: null,
    source: 'browser',
    sharing_enabled: true,
    captured_at: null,
    received_at: null,
    freshness_status: 'offline',
};

describe('LiveTrackingMap unit status', () => {
    const listed = (asset: Partial<NonNullable<typeof location.asset>>) =>
        render(
            <LiveTrackingMap
                locations={[
                    { ...location, asset: { ...location.asset!, ...asset } },
                ]}
            />,
        );

    it('never calls a unit Available when it cannot be dispatched', () => {
        listed({
            status: 'available',
            status_label: 'Available',
            cannot_be_dispatched: true,
        });

        expect(screen.getByText(/Can't be dispatched/)).toBeInTheDocument();
        expect(screen.queryByText(/Available/)).not.toBeInTheDocument();
    });

    it('says what an open unit is committed to, like the fleet list', () => {
        listed({
            status: 'available',
            status_label: 'Available',
            cannot_be_dispatched: false,
            commitment_label: 'Scheduled',
        });

        expect(screen.getByText(/Scheduled/)).toBeInTheDocument();
        expect(screen.queryByText(/Available/)).not.toBeInTheDocument();
    });

    it('keeps the recorded status of a unit that can go out', () => {
        listed({
            status: 'available',
            status_label: 'Available',
            cannot_be_dispatched: false,
        });

        expect(screen.getByText(/Available/)).toBeInTheDocument();
    });
});

describe('LiveTrackingMap controlled selection', () => {
    it('respects an explicit cleared selection even after a unit was selected', () => {
        const onSelect = vi.fn();
        const { rerender } = render(
            <LiveTrackingMap
                locations={[location]}
                selectedLocationId={1}
                onSelectedLocationChange={onSelect}
            />,
        );
        fireEvent.click(screen.getByRole('button', { pressed: true }));
        expect(onSelect).toHaveBeenCalledWith(1);
        rerender(
            <LiveTrackingMap
                locations={[location]}
                selectedLocationId={null}
                onSelectedLocationChange={onSelect}
            />,
        );
        expect(
            screen.queryByRole('button', { pressed: true }),
        ).not.toBeInTheDocument();
    });

    it('preserves the initial standalone selection and accepts embedding classes', () => {
        render(
            <LiveTrackingMap
                locations={[location]}
                className="rounded-none border-0"
            />,
        );
        expect(
            screen.getByRole('button', { pressed: true }),
        ).toBeInTheDocument();
        expect(screen.getByTestId('live-tracking-map')).toHaveClass(
            'rounded-none',
            'border-0',
        );
    });

    it('separates stale state from report age in the synchronized list row', () => {
        render(
            <LiveTrackingMap
                locations={[
                    {
                        ...location,
                        freshness_status: 'stale',
                        received_at: new Date().toISOString(),
                    },
                ]}
            />,
        );

        const selectedRow = screen.getByRole('button', { pressed: true });

        expect(selectedRow).toHaveTextContent('Last known location');
        expect(selectedRow).toHaveTextContent(
            'Reported Less than a minute ago',
        );
        expect(selectedRow.querySelector('.text-danger-strong')).not.toBeNull();
        expect(selectedRow.querySelector('.bg-danger-strong')).not.toBeNull();
        expect(selectedRow.querySelector('.text-warning-strong')).toBeNull();
    });

    it('labels an asset row with its code, name, Fleet category and operator context', () => {
        render(<LiveTrackingMap locations={[location]} />);

        const row = screen.getByRole('button', { pressed: true });

        expect(within(row).getByText('CRN-101')).toBeInTheDocument();
        expect(within(row).getByText('Mobile crane')).toBeInTheDocument();
        expect(within(row).getByText('Mobile cranes')).toBeInTheDocument();
        expect(row).toHaveTextContent('Operator: Crane operator');
    });

    it('keeps mobile Map/List controls and the shared asset search synchronized', () => {
        const secondLocation: LocationUpdateViewModel = {
            ...location,
            id: 2,
            asset: {
                ...location.asset!,
                id: 2,
                code: 'TRK-202',
                name: 'Transport truck',
                kind: 'truck',
            },
            latitude: null,
            longitude: null,
            recorded_location: 'North Yard',
            has_gps_report: false,
        };

        render(
            <LiveTrackingMap
                locations={[location, secondLocation]}
                compact
                showLocationList
            />,
        );

        expect(
            screen.getByRole('group', { name: 'Fleet map view' }),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Hide asset list' }),
        );
        expect(
            screen.getByRole('button', { name: 'Show asset list' }),
        ).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(
            screen.getByRole('button', { name: 'Show asset list' }),
        );

        fireEvent.click(screen.getByRole('button', { name: /^list$/i }));

        const search = screen.getByRole('searchbox', {
            name: 'Search fleet map',
        });
        fireEvent.change(search, { target: { value: 'TRK-202' } });

        expect(screen.getByText('TRK-202')).toBeInTheDocument();
        expect(screen.queryByText('CRN-101')).not.toBeInTheDocument();
        expect(screen.getAllByText('No GPS report').length).toBeGreaterThan(0);
        expect(screen.getByText(/No map position/)).toBeInTheDocument();
    });

    it('filters map-list assets by the Fleet category and omits unlinked worker locations', () => {
        const towerCrane: LocationUpdateViewModel = {
            ...location,
            id: 2,
            asset: {
                id: 2,
                code: 'TC-220',
                name: 'Tower crane 220',
                kind: 'crane',
                subtype: 'Tower crane',
                category: 'tower_cranes',
            },
            latitude: null,
            longitude: null,
            has_gps_report: false,
        };
        const workerOnlyLocation: LocationUpdateViewModel = {
            ...location,
            id: 3,
            user: { id: 3, name: 'Worker without an asset' },
            asset: null,
        };

        render(
            <LiveTrackingMap
                locations={[location, towerCrane, workerOnlyLocation]}
                categoryFilter="tower_cranes"
                compact
            />,
        );

        expect(screen.getByText('TC-220')).toBeInTheDocument();
        expect(screen.getByText('Tower cranes')).toBeInTheDocument();
        expect(screen.queryByText('CRN-101')).not.toBeInTheDocument();
        expect(
            screen.queryByText('Worker without an asset'),
        ).not.toBeInTheDocument();
        expect(screen.getByText('No map position')).toBeInTheDocument();
    });

    it('exposes a keyboard-safe compact map settings menu', () => {
        render(<LiveTrackingMap locations={[location]} compact />);

        const trigger = screen.getByRole('button', { name: 'Map options' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(trigger);

        const menu = screen.getByRole('menu', { name: 'Map options' });
        expect(menu).toBeVisible();
        expect(
            screen.getByRole('menuitemradio', { name: 'light' }),
        ).toHaveAttribute('aria-checked', 'true');

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(menu).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });
});
