import type * as InertiaReact from '@inertiajs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildManagerDoNow } from '@/components/dashboards/today/today-model';
import { DirectDispatchView } from '@/components/workspace/direct-dispatch/direct-dispatch-view';
import { DeskJobTable } from '@/components/workspace/dispatch-desk/desk-job-table';
import { DeskToolbar } from '@/components/workspace/dispatch-desk/desk-toolbar';
import { DispatchReviewPanel } from '@/components/workspace/dispatch-desk/dispatch-review-panel';
import { discardDrafts } from '@/hooks/use-kept-draft';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof InertiaReact>()),
    usePage: () => ({
        props: { auth: { user: { id: 7 } }, flash: {}, errors: {} },
        url: window.location.pathname + window.location.search,
        component: 'workspace',
        version: null,
    }),
}));

const now = new Date(2026, 10, 13, 14, 0).getTime();
const at = (day: number, hours: number) =>
    new Date(2026, 10, day, hours, 0).toISOString();

function job(
    id: number,
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id,
        reference: `DSP-${id}`,
        title: `Lift ${id}`,
        client: 'Arcwell',
        site: 'Plot 5, Ortigas Center, Pasig',
        version: 1,
        status: { value: 'draft', label: 'Draft' },
        priority: { value: 'routine', label: 'Routine' },
        scheduled_start: at(13, 15),
        scheduled_end: at(13, 18),
        requirements: [],
        personnel_assignments: [],
        asset_assignments: [],
        attention_causes: ['crew_missing'],
        ...overrides,
    } as unknown as DispatchJobViewModel;
}

afterEach(() => {
    cleanup();
    discardDrafts('');
    vi.useRealTimers();
});

const toolbar = (period: 'week' | 'month') => (
    <DeskToolbar
        view="schedule"
        mode="calendar"
        period={period}
        date="2026-11-13"
        filters={{
            query: '',
            source: 'all',
            attentionOnly: false,
            needsAssignmentOnly: false,
        }}
        attentionCount={0}
        completeSearch
        refreshing={false}
        onQuery={vi.fn()}
        onSource={vi.fn()}
        onAttention={vi.fn()}
        onNeedsAssignment={vi.fn()}
        onReset={vi.fn()}
        onDate={vi.fn()}
        onMode={vi.fn()}
        onPeriod={vi.fn()}
    />
);

describe('dispatch desk details', () => {
    it('names the week and the month shown', () => {
        vi.useFakeTimers({ now });
        const view = render(toolbar('week'));
        const dates = () =>
            screen.getByRole('group', { name: 'Schedule date' });

        expect(dates()).toHaveTextContent('Mon 9 Nov – Sun 15 Nov');

        view.rerender(toolbar('month'));
        expect(dates()).toHaveTextContent('November 2026');
    });

    it('does not paint the selected row like a warning', () => {
        render(
            <DeskJobTable
                jobs={[job(1)]}
                conflicts={[]}
                selectedJobId={1}
                dateKey={null}
                refreshing={false}
                empty={null}
                onSelectJob={vi.fn()}
            />,
        );

        const row = screen.getByRole('button', { current: true }).closest('tr');
        expect(row).not.toHaveClass('ui-table-row-selected');
        expect(row).toHaveClass('bg-surface-inset');
    });

    it('shows the whole site of the selected dispatch', () => {
        render(
            <DispatchReviewPanel
                job={job(1)}
                selectionUnavailable={false}
                selectionLoading={false}
                conflicts={[]}
                returnTo="/?view=dispatch"
                recommendations={[]}
                capabilities={{} as WorkspaceCapabilities}
                onClose={vi.fn()}
            />,
        );

        expect(
            screen.getAllByText(/Plot 5, Ortigas Center, Pasig/).length,
        ).toBeGreaterThan(0);
    });
});

describe('starting a booking over', () => {
    it('puts focus on the first field', () => {
        const open = () =>
            render(<DirectDispatchView clients={[]} onClose={vi.fn()} />);
        const first = open();
        fireEvent.change(screen.getByLabelText(/^Client/), {
            target: { value: 'Arcwell' },
        });
        first.unmount();
        open();

        fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

        expect(screen.getByLabelText(/^Client/)).toHaveFocus();
        expect(screen.getByLabelText(/^Client/)).toHaveValue('');
    });
});

describe('an operator at the hours limit', () => {
    const atCap = {
        id: 5,
        code: 'CRN-1',
        name: 'Crane',
        kind: 'crane',
        status: { value: 'available', label: 'Available' },
        blocking_work_orders_count: 0,
        maintenance_work_orders: [],
        active_operator: { id: 8, name: 'Ben Cruz' },
        hos: {
            operator_id: 8,
            dole_warning: true,
            fatigue_status: 'critical',
            hours_elapsed: 12.2,
        },
    } as unknown as AssetViewModel;
    const icons = (
        todayJobs: DispatchJobViewModel[],
        tomorrowJobs: DispatchJobViewModel[],
    ) =>
        buildManagerDoNow(
            {
                activeSosIncidents: [],
                assets: [atCap],
                approvals: [],
                fuelRequests: [],
                capabilities: {} as WorkspaceCapabilities,
                todayJobs,
                tomorrowJobs,
                gptRecommendations: [],
                canDecideAi: false,
                availableSections: ['overview', 'dispatch', 'assets'],
            },
            now,
        ).map((item) => item.key);

    it('ranks above jobs that only need crew tomorrow, and below today’s', () => {
        const tomorrow = job(2, {
            scheduled_start: at(14, 8),
            scheduled_end: at(14, 12),
        });

        expect(icons([job(1)], [tomorrow])).toEqual([
            'readiness-1',
            'hours-5',
            'readiness-2',
        ]);
    });
});
