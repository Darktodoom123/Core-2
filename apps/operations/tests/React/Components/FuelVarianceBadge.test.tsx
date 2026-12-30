import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { FuelLogRecord } from '@/components/workspace/fuel/fuel-log-record';
import { FuelConsumptionTable } from '@/components/workspace/fuel/fuel-records-panel';
import { FuelVarianceBadge } from '@/components/workspace/fuel/fuel-variance-badge';
import type { FuelLogViewModel, FuelRequestViewModel } from '@/types/workspace';

function makeLog(overrides: Partial<FuelLogViewModel> = {}): FuelLogViewModel {
    return {
        id: 1,
        quantity_litres: '90.00',
        odometer_km: 50300,
        hour_meter: null,
        price_per_litre: '65.00',
        total_cost: '5850.00',
        fuel_station: 'Petron NLEX',
        remarks: null,
        variance_litres: '-10.00',
        variance_percentage: '-10.00',
        effective_burn_rate: '0.3125',
        burn_rate_unit: 'L/km',
        display_burn_rate: '3.20',
        display_burn_rate_unit: 'km/L',
        is_anomaly: false,
        anomaly_reason: null,
        receipt_path: null,
        receipt_url: null,
        recorded_by: { id: 10, name: 'Driver Juan' },
        recorded_at: '2026-12-01T08:00:00Z',
        ...overrides,
    };
}

describe('FuelVarianceBadge truthfulness & accessibility', () => {
    it('labels under-requested fuel neutrally as vs requested and never as efficient or saved vs baseline', () => {
        const { container } = render(
            <FuelVarianceBadge
                variancePercentage="-10.00"
                varianceLitres="-10.00"
                isAnomaly={false}
            />,
        );

        expect(
            screen.getByText('-10.0% vs requested (-10 L)'),
        ).toBeInTheDocument();
        expect(container.textContent).not.toMatch(/efficient/i);
        expect(container.textContent).not.toMatch(/saved vs baseline/i);
        expect(container.textContent).not.toMatch(/vs baseline/i);

        // Must use neutral styling, not green success styling.
        expect(container.firstElementChild?.className).not.toMatch(
            /text-success/,
        );

        // Decorative SVG icon must be hidden from assistive tech.
        const svg = container.querySelector('svg');
        expect(svg).not.toBeNull();
        expect(svg).toHaveAttribute('aria-hidden', 'true');
    });

    it('labels over-threshold quantity variance as an anomaly vs requested with explicit text', () => {
        const { container } = render(
            <FuelVarianceBadge
                variancePercentage="15.00"
                varianceLitres="18.00"
                isAnomaly
            />,
        );

        expect(screen.getByText('Fuel anomaly')).toBeInTheDocument();
        expect(
            screen.getByText('+15.0% vs requested (+18 L)'),
        ).toBeInTheDocument();
        expect(container.textContent).not.toMatch(/excess vs baseline/i);
        expect(container.querySelector('svg')).toHaveAttribute(
            'aria-hidden',
            'true',
        );
    });

    it('renders compact mode truthfully without misleading baseline copy', () => {
        const { rerender, container } = render(
            <FuelVarianceBadge
                variancePercentage="-10.00"
                varianceLitres="-10.00"
                isAnomaly={false}
                compact
            />,
        );

        expect(screen.getByText('-10.0% vs requested')).toBeInTheDocument();
        expect(container.textContent).not.toMatch(/efficient|baseline/i);
        expect(container.firstElementChild?.className).not.toMatch(
            /text-success/,
        );

        rerender(
            <FuelVarianceBadge
                variancePercentage="0.00"
                varianceLitres="0.00"
                isAnomaly
                compact
            />,
        );
        expect(
            screen.getByText('0.0% vs requested · Anomaly'),
        ).toBeInTheDocument();
    });

    it('displays burn rate clearly separated from quantity variance when provided', () => {
        render(
            <FuelVarianceBadge
                variancePercentage="0.00"
                varianceLitres="0.00"
                displayBurnRate="3.00"
                displayBurnRateUnit="km/L"
                isAnomaly
            />,
        );

        expect(screen.getByText('Fuel anomaly')).toBeInTheDocument();
        expect(screen.getByText('0.0% vs requested')).toBeInTheDocument();
        expect(screen.getByText('Burn rate: 3.00 km/L')).toBeInTheDocument();
    });
});

