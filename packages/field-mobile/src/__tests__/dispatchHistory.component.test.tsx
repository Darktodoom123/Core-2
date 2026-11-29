import {
    fireEvent,
    render,
    waitFor,
    within,
} from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import type { FieldApiClient } from '../services/apiClient';
import { ThemeProvider } from '../theme';
import type { ThemeColors, ThemeMode } from '../theme';
import { darkHudThemeColors, lightThemeColors } from '../theme/tokens';
import type {
    DispatchJob,
    DispatchStatus,
    JobHistoryDetail,
    JobHistoryPage,
} from '../types/index';

const MODES = [
    ['light', lightThemeColors],
    ['dark_hud', darkHudThemeColors],
] as const;

const jobWith = (
    id: number,
    status: DispatchStatus,
    extra: Partial<DispatchJob> = {},
): DispatchJob => ({
    id,
    reference: `JOB-${id}`,
    title: `Lift ${id}`,
    client: 'DMCI',
    site: 'Pier 4',
    scheduled_start: '2026-09-20T12:00:00Z',
    priority: { value: 'routine', label: 'Routine' },
    status: { value: status, label: status },
    version: 1,
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    my_assignment: {
        id: id * 10,
        response_status: 'accepted',
        response_status_label: 'Accepted',
    },
    asset_assignments: [],
    ...extra,
});

const completed = jobWith(21, 'completed', {
    completed_at: '2026-09-26T12:00:00Z',
});
const cancelled = jobWith(22, 'cancelled', {
    cancelled_at: '2026-09-25T12:00:00Z',
});
const pending = jobWith(1, 'dispatched', {
    my_assignment: {
        id: 10,
        response_status: 'pending',
        response_status_label: 'Pending',
    },
});

const fakeApi = (
    pages: Array<JobHistoryPage | Error>,
    details: Array<JobHistoryDetail | Error> = [],
) => {
    const fetchJobHistory = jest.fn<Promise<JobHistoryPage>, [number]>(
        async () => {
            const next = pages.shift() ?? { items: [], nextPage: null };

            if (next instanceof Error) {
                throw next;
            }

            return next;
        },
    );

    const fetchJobHistoryDetail = jest.fn<Promise<JobHistoryDetail>, [number]>(
        async () => {
            const next = details.shift();

            if (!next || next instanceof Error) {
                throw next ?? new Error('no detail');
            }

            return next;
        },
    );

    return {
        api: {
            fetchJobHistory,
            fetchJobHistoryDetail,
        } as unknown as FieldApiClient,
        fetchJobHistory,
        fetchJobHistoryDetail,
    };
};

const renderScreen = (
    mode: ThemeMode,
    jobs: DispatchJob[],
    api?: FieldApiClient,
) =>
    render(
        <ThemeProvider initialMode={mode}>
            <DispatchOrdersScreen
                apiClient={api}
                jobs={jobs}
                onReportDelay={jest.fn()}
                onTransitionStatus={jest.fn()}
            />
        </ThemeProvider>,
    );

type View = Awaited<ReturnType<typeof renderScreen>>;

const openHistory = (view: View) =>
    fireEvent.press(view.getByTestId('intake-tab-history'));

