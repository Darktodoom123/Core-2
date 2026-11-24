import { cleanup, fireEvent, render } from '@testing-library/react-native/pure';
import React, { act } from 'react';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import { ThemeProvider } from '../theme';
import type { DispatchJob } from '../types/index';

const mockPendingJob: DispatchJob = {
    id: 101,
    reference: 'JOB-2026-0101',
    title: 'Precision Crane Lift',
    client: 'Megawide Construction Corp',
    site: 'Clark International Airport Terminal 2',
    scheduled_start: '2026-09-07T08:00:00Z',
    priority: {
        value: 'priority',
        label: 'Priority',
    },
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    status: {
        value: 'dispatched',
        label: 'Dispatched',
    },
    version: 1,
    my_assignment: {
        id: 55,
        response_status: 'pending',
        response_status_label: 'Pending Response',
        assigned_at: '2026-09-07T07:30:00Z',
    },
    asset_assignments: [
        {
            id: 12,
            operational_asset_id: 101,
            asset_code: 'ALB-CRN-050',
            asset_name: '50T Tadano All-Terrain Crane',
            asset_kind: 'mobile_crane',
        },
    ],
};

const mockAcceptedJob: DispatchJob = {
    id: 102,
    reference: 'JOB-2026-0102',
    title: 'Flyover Girder Installation',
    client: 'DMCI Power & Infra',
    site: 'C-5 Flyover Expansion, Taguig',
    scheduled_start: '2026-09-07T10:00:00Z',
    priority: {
        value: 'routine',
        label: 'Routine',
    },
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    status: {
        value: 'accepted',
        label: 'Accepted',
    },
    version: 2,
    my_assignment: {
        id: 56,
        response_status: 'accepted',
        response_status_label: 'Accepted',
        assigned_at: '2026-09-07T06:00:00Z',
    },
    asset_assignments: [
        {
            id: 13,
            operational_asset_id: 102,
            asset_code: 'ALB-CRN-080',
            asset_name: '80T Liebherr Mobile Crane',
            asset_kind: 'mobile_crane',
        },
    ],
};

describe('DispatchOrdersScreen', () => {
    afterEach(async () => {
        await cleanup();
        jest.clearAllMocks();
    });

    it('renders the shared header with the title and counts, and calls onBack', async () => {
        const onBack = jest.fn();

        const view = await render(
            <DispatchOrdersScreen
                jobs={[mockPendingJob, mockAcceptedJob]}
                onBack={onBack}
            />,
        );

        // Header elements
        expect(view.getByText('Dispatch orders')).toBeTruthy();
        expect(
            view.getByText('1 needs response · 1 scheduled · 0 active'),
        ).toBeTruthy();

        // Press back button
        await act(async () => {
            fireEvent.press(view.getByTestId('dispatch-back-btn'));
        });
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('frame 19: names the unit and open orders in the header strip', async () => {
        const view = await render(
            <DispatchOrdersScreen jobs={[mockPendingJob]} unitCode="CR-01" />,
        );

        expect(view.getByText('CR-01 · 1 order')).toBeTruthy();
        expect(view.queryByText(/needs response ·/)).toBeNull();
    });

    it('separates replies, scheduled jobs and work under way into their own tabs', async () => {
        const onAccept = jest.fn();
        const onReject = jest.fn();
        const onSelectJob = jest.fn();

        const view = await render(
            <DispatchOrdersScreen
                jobs={[mockPendingJob, mockAcceptedJob]}
                onAcceptAssignment={onAccept}
                onRejectAssignment={onReject}
                onSelectJob={onSelectJob}
            />,
        );

        // By default with pending orders, Needs Response tab is active
        expect(view.getByTestId('intake-tab-pending')).toHaveTextContent(
            'Respond1',
        );
        expect(view.getByTestId('intake-tab-scheduled')).toHaveTextContent(
            'Scheduled1',
        );
        expect(view.getByTestId('intake-tab-active')).toHaveTextContent(
            'Active',
        );
        expect(
            view.getByTestId('intake-tab-active').props.accessibilityLabel,
        ).toContain('0 under way');

        // Pending job item visible with acceptance response actions
        expect(view.getByTestId('dispatch-intake-job-101')).toBeTruthy();
        expect(view.getByTestId('accept-assignment-btn-101')).toBeTruthy();

        // The accepted job that has not started is under Scheduled, alone
        await act(async () => {
            fireEvent.press(view.getByTestId('intake-tab-scheduled'));
        });
        expect(view.getByTestId('dispatch-intake-job-102')).toBeTruthy();
        expect(view.queryByTestId('dispatch-intake-job-101')).toBeNull();

        // Nothing is under way yet
        await act(async () => {
            fireEvent.press(view.getByTestId('intake-tab-active'));
        });
        expect(view.getByText('No work under way')).toBeTruthy();
    });

    it('shows the job first and the reply in the bar under the list', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[mockPendingJob]}
                onAcceptAssignment={jest.fn()}
                onRejectAssignment={jest.fn()}
            />,
        );

        expect(view.getByTestId('dispatch-job-context-101')).toBeTruthy();
        expect(view.getByTestId('dispatch-reply-bar')).toBeTruthy();
    });

    it('shows only the response actions while the assignment waits for a reply', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[mockPendingJob]}
                onAcceptAssignment={jest.fn()}
                onRejectAssignment={jest.fn()}
                onReportDelay={jest.fn()}
                onTransitionStatus={jest.fn()}
            />,
        );

        expect(view.getByTestId('dispatch-reply-bar')).toBeTruthy();
        // A full word, not an abbreviation, for a job waiting on the operator.
        expect(view.getByText('Needs reply')).toBeTruthy();
        expect(view.queryByText(/ACTION REQ/i)).toBeNull();
        expect(view.queryByTestId('action-en-route-btn-101')).toBeNull();
        expect(view.queryByTestId('job-directions-btn-101')).toBeNull();
        expect(view.queryByTestId('report-delay-btn-101')).toBeNull();
    });

    it('accepts pending assignment directly from the response card', async () => {
        const onAccept = jest.fn();

        const view = await render(
            <DispatchOrdersScreen
                jobs={[mockPendingJob]}
                onAcceptAssignment={onAccept}
                onRejectAssignment={jest.fn()}
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('accept-assignment-btn-101'));
        });

        expect(onAccept).toHaveBeenCalledWith(101, 55, 1);
    });

    it('renders empty state when there are no jobs in current filter', async () => {
        const view = await render(
            <DispatchOrdersScreen jobs={[]} onBack={jest.fn()} />,
        );

        expect(view.getByTestId('dispatch-intake-empty')).toBeTruthy();
        expect(view.getByText('No work under way')).toBeTruthy();

        // Switch to pending tab to check pending empty state
        await act(async () => {
            fireEvent.press(view.getByTestId('intake-tab-pending'));
        });
        expect(view.getByText('No orders need a reply')).toBeTruthy();
    });

    it('supports dark HUD mode theme rendering properly', async () => {
        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                <DispatchOrdersScreen
                    jobs={[mockAcceptedJob]}
                    onBack={jest.fn()}
                />
            </ThemeProvider>,
        );

        expect(view.getByText('Dispatch orders')).toBeTruthy();
    });
    it('labels a draft job as not confirmed instead of showing the internal "Draft" status', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[
                    {
                        ...mockAcceptedJob,
                        status: { value: 'draft', label: 'Draft' },
                    },
                ]}
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('intake-tab-scheduled'));
        });
        expect(view.getByText('Not confirmed yet')).toBeTruthy();
        expect(view.queryByText('Draft')).toBeNull();
    });
});
