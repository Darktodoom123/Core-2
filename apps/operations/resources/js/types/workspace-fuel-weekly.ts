import type {
    FuelLogViewModel,
    FuelRequestViewModel,
    FuelSourceViewModel,
} from './workspace-fuel';
import type { PaginationMeta } from './workspace-shell';

/** `GET /operations/reports/weekly-fuel-summary` (FR-FUL-020, FR-FUL-022). */
export interface WeeklyFuelSummary {
    week: WeeklyFuelWeek;
    summary: WeeklyFuelTotals;
    previous_summary: WeeklyFuelPreviousTotals;
    po_hygiene: WeeklyFuelPurchaseOrders;
    over_expected: WeeklyFuelOverExpected[];
    not_evaluated: WeeklyFuelNotEvaluated[];
    flagged_quantity: WeeklyFuelFlaggedQuantity[];
    logs: { data: WeeklyFuelLogRow[]; meta: PaginationMeta };
    by_asset: WeeklyFuelUnit[];
    by_fuel_source: WeeklyFuelSource[];
    by_station: WeeklyFuelStation[];
}

/** One Monday to Sunday week in Manila time; dates are `Y-m-d`. */
export interface WeeklyFuelWeek {
    start: string;
    end: string;
    previous: string;
    next: string;
    label: string;
    timezone: string;
    is_current: boolean;
}

export interface WeeklyFuelTotals {
    total_litres_requested: number;
    total_litres_consumed: number;
    priced_litres: number;
    unpriced_litres: number;
    net_variance_litres: number;
    net_variance_percentage: number;
    total_spend: number;
    average_price_per_litre: number | null;
    logs_count: number;
    proxy_logged_count: number;
    /** Every flagged log, including the softer warnings of BR-FUL-033. */
    anomalies_count: number;
    petron_compliance_percentage: number | null;
}

export interface WeeklyFuelPreviousTotals {
    total_litres_consumed: number;
    total_spend: number;
    average_price_per_litre: number | null;
    anomalies_count: number;
    logs_count: number;
    priced_litres: number;
}

export interface WeeklyFuelPurchaseOrders {
    active_po_count: number;
    expired_po_count: number;
    superseded_po_count: number;
    cancelled_po_count: number;
}

export interface WeeklyFuelOverExpectedLog {
    log_id: number;
    fuel_request_id: number;
    reference: string;
    recorded_at: string | null;
    pumped_at?: string | null;
    is_proxy_recorded?: boolean;
    station: string | null;
    quantity_litres: number;
    burn_rate: number | null;
    over_percent: number;
    over_litres: number | null;
    over_cost: number | null;
    reason: string | null;
}

export interface WeeklyFuelOverExpected {
    asset_id: number;
    asset_code: string;
    asset_name: string;
    average_burn_rate: number | null;
    baseline_burn_rate: number | null;
    burn_rate_unit: string | null;
    /** The week's average; it can be low or negative while one refuel is far over. */
    over_percent: number;
    highest_over_percent: number;
    /** Sum of the week's judged refuels of the unit, under ones included. */
    over_litres: number | null;
    over_cost: number | null;
    litres: number;
    logs: WeeklyFuelOverExpectedLog[];
}

export interface WeeklyFuelNotEvaluated {
    asset_id: number;
    asset_code: string;
    asset_name: string;
    reason: 'no_baseline' | 'no_meter_reading';
}

export interface WeeklyFuelFlaggedQuantity {
    log_id: number;
    fuel_request_id: number;
    reference: string;
    asset_id: number | null;
    asset_code: string | null;
    recorded_at: string | null;
    pumped_at?: string | null;
    is_proxy_recorded?: boolean;
    station: string | null;
    requested_litres: number;
    quantity_litres: number;
    variance_litres: number | null;
    variance_percentage: number;
    reason: string | null;
}

export interface WeeklyFuelUnit {
    asset_id: number | null;
    asset_code: string;
    asset_name: string;
    total_litres: number;
    total_cost: number;
    average_burn_rate: number | null;
    baseline_burn_rate: number | null;
    burn_rate_unit: string | null;
    over_percent: number | null;
    over_litres: number | null;
    over_cost: number | null;
    anomaly_count: number;
}

export interface WeeklyFuelSource {
    fuel_source: string;
    label: string;
    short_label: string;
    total_litres: number;
    priced_litres: number;
    unpriced_litres: number;
    total_cost: number;
    logs_count: number;
    share_percentage: number;
}

export interface WeeklyFuelStation {
    station: string;
    fuel_source: string | null;
    total_litres: number;
    priced_litres: number;
    unpriced_litres: number;
    total_cost: number;
    logs_count: number;
}

export interface WeeklyFuelLogRow {
    request: Pick<
        FuelRequestViewModel,
        'id' | 'reference' | 'po_number' | 'quantity_litres' | 'fuel_type'
    > & {
        fuel_source: FuelSourceViewModel | null;
        asset: { id: number; code: string; name: string } | null;
        job: FuelRequestViewModel['job'];
    };
    log: FuelLogViewModel;
}