describe.each(MODES)('Dispatch history (%s)', (mode, theme: ThemeColors) => {
    it('splits work into Needs Response, Scheduled, Active and History', async () => {
        const view = await renderScreen(mode, [
            pending,
            jobWith(2, 'accepted'),
            jobWith(3, 'en_route'),
        ]);

        expect(view.getByTestId('intake-tab-pending')).toHaveTextContent(
            'Respond1',
        );
        expect(view.getByTestId('intake-tab-scheduled')).toHaveTextContent(
            'Scheduled1',
        );
        expect(view.getByTestId('intake-tab-active')).toHaveTextContent(
            'Active1',
        );
        expect(view.getByText('History')).toBeTruthy();
        expect(view.queryByText(/All Orders/)).toBeNull();
    });

    it('never lists a finished job under Active', async () => {
        const view = await renderScreen(mode, [
            jobWith(2, 'working'),
            completed,
        ]);

        await fireEvent.press(view.getByTestId('intake-tab-active'));

        expect(view.getByTestId('intake-tab-active')).toHaveTextContent(
            'Active1',
        );
        expect(view.queryByText('JOB-21')).toBeNull();
    });

    it('loads finished jobs from the server as read-only cards with real finish times', async () => {
        const { api, fetchJobHistory } = fakeApi([
            { items: [completed, cancelled], nextPage: null },
        ]);
        const view = await renderScreen(mode, [], api);

        await openHistory(view);

        const done = await view.findByTestId('job-history-card-21');
        expect(fetchJobHistory).toHaveBeenCalledWith(1);
        expect(within(done).getByText('Completed')).toBeTruthy();
        expect(within(done).getByText(/^JOB-21 · Sep 26, /)).toBeTruthy();
        expect(within(done).getByText('Lift 21')).toBeTruthy();
        expect(
            within(view.getByTestId('job-history-card-22')).getByText(
                'Cancelled',
            ),
        ).toBeTruthy();
        expect(
            within(view.getByTestId('job-history-card-22')).getByText(
                /^JOB-22 · Sep 25, /,
            ),
        ).toBeTruthy();
        expect(view.getByText('Last 30 days')).toBeTruthy();
        // One grouped list, not a stack of cards.
        expect(view.getByTestId('job-history-surface')).toBeTruthy();

        for (const id of [
            'job-directions-btn-21',
            'report-delay-btn-21',
            'action-complete-btn-21',
        ]) {
            expect(view.queryByTestId(id)).toBeNull();
        }
    });

    it('colours Completed as success and Cancelled as neutral, never gold', async () => {
        const { api } = fakeApi([
            { items: [completed, cancelled], nextPage: null },
        ]);
        const view = await renderScreen(mode, [], api);

        await openHistory(view);
        await view.findByTestId('job-history-card-21');

        const pill = (id: number) =>
            StyleSheet.flatten(
                view.getByTestId(`job-history-status-${id}`).props.style,
            );

        expect(pill(21).backgroundColor).toBe(theme.successEmeraldLight);
        expect(pill(22).backgroundColor).toBe(theme.surfaceHighlight);
        expect(pill(22).backgroundColor).not.toBe(theme.brandAmber);
    });

    it('labels a missing finish time as the schedule, never as the finish', async () => {
        const { api } = fakeApi([
            { items: [jobWith(23, 'completed')], nextPage: null },
        ]);
        const view = await renderScreen(mode, [], api);

        await openHistory(view);
        const card = await view.findByTestId('job-history-card-23');

        expect(
            within(card).getByText(/^JOB-23 · Scheduled Sep 20/),
        ).toBeTruthy();
        expect(within(card).queryByText(/^JOB-23 · Sep 20, /)).toBeNull();
    });

    it('loads older jobs page by page until the server has no more', async () => {
        const { api, fetchJobHistory } = fakeApi([
            { items: [completed], nextPage: 2 },
            { items: [cancelled], nextPage: null },
        ]);
        const view = await renderScreen(mode, [], api);

        await openHistory(view);
        await view.findByTestId('job-history-card-21');
        await fireEvent.press(view.getByTestId('job-history-load-more'));

        await view.findByTestId('job-history-card-22');
        expect(fetchJobHistory).toHaveBeenLastCalledWith(2);
        expect(view.queryByTestId('job-history-load-more')).toBeNull();
    });

    it('says history did not load, never that there is none, when the server fails', async () => {
        const { api, fetchJobHistory } = fakeApi([
            new Error('offline'),
            { items: [completed], nextPage: null },
        ]);
        const view = await renderScreen(mode, [], api);

        await openHistory(view);

        expect(await view.findByText("Job history didn't load")).toBeTruthy();
        expect(view.queryByText(/No finished jobs/)).toBeNull();

        await fireEvent.press(view.getByTestId('job-history-retry'));
        await view.findByTestId('job-history-card-21');
        expect(fetchJobHistory).toHaveBeenCalledTimes(2);
    });

    it('shows a plain empty state when the server has no finished jobs', async () => {
        const { api } = fakeApi([{ items: [], nextPage: null }]);
        const view = await renderScreen(mode, [], api);

        await openHistory(view);

        await waitFor(() =>
            expect(
                view.getByText('No finished jobs in the last 30 days'),
            ).toBeTruthy(),
        );
    });

    it('opens a finished job to show what happened on it', async () => {
        const { api, fetchJobHistoryDetail } = fakeApi(
            [{ items: [completed], nextPage: null }],
            [
                {
                    job: completed,
                    timeline: [
                        {
                            status: 'accepted',
                            label: 'Accepted',
                            at: '2026-09-26T08:00:00Z',
                        },
                        {
                            status: 'completed',
                            label: 'Completed',
                            at: '2026-09-26T12:00:00Z',
                        },
                    ],
                    delays: [
                        {
                            id: 5,
                            context_label: 'In transit',
                            reason_label: 'Escort vehicle late',
                            estimated_minutes: 20,
                            notes: 'Waited at gate',
                            reported_at: '2026-09-26T09:00:00Z',
                        },
                    ],
                    report: {
                        id: 9,
                        work_summary: 'Set four girders.',
                        remarks: null,
                        ending_meter_value: 1250,
                        meter_type: 'hour_meter',
                        signer_name: 'Engr. Cruz',
                        signer_role: 'Site engineer',
                        signed_at: '2026-09-26T12:05:00Z',
                        submitted_at: '2026-09-26T12:10:00Z',
                    },
                },
            ],
        );
        const view = await renderScreen(mode, [], api);

        await openHistory(view);
        await fireEvent.press(await view.findByTestId('job-history-card-21'));

        const sheet = await view.findByTestId('job-history-detail');
        await within(sheet).findByText('Escort vehicle late');
        expect(fetchJobHistoryDetail).toHaveBeenCalledWith(21);
        expect(within(sheet).getByText('Accepted')).toBeTruthy();
        expect(within(sheet).getAllByText(/^Sep 26/).length).toBeGreaterThan(0);
        expect(within(sheet).getByText(/About 20 min/)).toBeTruthy();
        expect(within(sheet).getByText('Set four girders.')).toBeTruthy();
        expect(
            within(sheet).getByText('JOB-21 · Read-only record'),
        ).toBeTruthy();
        expect(within(sheet).getByText('What happened')).toBeTruthy();
        expect(within(sheet).getByText('Delays')).toBeTruthy();
        expect(within(sheet).getByText('Your completion record')).toBeTruthy();
        expect(within(sheet).getByText('1,250 hrs')).toBeTruthy();
        expect(within(sheet).getByText('Ending meter')).toBeTruthy();
        expect(
            within(sheet).getByText('Engr. Cruz, Site engineer'),
        ).toBeTruthy();
        expect(within(sheet).getByText('Client sign-off')).toBeTruthy();

        for (const id of ['job-directions-btn-21', 'report-delay-btn-21']) {
            expect(within(sheet).queryByTestId(id)).toBeNull();
        }

        await fireEvent.press(
            within(sheet).getByTestId('job-history-detail-close'),
        );
        await waitFor(() =>
            expect(view.queryByTestId('job-history-detail')).toBeNull(),
        );
    });

    it('says plainly when there were no delays and no report from the operator', async () => {
        const { api } = fakeApi(
            [{ items: [completed], nextPage: null }],
            [
                {
                    job: completed,
                    timeline: [],
                    delays: [],
                    report: null,
                },
            ],
        );
        const view = await renderScreen(mode, [], api);

        await openHistory(view);
        await fireEvent.press(await view.findByTestId('job-history-card-21'));

        const sheet = await view.findByTestId('job-history-detail');
        expect(
            await within(sheet).findByText('No delays reported'),
        ).toBeTruthy();
        expect(
            within(sheet).getByText(
                'You did not save a completion record for this job',
            ),
        ).toBeTruthy();
        expect(
            within(sheet).getByText('No status steps recorded'),
        ).toBeTruthy();
    });

    it('reports a failed detail load with a retry, never an empty record', async () => {
        const { api, fetchJobHistoryDetail } = fakeApi(
            [{ items: [completed], nextPage: null }],
            [
                new Error('offline'),
                { job: completed, timeline: [], delays: [], report: null },
            ],
        );
        const view = await renderScreen(mode, [], api);

        await openHistory(view);
        await fireEvent.press(await view.findByTestId('job-history-card-21'));

        const sheet = await view.findByTestId('job-history-detail');
        expect(
            await within(sheet).findByText("Job details didn't load"),
        ).toBeTruthy();
        expect(within(sheet).queryByText('No delays reported')).toBeNull();

        await fireEvent.press(
            within(sheet).getByTestId('job-history-detail-retry'),
        );
        expect(
            await within(sheet).findByText('No delays reported'),
        ).toBeTruthy();
        expect(fetchJobHistoryDetail).toHaveBeenCalledTimes(2);
    });
});