describe('FuelLogRecord & FuelConsumptionTable display burn rate units', () => {
    it('displays km/L burn rate for road trucks and L/hr for cranes alongside neutral quantity variance', () => {
        const truckLog = makeLog({
            effective_burn_rate: '0.3125',
            burn_rate_unit: 'L/km',
            display_burn_rate: '3.20',
            display_burn_rate_unit: 'km/L',
            variance_percentage: '-10.00',
            variance_litres: '-10.00',
        });

        const { rerender, container } = render(
            <FuelLogRecord
                log={truckLog}
                reference="FUEL-TRK-01"
                canReviewReceipt={false}
                reviewPending={false}
                busy={false}
            />,
        );

        const dl = container.querySelector('dl');
        expect(dl).not.toBeNull();
        expect(within(dl!).getByText('Burn rate')).toBeInTheDocument();
        expect(within(dl!).getByText('3.20 km/L')).toBeInTheDocument();
        expect(
            screen.getByText('-10.0% vs requested (-10 L)'),
        ).toBeInTheDocument();
        expect(container.textContent).not.toMatch(
            /efficient|saved vs baseline/i,
        );

        const craneLog = makeLog({
            id: 2,
            odometer_km: null,
            hour_meter: '1430.50',
            effective_burn_rate: '14.5000',
            burn_rate_unit: 'L/hr',
            display_burn_rate: '14.50',
            display_burn_rate_unit: 'L/hr',
            variance_percentage: '5.00',
            variance_litres: '7.50',
        });

        rerender(
            <FuelLogRecord
                log={craneLog}
                reference="FUEL-CRN-01"
                canReviewReceipt={false}
                reviewPending={false}
                busy={false}
            />,
        );

        const craneDl = container.querySelector('dl');
        expect(within(craneDl!).getByText('14.50 L/hr')).toBeInTheDocument();
        expect(
            screen.getByText('+5.0% vs requested (+7.5 L)'),
        ).toBeInTheDocument();
    });

    it('shows display burn rate and flag-or-difference column in FuelConsumptionTable', () => {
        const request: FuelRequestViewModel = {
            id: 10,
            reference: 'FUEL-TRK-10',
            requester: { id: 1, name: 'Driver Juan' },
            job: null,
            asset: {
                id: 1,
                code: 'TRK-101',
                name: 'Prime Mover',
                kind: 'truck',
                meter_type: 'odometer_km',
                meter_value: '50300',
                baseline_burn_rate: '4.00',
                burn_rate_unit: 'km/L',
            },
            quantity_litres: '100.00',
            fuel_type: 'diesel',
            purpose: 'Regional delivery',
            status: { value: 'logged', label: 'Logged' },
            logs: [],
        };

        const log = makeLog({
            effective_burn_rate: '0.3333',
            burn_rate_unit: 'L/km',
            display_burn_rate: '3.00',
            display_burn_rate_unit: 'km/L',
            variance_percentage: '-10.00',
            variance_litres: '-10.00',
            is_anomaly: true,
        });

        render(
            <FuelConsumptionTable
                records={[{ request, log }]}
                selectedId={null}
                onSelect={() => {}}
            />,
        );

        expect(
            screen.getByRole('columnheader', { name: 'Burn rate' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('columnheader', { name: 'Flag or difference' }),
        ).toBeInTheDocument();
        expect(screen.getByText('3.00 km/L')).toBeInTheDocument();
        expect(
            screen.getByText('-10.0% vs requested · Flagged'),
        ).toBeInTheDocument();
    });
});
