export interface AssetOption {
    id: number;
    code: string;
    name: string;
    kind: string | null;
}

export interface AssetWeeklyReport {
    asset: {
        id: number;
        code: string;
        name: string;
        kind: string | null;
        registration_number: string | null;
        status: string | null;
        baseline_burn_rate: number | null;
        burn_rate_unit: string | null;
    };
    week: {
        start: string;
        end: string;
        previous: string;
        next: string;
        label: string;
        timezone: string;
    };
    generated_at: string;
    currency: 'PHP';
    summary: {
        jobs: number;
        personnel: number;
        shifts: number;
        on_duty_minutes: number;
        operating_minutes: number;
        scheduled_minutes?: number;
        utilized_minutes?: number;
        utilization_percent?: number | null;
        utilization_capped?: boolean;
        job_reports: number;
        reported_work_minutes: number;
        fuel_logs: number;
        fuel_litres: number;
        fuel_cost: number | null;
        average_burn_rate: number | null;
        fuel_anomalies: number;
        inspections: number;
        inspections_with_defects: number;
        work_orders: number;
    };
    days: Array<{
        date: string;
        label: string;
        jobs: string[];
        operators: string[];
        on_duty_minutes: number;
    }>;
    personnel: Array<{
        user_id: number;
        name: string;
        roles: string[];
        jobs: string[];
        response: string | null;
        assigned_from: string | null;
        assigned_until: string | null;
        shifts_on_asset: number;
        minutes_on_asset: number;
        week_shifts: number;
        week_on_duty_minutes: number;
        week_operating_minutes: number;
        week_driving_minutes: number;
        week_standby_minutes: number;
        week_break_minutes: number;
    }>;
    jobs: Array<{
        id: number;
        reference: string;
        title: string | null;
        client: string | null;
        site: string | null;
        status: string | null;
        scheduled_start: string | null;
        scheduled_end: string | null;
    }>;
    fuel: Array<{
        id: number;
        recorded_at: string | null;
        job_reference: string | null;
        fuel_type: string | null;
        requested_litres: number | null;
        actual_litres: number | null;
        variance_litres: number | null;
        price_per_litre: number | null;
        total_cost: number | null;
        /** The pump day, only when it is earlier than the day the refuel was logged. */
        pumped_at?: string | null;
        is_proxy_recorded?: boolean;
        burn_rate: number | null;
        burn_rate_unit: string | null;
        is_anomaly: boolean;
        anomaly_reason: string | null;
        station: string | null;
        recorded_by: string | null;
    }>;
    shifts: Array<{
        id: number;
        operator: string | null;
        job_reference: string | null;
        status: string | null;
        started_at: string | null;
        ended_at: string | null;
        on_duty_minutes: number;
        operating_minutes: number;
        is_certified: boolean;
    }>;
    job_reports: Array<{
        id: number;
        job_reference: string | null;
        author: string | null;
        duration_minutes: number | null;
        ending_meter_value: number | null;
        meter_unit: string | null;
        signer_name: string | null;
        submitted_at: string | null;
        work_summary: string;
    }>;
    inspections: Array<{
        id: number;
        reference: string;
        type: string | null;
        inspector: string | null;
        completed_at: string | null;
        has_defects: boolean;
        critical_defects_count: number;
    }>;
    work_orders: Array<{
        id: number;
        defect: string | null;
        status: string | null;
        dispatch_blocking: boolean;
        scheduled_at: string | null;
        completed_at: string | null;
    }>;
}
