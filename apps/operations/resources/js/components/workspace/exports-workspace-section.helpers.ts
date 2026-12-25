export interface ExportDatasetOption {
    value: string;
    label: string;
    description: string;
    formats: Array<'pdf' | 'csv'>;
}

export const EXPORT_DATASETS: ExportDatasetOption[] = [
    {
        value: 'job_reports',
        label: 'Completion records',
        description: 'Job summaries, meters, client sign-off, and attachments.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'dispatches',
        label: 'Dispatch lifecycle',
        description: 'Scheduled, active, completed, and cancelled dispatches.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'fuel_logs',
        label: 'Fuel receipts & logs',
        description: 'Dispensed litres, burn-rate checks, and receipt reviews.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'weekly_fuel_consumption',
        label: 'Weekly fuel consumption summary',
        description: 'Weekly fuel totals and variance flags across units.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'maintenance_logs',
        label: 'Fleet maintenance',
        description:
            'Work orders, safety lockouts, and post-repair clearances.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'location_audit',
        label: 'Location audit',
        description: 'Recorded GPS check-ins and retention-window samples.',
        formats: ['csv'],
    },
    {
        value: 'daily_accomplishment',
        label: 'Daily accomplishment report (DAR)',
        description: 'Daily shift output, delays, and completed lifts.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'system_audit',
        label: 'System audit trail',
        description: 'Security, override, and lifecycle audit log entries.',
        formats: ['pdf', 'csv'],
    },
];

function isoDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const DATE_PRESETS: Array<{
    label: string;
    range: () => { from: string; to: string };
}> = [
    {
        label: 'Today',
        range: () => ({ from: isoDate(new Date()), to: isoDate(new Date()) }),
    },
    {
        label: 'Last 7 days',
        range: () => {
            const from = new Date();
            from.setDate(from.getDate() - 6);

            return { from: isoDate(from), to: isoDate(new Date()) };
        },
    },
    {
        label: 'This month',
        range: () => {
            const now = new Date();

            return {
                from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
                to: isoDate(now),
            };
        },
    },
    {
        label: 'Last month',
        range: () => {
            const now = new Date();

            return {
                from: isoDate(
                    new Date(now.getFullYear(), now.getMonth() - 1, 1),
                ),
                to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
            };
        },
    },
    { label: 'All time', range: () => ({ from: '', to: '' }) },
];
