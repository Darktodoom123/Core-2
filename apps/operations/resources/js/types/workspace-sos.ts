import type { PlaceViewModel } from './workspace-assets';
import type { StatusViewModel } from './workspace-shell';

export type SosIncidentCategoryValue =
    | 'unclassified'
    | 'vehicular_accident'
    | 'site_accident'
    | 'critical_asset_malfunction'
    | 'other_immediate_danger';

export type SosIncidentStatusValue =
    'active' | 'escalated' | 'acknowledged' | 'resolved' | 'cancelled';

export type SosLocationFreshness = 'fresh' | 'delayed' | 'stale' | 'offline';

export interface SosPersonViewModel {
    id: number;
    name: string;
    phone: string | null;
}

export interface SosIncidentLocationViewModel {
    latitude: number | null;
    longitude: number | null;
    accuracy_metres: number | null;
    captured_at: string | null;
    freshness_status: SosLocationFreshness;
    context: string | null;
    place?: PlaceViewModel | null;
}

export interface SosDeliveryAttemptViewModel {
    channel: 'database' | 'realtime' | 'email' | 'sms' | string;
    target: string;
    status: 'pending' | 'sent' | 'delivered' | 'failed' | string;
    attempted_at: string | null;
    delivered_at: string | null;
    failure_code: string | null;
}

/** One press of SOS on an incident that was pressed more than once. */
export interface SosPressViewModel {
    at: string;
    category: string;
    note: string | null;
    dispatch_reference: string | null;
    unit_code: string | null;
}

export interface SosIncidentViewModel {
    id: string;
    reference?: string | null;
    category: StatusViewModel<SosIncidentCategoryValue>;
    status: StatusViewModel<SosIncidentStatusValue>;
    note: string | null;
    worker: SosPersonViewModel;
    received_at: string;
    /** The server's time when it sent this; open incidents on the web only. */
    server_now?: string;
    device_activated_at: string | null;
    /** When SOS was pressed again on this incident; null when it was pressed once. */
    last_repeat_at?: string | null;
    repeat_count?: number;
    /** The first press and the latest repeats, oldest first; empty when pressed once. */
    presses?: SosPressViewModel[];
    escalation_due_at: string | null;
    escalated_at: string | null;
    acknowledged_at: string | null;
    acknowledged_by: SosPersonViewModel | null;
    resolved_at: string | null;
    resolved_by: SosPersonViewModel | null;
    resolution_code: string | null;
    resolution_code_label?: string | null;
    resolution_notes: string | null;
    cancelled_at: string | null;
    cancelled_by?: SosPersonViewModel | null;
    cancellation_reason: string | null;
    location_pruned_at?: string | null;
    dispatch: {
        id: number;
        reference: string;
        title: string;
        site: string | null;
        /** Units out on this job; the phone rarely names the one involved. */
        units?: Array<{ id: number; code: string; name: string }>;
    } | null;
    asset: {
        id: number;
        code: string;
        name: string;
    } | null;
    location: SosIncidentLocationViewModel | null;
    delivery_attempts: SosDeliveryAttemptViewModel[];
    can_acknowledge: boolean;
    can_resolve: boolean;
    can_cancel: boolean;
}

export interface SosEscalationContactSummary {
    id: number;
    name: string;
    role_label: string;
    escalation_order: number;
}
