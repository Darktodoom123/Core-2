import type { StatusViewModel } from './workspace-shell';

export type FuelRequestStatusValue =
    | 'submitted'
    | 'forwarded'
    | 'approved'
    | 'rejected'
    | 'verified'
    | 'logged'
    | 'withdrawn'
    | 'cancelled';

export type FuelSourceValue =
    'petron_partner' | 'on_site_bowser' | 'other_retail';

export interface FuelSourceViewModel {
    value: FuelSourceValue;
    label: string;
    short_label: string;
}

export interface FuelStationPresetViewModel {
    code: string;
    name: string;
}

export interface FuelConfigViewModel {
    partner: {
        key: string;
        name: string;
    };
    fuel_sources: FuelSourceViewModel[];
    stations: {
        petron_partner: FuelStationPresetViewModel[];
        on_site_bowser: FuelStationPresetViewModel[];
    };
    po_validity: {
        default_hours: number;
        min_hours: number;
        max_hours: number;
    };
}

export type FuelReceiptStateValue =
    | 'receipt_attached'
    | 'exception_pending_review'
    | 'exception_reviewed'
    | 'receipt_pruned'
    | 'not_required'
    | 'missing';

export type FuelUrgencyValue = 'normal' | 'urgent' | 'critical';

export type FuelNoReceiptReasonValue =
    'on_site_bowser' | 'vendor_no_receipt' | 'receipt_lost' | 'other';

/** Fuel used beyond the expected rate (negative when under); `cost` only when the refuel has a price. */
export interface FuelOverExpected {
    litres: number;
    cost: number | null;
    percent: number;
}

export interface FuelLogViewModel {
    id: number;
    quantity_litres: string;
    odometer_km: number | null;
    hour_meter: string | null;
    price_per_litre: string | null;
    total_cost: string | null;
    fuel_station: string | null;
    remarks: string | null;
    variance_litres?: string | null;
    variance_percentage?: string | null;
    effective_burn_rate?: string | null;
    burn_rate_unit?: string | null;
    display_burn_rate?: string | null;
    display_burn_rate_unit?: string | null;
    /** Null when the refuel could not be judged; absent from older responses. */
    over_expected?: FuelOverExpected | null;
    is_anomaly?: boolean;
    anomaly_reason?: string | null;
    requires_anomaly_review?: boolean;
    anomaly_reviewed_at?: string | null;
    anomaly_review_note?: string | null;
    anomaly_reviewed_by?: {
        id: number;
        name: string;
    } | null;
    receipt_path: string | null;
    receipt_url?: string | null;
    receipt_mime_type?: string | null;
    receipt_number?: string | null;
    receipt_state?: {
        value: FuelReceiptStateValue | string;
        label: string;
    } | null;
    no_receipt_reason?: {
        value: FuelNoReceiptReasonValue;
        label: string;
    } | null;
    no_receipt_note?: string | null;
    requires_receipt_review?: boolean;
    receipt_reviewed_at?: string | null;
    receipt_review_note?: string | null;
    recorded_by: {
        id: number;
        name: string;
    } | null;
    is_proxy_recorded?: boolean;
    proxy_reason?: string | null;
    recorded_at: string | null;
    dispensed_at?: string | null;
    /** The pump day, only when it is earlier than the day the refuel was logged. */
    pumped_at?: string | null;
}

export interface FuelRequestViewModel {
    id: number;
    reference: string;
    /** `field_app` when the request arrived through the mobile API. */
    submitted_via?: 'field_app' | 'web';
    requester: {
        id: number;
        name: string;
    };
    submitted_by_id?: number | null;
    job: {
        id: number;
        reference: string;
        title: string;
    } | null;
    shift?: {
        id: number;
        operator_name?: string | null;
    } | null;
    asset: {
        id: number;
        code: string;
        name?: string;
        kind?: string | null;
        subtype?: string | null;
        registration_number?: string | null;
        manufacturer?: string | null;
        model?: string | null;
        meter_type?: string | null;
        meter_value?: string | null;
        baseline_burn_rate?: string | null;
        burn_rate_unit?: string | null;
    } | null;
    quantity_litres: string;
    fuel_type: string;
    purpose: string;
    urgency?: {
        value: FuelUrgencyValue;
        label: string;
    };
    needed_by?: string | null;
    current_fuel_level_percent?: number | null;
    withdrawn_at?: string | null;
    withdrawal_reason?: string | null;
    status: StatusViewModel<FuelRequestStatusValue>;
    decision_reason?: string | null;
    fuel_source?: FuelSourceViewModel | null;
    authorized_station_code?: string | null;
    authorized_station_name?: string | null;
    po_number?: string | null;
    external_po_number?: string | null;
    po_issued_at?: string | null;
    po_expires_at?: string | null;
    po_validity_hours?: number | null;
    is_po_expired?: boolean;
    approved_by_name?: string | null;
    verified_by_name?: string | null;
    po_issued_by_name?: string | null;
    cancelled_at?: string | null;
    cancellation_reason?: string | null;
    superseded_from_request_id?: number | null;
    superseded_from_po_number?: string | null;
    superseded_by_request_id?: number | null;
    superseded_by_reference?: string | null;
    superseded_by_po_number?: string | null;
    smart_default_fuel_source?: FuelSourceValue;
    created_at?: string | null;
    submitted_at?: string | null;
    reviewed_at?: string | null;
    approved_at?: string | null;
    verified_at?: string | null;
    logs?: FuelLogViewModel[];
}

export interface FuelRequestStatsViewModel {
    total: number;
    pending: number;
    approved: number;
    verified: number;
    logged: number;
    rejected?: number;
    withdrawn?: number;
    cancelled?: number;
    anomalies: number;
    receipt_review?: number;
    active_po?: number;
    expired_po?: number;
}
