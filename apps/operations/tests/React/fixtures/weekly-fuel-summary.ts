import type { FuelLogViewModel } from '@/types/workspace';
import type {
    WeeklyFuelLogRow,
    WeeklyFuelSummary,
    WeeklyFuelUnit,
} from '@/types/workspace-fuel-weekly';

export function weeklyFuelUnit(
    overrides: Partial<WeeklyFuelUnit> = {},
): WeeklyFuelUnit {
    return {
        asset_id: 5,
        asset_code: 'TRK-505',
        asset_name: 'Hino Prime Mover',
        total_litres: 545,
        total_cost: 35425,
        average_burn_rate: 2,
        baseline_burn_rate: 3,
        burn_rate_unit: 'km/L',
        over_percent: 50,
        over_litres: 182,
        over_cost: 11830,
        anomaly_count: 1,
        ...overrides,
    };
}

export function weeklyFuelLogRow(
    log: Partial<FuelLogViewModel> = {},
    request: Partial<WeeklyFuelLogRow['request']> = {},
): WeeklyFuelLogRow {
    return {
        request: {
            id: 105,
            reference: 'FUEL-REQ-105',
            po_number: null,
            quantity_litres: '500.00',
            fuel_type: 'diesel',
            fuel_source: null,
            asset: { id: 5, code: 'TRK-505', name: 'Hino Prime Mover' },
            job: null,
            ...request,
        },
        log: {
            id: 1001,
            quantity_litres: '545.00',
            odometer_km: 78500,
            hour_meter: null,
            price_per_litre: '65.00',
            total_cost: '35425.00',
            fuel_station: 'Petron Balagtas',
            remarks: null,
            variance_percentage: '9.00',
            display_burn_rate: '2.00',
            display_burn_rate_unit: 'km/L',
            is_anomaly: false,
            receipt_path: null,
            recorded_by: { id: 50, name: 'Driver Eva' },
            recorded_at: '2026-11-18T04:00:00Z',
            ...log,
        },
    };
}

/** A running week with one unit over its expected rate. */
export function weeklyFuelSummary(
    overrides: Partial<Omit<WeeklyFuelSummary, 'summary'>> & {
        summary?: Partial<WeeklyFuelSummary['summary']>;
    } = {},
): WeeklyFuelSummary {
    const { summary, ...rest } = overrides;

    return {
        week: {
            start: '2026-11-16',
            end: '2026-11-22',
            previous: '2026-11-09',
            next: '2026-11-23',
            label: 'Nov 16 – Nov 22, 2026',
            timezone: 'Asia/Manila',
            is_current: false,
        },
        previous_summary: {
            total_litres_consumed: 500,
            total_spend: 36000,
            average_price_per_litre: 64,
            anomalies_count: 1,
            logs_count: 3,
            priced_litres: 500,
        },
        po_hygiene: {
            active_po_count: 3,
            expired_po_count: 1,
            superseded_po_count: 2,
            cancelled_po_count: 1,
        },
        over_expected: [
            {
                asset_id: 5,
                asset_code: 'TRK-505',
                asset_name: 'Hino Prime Mover',
                average_burn_rate: 2,
                baseline_burn_rate: 3,
                burn_rate_unit: 'km/L',
                over_percent: 50,
                highest_over_percent: 80,
                over_litres: 182,
                over_cost: 11830,
                litres: 545,
                logs: [
                    {
                        log_id: 1001,
                        fuel_request_id: 105,
                        reference: 'FUEL-REQ-105',
                        recorded_at: '2026-11-18T04:00:00Z',
                        station: 'Petron Balagtas',
                        quantity_litres: 300,
                        burn_rate: 1.67,
                        over_percent: 80,
                        over_litres: 133,
                        over_cost: 8645,
                        reason: 'Effective burn rate (1.67 km/L) exceeds fuel burn baseline (3.00 km/L) by +80.0% | Duplicate receipt: receipt 77 was already logged at Petron Balagtas',
                    },
                ],
            },
        ],
        not_evaluated: [],
        flagged_quantity: [],
        logs: {
            data: [weeklyFuelLogRow()],
            meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
        },
        by_asset: [weeklyFuelUnit()],
        by_fuel_source: [
            {
                fuel_source: 'petron_partner',
                label: 'Petron partner (PO)',
                short_label: 'Petron PO',
                total_litres: 545,
                priced_litres: 545,
                unpriced_litres: 0,
                total_cost: 35425,
                logs_count: 2,
                share_percentage: 100,
            },
        ],
        by_station: [
            {
                station: 'Petron Balagtas',
                fuel_source: 'petron_partner',
                total_litres: 545,
                priced_litres: 545,
                unpriced_litres: 0,
                total_cost: 35425,
                logs_count: 2,
            },
        ],
        ...rest,
        summary: {
            total_litres_requested: 500,
            total_litres_consumed: 545,
            priced_litres: 545,
            unpriced_litres: 0,
            net_variance_litres: 45,
            net_variance_percentage: 9,
            total_spend: 35425,
            average_price_per_litre: 65,
            logs_count: 2,
            proxy_logged_count: 1,
            anomalies_count: 3,
            petron_compliance_percentage: 82.5,
            ...summary,
        },
    };
}

export function emptyWeeklyFuelSummary(): WeeklyFuelSummary {
    return weeklyFuelSummary({
        summary: {
            total_litres_requested: 0,
            total_litres_consumed: 0,
            priced_litres: 0,
            net_variance_litres: 0,
            net_variance_percentage: 0,
            total_spend: 0,
            average_price_per_litre: null,
            logs_count: 0,
            proxy_logged_count: 0,
            anomalies_count: 0,
            petron_compliance_percentage: null,
        },
        over_expected: [],
        by_asset: [],
        by_fuel_source: [],
        by_station: [],
        logs: {
            data: [],
            meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
        },
    });
}

export function jsonResponse(data: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => ({ data }),
    } as Response;
}
