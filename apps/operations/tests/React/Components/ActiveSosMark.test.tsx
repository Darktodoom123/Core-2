import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import { ActiveSosContext, ActiveSosMark } from '@/components/sos/active-sos';
import { DeskJobTable } from '@/components/workspace/dispatch-desk/desk-job-table';
import { MonthBoard } from '@/components/workspace/dispatch-desk/month-board';
import { WeekBoard } from '@/components/workspace/dispatch-desk/week-board';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch/schedule-board-table';
import { localDateKey } from '@/lib/date-utils';
import type {
    AssetViewModel,
    DispatchDetailPageProps,
    DispatchJobViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';

const incident = (asset: SosIncidentViewModel['asset']) =>
    ({
        id: 'sos-1',
        worker: { id: 9, name: 'Arturo Diaz', phone: null },
        dispatch: {
            id: 40,
            reference: 'DSP-40',
            title: 'Lift',
            site: 'Taguig',
            units: [{ id: 7, code: 'CRN-7', name: 'Crane' }],
        },
        asset,
    }) as unknown as SosIncidentViewModel;

function marks(asset: SosIncidentViewModel['asset']) {
    render(
        <ActiveSosContext.Provider value={[incident(asset)]}>
            <p data-testid="worker">
                <ActiveSosMark workerId={9} />
            </p>
            <p data-testid="other-worker">
                <ActiveSosMark workerId={10} />
            </p>
            <p data-testid="unit">
                <ActiveSosMark assetId={3} jobId={40} />
            </p>
            <p data-testid="picker-unit">
                <ActiveSosMark assetId={7} />
            </p>
            <p data-testid="idle-unit">
                <ActiveSosMark assetId={4} jobId={null} />
            </p>
        </ActiveSosContext.Provider>,
    );

    return (id: string) => screen.getByTestId(id).textContent;
}

describe('ActiveSosMark', () => {
    it('marks the worker and every unit on the job when the phone named no unit', () => {
        const text = marks(null);

        expect(text('worker')).toBe('SOS active');
        expect(text('other-worker')).toBe('');
        expect(text('unit')).toBe('SOS active on this job');
        expect(text('picker-unit')).toBe('SOS active on this job');
        expect(text('idle-unit')).toBe('');
    });

    it('marks only the unit the incident names', () => {
        const text = marks({ id: 4, code: 'CRN-4', name: 'Crane' });

        expect(text('unit')).toBe('');
        expect(text('idle-unit')).toBe('SOS active');
    });

    it('marks the job on every Dispatch view', () => {
        const start = new Date();
        start.setHours(9, 0, 0, 0);
        const job = {
            id: 40,
            reference: 'DSP-40',
            title: 'Lift',
            client: 'Northwind',
            site: 'Taguig',
            status: { value: 'working', label: 'Working' },
            priority: { value: 'routine', label: 'Routine' },
            scheduled_start: start.toISOString(),
            scheduled_end: new Date(start.getTime() + 3_600_000).toISOString(),
            personnel_assignments: [{ id: 1 }],
            asset_assignments: [
                { id: 1, operational_asset_id: 7, code: 'CRN-7' },
            ],
        } as unknown as DispatchJobViewModel;
        const shared = {
            jobs: [job],
            conflicts: [],
            selectedJobId: null,
            onSelectJob: () => {},
        };
        const board = {
            ...shared,
            assets: [],
            date: localDateKey(start),
            toolbar: null,
            pageNote: null,
        };

        render(
            <ActiveSosContext.Provider value={[incident(null)]}>
                <div data-testid="list">
                    <DeskJobTable
                        {...shared}
                        dateKey={null}
                        refreshing={false}
                        empty={null}
                    />
                </div>
                <div data-testid="week">
                    <WeekBoard {...board} />
                </div>
                <div data-testid="day">
                    <ScheduleBoardTable
                        {...shared}
                        assets={[
                            {
                                id: 7,
                                code: 'CRN-7',
                                name: 'Crane',
                                kind: 'crane',
                                is_dispatchable: false,
                                status: {
                                    value: 'available',
                                    label: 'Available',
                                },
                            } as unknown as AssetViewModel,
                        ]}
                        users={[]}
                        derivedConflicts={[]}
                        category="all"
                        conflictsOnly={false}
                        selectedDate={localDateKey(start)}
                    />
                </div>
                <div data-testid="job page">
                    <DispatchDetailHeader
                        job={job as DispatchDetailPageProps['job']}
                    />
                </div>
                <div data-testid="month">
                    <MonthBoard {...board} />
                </div>
            </ActiveSosContext.Provider>,
        );

        for (const view of ['list', 'day', 'week', 'month', 'job page']) {
            expect(screen.getByTestId(view)).toHaveTextContent('SOS');
        }

        // A unit that can't go out is not "Available" on the Day board either.
        expect(screen.getByTestId('day')).toHaveTextContent(
            "Can't be dispatched",
        );
        expect(screen.getByTestId('day')).not.toHaveTextContent('Available');
    });
});
