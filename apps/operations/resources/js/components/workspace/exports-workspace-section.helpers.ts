import type { WorkspaceCapabilities } from '@/types/workspace';

export interface ExportDatasetOption {
    value: string;
    label: string;
    description: string;
    formats: Array<'pdf' | 'csv'>;
    /** Who is offered it; the server checks again. */
    requires?: keyof WorkspaceCapabilities;
    /** Totals of a period, so both days are needed. */
    needsDays?: boolean;
}

const BOTH: ExportDatasetOption['formats'] = ['pdf', 'csv'];

/** Every dataset the server can make, in the order of the report groups. */
export const EXPORT_DATASETS: ExportDatasetOption[] = [
    {
        value: 'dispatch_outcomes',
        label: 'Dispatch results',
        description: 'On time, late, delayed and cancelled, with reasons.',
        formats: BOTH,
        requires: 'view_dispatch_report',
        needsDays: true,
    },
    {
        value: 'job_reports',
        label: 'Completion records',
        description: 'Job summaries, meters, client sign-off, and attachments.',
        formats: BOTH,
    },
    {
        value: 'dispatches',
        label: 'Dispatch lifecycle',
        description: 'Scheduled, active, completed, and cancelled dispatches.',
        formats: BOTH,
        requires: 'view_dispatch_report',
    },
    {
        value: 'daily_accomplishment',
        label: 'Daily accomplishment report (DAR)',
        description: 'Daily shift output, delays, and completed lifts.',
        formats: BOTH,
    },
    {
        value: 'operator_summary',
        label: 'Operators',
        description: 'Jobs, hours, declines and qualifications per operator.',
        formats: BOTH,
        requires: 'view_operator_report',
        needsDays: true,
    },
    {
        value: 'duty_hours',
        label: 'Duty hours',
        description: 'Every shift with its counted time and certification.',
        formats: BOTH,
    },
    {
        value: 'inspections',
        label: 'Inspections',
        description: 'Operator checks and workshop inspections.',
        formats: BOTH,
    },
    {
        value: 'maintenance_logs',
        label: 'Fleet maintenance',
        description:
            'Work orders, safety lockouts, and post-repair clearances.',
        formats: BOTH,
    },
    {
        value: 'utilization',
        label: 'Utilization',
        description: 'Used and scheduled time per unit.',
        formats: BOTH,
        requires: 'view_asset_reports',
        needsDays: true,
    },
    {
        value: 'weekly_fuel_consumption',
        label: 'Weekly fuel consumption summary',
        description: 'Weekly fuel totals and variance flags across units.',
        formats: BOTH,
        requires: 'view_fuel_summary',
        needsDays: true,
    },
    {
        value: 'fuel_logs',
        label: 'Fuel receipts & logs',
        description: 'Dispensed litres, burn-rate checks, and receipt reviews.',
        formats: BOTH,
        requires: 'view_fuel_summary',
    },
    {
        value: 'sos_incidents',
        label: 'SOS incidents',
        description: 'When each SOS was received, answered and resolved.',
        formats: BOTH,
        requires: 'view_sos',
    },
    {
        value: 'location_audit',
        label: 'Location audit',
        description: 'Recorded GPS check-ins and retention-window samples.',
        formats: ['csv'],
        requires: 'view_tracking',
    },
    {
        value: 'system_audit',
        label: 'System audit trail',
        description: 'Security, override, and lifecycle audit log entries.',
        formats: BOTH,
        requires: 'view_audit',
    },
];
