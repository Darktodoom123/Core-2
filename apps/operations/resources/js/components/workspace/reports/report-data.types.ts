/** Server answers of the period reports (Platform/Reporting/Reports). */
export interface ReportPeriodMeta {
    from: string;
    to: string;
    label: string;
}

export interface ReportPageMeta {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
}

export interface OverviewFigure {
    key: string;
    label: string;
    value: number | null;
    unit: 'count' | 'percent' | 'minutes' | 'litres' | 'php';
}

export interface OverviewReportData {
    period: ReportPeriodMeta;
    /** Hours that name no unit, said once for Fleet and Equipment. */
    unnamed_note: string | null;
    modules: Array<{
        module: string;
        label: string;
        headline: string;
        figures: OverviewFigure[];
        attention: Array<{
            key: string;
            label: string;
            count: number;
            href: string;
        }>;
        href: string;
    }>;
}

export interface DispatchReportData {
    period: ReportPeriodMeta;
    definition: string;
    totals: {
        scheduled: number;
        completed: number;
        on_time: number;
        late: number;
        after_delay: number;
        not_judged: number;
        delayed: number;
        cancelled: number;
        open: number;
        on_time_percent: number | null;
    };
    reasons: Array<{
        reason: string;
        label: string;
        jobs: number;
        reports: number;
        minutes: number | null;
        reports_without_minutes: number;
    }>;
    outcome: string;
    rows: Array<{
        id: number;
        reference: string;
        title: string | null;
        client: string | null;
        site: string | null;
        status: { value: string; label: string };
        outcome: { value: string; label: string };
        is_delayed: boolean;
        scheduled_start: string;
        scheduled_end: string | null;
        completed_at: string | null;
        cancelled_at: string | null;
        late_minutes: number | null;
        delay_reasons: string[];
        delay_minutes: number | null;
        cancellation_reason: string | null;
    }>;
    meta: ReportPageMeta;
}

export interface OperatorReportData {
    period: ReportPeriodMeta;
    thresholds: { warning_minutes: number; cap_minutes: number };
    totals: {
        operators: number;
        jobs_assigned: number;
        jobs_completed: number;
        declines: number;
        shifts: number;
        operating_minutes: number;
        on_duty_minutes: number;
        days_at_warning: number;
        days_at_cap: number;
        operators_with_expired: number;
        operators_with_expiring: number;
    };
    rows: Array<{
        operator_id: number;
        name: string;
        is_active: boolean;
        jobs_assigned: number;
        jobs_completed: number;
        declines: number;
        shifts: number;
        operating_minutes: number;
        on_duty_minutes: number;
        days_at_warning: number;
        days_at_cap: number;
        qualifications: Array<{
            name: string;
            expires_at: string;
            is_expired: boolean;
        }>;
        /** An operator certificate or a driver licence is on record, valid or not. */
        has_credential: boolean;
        /** The licence of someone with no usable certificate, when it is not listed above. */
        licence: { expires_at: string | null } | null;
        /** Why Assign refuses the recorded paper, when the list above does not say it. */
        credential_issue: string | null;
    }>;
    meta: ReportPageMeta;
}

export interface UtilizationReportData {
    period: ReportPeriodMeta;
    unnamed_note: string | null;
    measured_until: string | null;
    scope: string;
    sort: 'highest' | 'lowest';
    totals: {
        units: number;
        used_minutes: number;
        scheduled_minutes: number;
        utilization_percent: number | null;
        is_capped: boolean;
        actual_percent: number | null;
        idle_units: number;
        over_scheduled_units: number;
        unscheduled_units: number;
    };
    rows: Array<{
        asset_id: number;
        asset_code: string;
        asset_name: string;
        kind: string | null;
        used_minutes: number;
        scheduled_minutes: number;
        utilization_percent: number | null;
        is_capped: boolean;
        actual_percent: number | null;
        is_idle: boolean;
        idle_reason: 'not_used' | 'not_scheduled' | null;
    }>;
    meta: ReportPageMeta;
}
