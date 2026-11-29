import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
    Subsystem,
    SystemHealth,
} from '@/components/dashboards/admin/admin-dashboard-model';
import { SystemHealthPanel } from '@/components/dashboards/admin/system-health-panel';

const BASE_HEALTH: SystemHealth = {
    status: 'healthy',
    timestamp: '2026-11-22T09:00:00Z',
    services: {
        database: { status: 'operational', latency_ms: 1.2 },
        cache: { status: 'operational', latency_ms: 0.4 },
        outbox: { status: 'operational', pending: 0, failed: 0, delivered: 0 },
        queues: { status: 'operational', failed_jobs: 0 },
    },
};

const HEALTHY_ROWS: Subsystem[] = [
    {
        key: 'database',
        label: 'Database',
        state: 'ok',
        status: 'Operational',
        value: '1 ms',
        detail: 'Primary store',
    },
    {
        key: 'cache',
        label: 'Cache',
        state: 'ok',
        status: 'Operational',
        value: '0 ms',
        detail: 'Redis store',
    },
    {
        key: 'queues',
        label: 'Queues',
        state: 'ok',
        status: 'Operational',
        value: '0 pending',
        detail: 'Workers responsive',
    },
];

describe('SystemHealthPanel health collapse rules (A01)', () => {
    it('collapses all-healthy checks behind a compact summary and toggles details cleanly', () => {
        render(
            <SystemHealthPanel
                health={BASE_HEALTH}
                rows={HEALTHY_ROWS}
                error={null}
                loading={false}
                checkedAt={Date.parse('2026-11-22T09:00:00Z')}
                onRefresh={vi.fn()}
            />,
        );

        expect(screen.getByText('3 systems healthy')).toBeInTheDocument();
        expect(screen.queryByText('Primary store')).not.toBeInTheDocument();

        const toggle = screen.getByRole('button', { name: 'Show details' });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(toggle);

        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(
            screen.getByRole('button', { name: 'Hide details' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Primary store')).toBeInTheDocument();
    });

    it('surfaces failing and warning checks immediately while collapsing healthy ones', () => {
        const mixedRows: Subsystem[] = [
            {
                key: 'database',
                label: 'Database',
                state: 'danger',
                status: 'Down',
                value: 'Timeout',
                detail: 'Connection refused',
            },
            {
                key: 'tracking',
                label: 'Tracking',
                state: 'warning',
                status: 'Degraded',
                value: '410 ms',
                detail: 'High latency',
            },
            ...HEALTHY_ROWS.slice(1),
        ];

        render(
            <SystemHealthPanel
                health={{ ...BASE_HEALTH, status: 'degraded' }}
                rows={mixedRows}
                error={null}
                loading={false}
                checkedAt={Date.parse('2026-11-22T09:00:00Z')}
                onRefresh={vi.fn()}
            />,
        );

        const region = screen.getByRole('region', { name: 'System health' });
        expect(
            within(region).getByText('Connection refused'),
        ).toBeInTheDocument();
        expect(within(region).getByText('High latency')).toBeInTheDocument();
        expect(within(region).getByText('2 healthy')).toBeInTheDocument();
        expect(
            within(region).queryByText('Redis store'),
        ).not.toBeInTheDocument();

        const dbItem = within(region)
            .getByText('Connection refused')
            .closest('li');
        const trackItem = within(region)
            .getByText('High latency')
            .closest('li');

        expect(dbItem?.className).toContain('bg-danger-soft/25');
        expect(dbItem?.className).not.toContain('border-l-danger-solid');
        expect(trackItem?.className).toContain('bg-warning-soft/25');
        expect(trackItem?.className).not.toContain('border-l-warning');
    });
});
