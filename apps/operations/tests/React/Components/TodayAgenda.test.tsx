import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TodayAgenda } from '@/components/dashboards/today/today-agenda';
import type { DispatchJobViewModel } from '@/types/workspace';

const now = new Date(2026, 10, 13, 14, 0).getTime();

const job = {
    id: 1,
    reference: 'DSP-1',
    title: 'Lift 1',
    client: 'Arcwell',
    site: 'Pier 4',
    status: { value: 'scheduled', label: 'Scheduled' },
    priority: { value: 'routine', label: 'Routine' },
    scheduled_start: new Date(2026, 10, 13, 15, 0).toISOString(),
    scheduled_end: new Date(2026, 10, 13, 18, 0).toISOString(),
    personnel_assignments: [],
    asset_assignments: [],
} as unknown as DispatchJobViewModel;

describe('TodayAgenda', () => {
    afterEach(cleanup);

    it('pairs the Now label with text that flips with the theme', () => {
        render(
            <TodayAgenda
                today={{
                    jobs: [job],
                    status: 'ready',
                    total: 1,
                    truncated: false,
                    refreshing: false,
                    loadedAt: now,
                    error: null,
                    retry: vi.fn(),
                }}
                tomorrow={null}
                now={now}
                sosJobIds={new Set()}
                overlapJobIds={new Set()}
                canOpenDispatch
                onOpenSchedule={vi.fn()}
            />,
        );

        // bg-ink turns near-white in dark mode, so fixed white text vanishes.
        const label = screen.getByText(/^Now /);
        expect(label).toHaveClass('bg-ink', 'text-surface');
        expect(label).not.toHaveClass('text-white');
    });

    describe('tomorrow', () => {
        const tomorrowJob = (
            id: number,
            overrides: Partial<DispatchJobViewModel> = {},
        ) => ({
            ...job,
            id,
            reference: `DSP-${id}`,
            scheduled_start: new Date(2026, 10, 14, 8 + id, 0).toISOString(),
            scheduled_end: new Date(2026, 10, 14, 9 + id, 0).toISOString(),
            attention_causes: [],
            ...overrides,
        });
        const undated = {
            ...job,
            id: 9,
            scheduled_start: null,
            scheduled_end: null,
            attention_causes: ['crew_missing'],
        } as unknown as DispatchJobViewModel;
        const show = (
            jobs: DispatchJobViewModel[] | null,
            { truncated = false, canOpenDispatch = true } = {},
        ) => {
            const onOpenSchedule = vi.fn();
            const base = {
                status: 'ready' as const,
                refreshing: false,
                loadedAt: now,
                error: null,
                retry: vi.fn(),
            };
            render(
                <TodayAgenda
                    today={{ ...base, jobs: [job], total: 1, truncated: false }}
                    tomorrow={
                        jobs && {
                            ...base,
                            jobs,
                            total: jobs.length,
                            truncated,
                        }
                    }
                    now={now}
                    sosJobIds={new Set()}
                    overlapJobIds={new Set()}
                    canOpenDispatch={canOpenDispatch}
                    onOpenSchedule={onOpenSchedule}
                />,
            );

            return onOpenSchedule;
        };

        it('says how many, what is open and who declined, and opens that day', () => {
            const onOpenSchedule = show([
                tomorrowJob(1),
                tomorrowJob(2, { attention_causes: ['equipment_missing'] }),
                tomorrowJob(3, {
                    attention_causes: ['crew_declined', 'crew_missing'],
                    declined_assignments: [
                        { assignment_id: 1, name: 'Noel Castillo' },
                    ],
                } as unknown as Partial<DispatchJobViewModel>),
                undated,
            ]);

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Tomorrow: 3 dispatches, 2 need crew or equipment',
                }),
            );
            expect(onOpenSchedule).toHaveBeenCalledWith('2026-11-14');
            expect(
                screen.getByText('Noel Castillo declined DSP-3'),
            ).toBeInTheDocument();
        });

        it.each([
            [
                'one',
                [tomorrowJob(1, { attention_causes: ['crew_missing'] })],
                'Tomorrow: 1 dispatch, 1 needs crew or equipment',
            ],
            [
                'covered',
                [tomorrowJob(1), tomorrowJob(2)],
                'Tomorrow: 2 dispatches',
            ],
        ])('reads well with %s', (_, jobs, name) => {
            show(jobs);

            expect(screen.getByRole('button', { name })).toBeInTheDocument();
        });

        it('does not give a total it does not have', () => {
            show([tomorrowJob(1), tomorrowJob(2)], { truncated: true });

            expect(
                screen.getByRole('button', {
                    name: 'Tomorrow: more than 2 dispatches',
                }),
            ).toBeInTheDocument();
        });

        it('says when nothing is planned, and stays quiet while not known', () => {
            show([undated]);
            expect(
                screen.getByText('Tomorrow: no dispatches'),
            ).toBeInTheDocument();
            cleanup();
            show(null);
            expect(screen.queryByText(/Tomorrow/)).not.toBeInTheDocument();
        });

        it('is plain text for a role without Dispatch', () => {
            show([tomorrowJob(1)], { canOpenDispatch: false });

            expect(
                screen.getByText('Tomorrow: 1 dispatch'),
            ).toBeInTheDocument();
            expect(screen.queryByRole('button')).not.toBeInTheDocument();
        });
    });
});
