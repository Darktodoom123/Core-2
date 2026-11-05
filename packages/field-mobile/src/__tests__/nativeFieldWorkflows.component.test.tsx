import {
    cleanup,
    fireEvent,
    render,
    within,
} from '@testing-library/react-native/pure';
import React from 'react';
import { JobListItemCard } from '../components/cards/JobListItemCard';
import type { DispatchJob } from '../types/index';

jest.setTimeout(25000);

describe('Native Field Workflows Component Tests', () => {
    afterEach(async () => {
        await cleanup();
    });

    describe('JobListItemCard (Upgraded Dispatch Card)', () => {
        const mockJob: DispatchJob = {
            id: 101,
            reference: 'DSP-2026-0894',
            client: 'Megawide Construction',
            title: 'Steel Girder Erection',
            site: 'Batangas Port Pier 4 - Alibaton PH',
            site_notes: 'Enter via South Gate pad 2',
            scheduled_start: '2026-08-15T08:00:00Z',
            priority: { value: 'priority', label: 'Priority' },
            status: { value: 'accepted', label: 'Accepted' },
            version: 2,
            requirements: ['50T lift', 'Tandem lift'],
            capabilities: {
                can_respond: true,
                can_update_status: true,
                can_share_location: true,
            },
            asset_assignments: [
                {
                    id: 1,
                    operational_asset_id: 55,
                    asset_code: 'CRN-101',
                    asset_name: 'Liebherr LTM 1050-3.1',
                    asset_kind: 'mobile_crane',
                },
            ],
            personnel_assignments: [],
            my_assignment: {
                id: 42,
                response_status: 'accepted',
                response_status_label: 'Accepted',
            },
        };

        it('renders full job details: reference, title, client, location, equipment, and scope', async () => {
            const view = await render(
                <JobListItemCard
                    job={mockJob}
                    onSelectJob={jest.fn()}
                    onTransitionStatus={jest.fn()}
                />,
            );

            expect(view.getByText('DSP-2026-0894')).toBeTruthy();
            expect(view.getByText('Steel Girder Erection')).toBeTruthy();
            expect(view.getByText('Megawide Construction')).toBeTruthy();
            expect(
                view.getByText('Batangas Port Pier 4 - Alibaton PH'),
            ).toBeTruthy();
            expect(view.getByText('Enter via South Gate pad 2')).toBeTruthy();
            expect(
                view.getByText('CRN-101 · Liebherr LTM 1050-3.1'),
            ).toBeTruthy();
            expect(view.getByText('50T lift')).toBeTruthy();
            expect(view.getByText('Tandem lift')).toBeTruthy();
        });

        it('shows every assigned asset and never fabricates an equipment identity', async () => {
            const multipleAssetsView = await render(
                <JobListItemCard
                    job={{
                        ...mockJob,
                        asset_assignments: [
                            ...(mockJob.asset_assignments ?? []),
                            {
                                id: 2,
                                operational_asset_id: 56,
                                asset_code: 'TRK-LONG-IDENTIFIER-2026-0042',
                                asset_name:
                                    'Prime Mover with Extendable Low-Bed Trailer',
                                asset_kind: 'truck',
                            },
                        ],
                    }}
                />,
            );

            expect(
                multipleAssetsView.getByText(
                    'CRN-101 · Liebherr LTM 1050-3.1\nTRK-LONG-IDENTIFIER-2026-0042 · Prime Mover with Extendable Low-Bed Trailer',
                ),
            ).toBeTruthy();

            await cleanup();

            const unassignedView = await render(
                <JobListItemCard job={{ ...mockJob, asset_assignments: [] }} />,
            );
            expect(unassignedView.getByText('No unit assigned')).toBeTruthy();
            expect(
                unassignedView.queryByText('CRN-101 · Liebherr LTM 1050-3.1'),
            ).toBeNull();
        });

        it('handles direct one-tap assignment acceptance and rejection when pending', async () => {
            const pendingJob: DispatchJob = {
                ...mockJob,
                my_assignment: {
                    id: 99,
                    response_status: 'pending',
                    response_status_label: 'Pending Response',
                },
            };

            const onAccept = jest.fn();
            const onReject = jest.fn();

            const view = await render(
                <JobListItemCard
                    job={pendingJob}
                    onAcceptAssignment={onAccept}
                    onRejectAssignment={onReject}
                />,
            );

            expect(
                view.getByText('Operator assignment requires confirmation'),
            ).toBeTruthy();

            // Accept
            await fireEvent.press(
                view.getByTestId('accept-assignment-btn-101'),
            );
            expect(onAccept).toHaveBeenCalledWith(101, 99, 2);

            // Decline
            await fireEvent.press(
                view.getByTestId('decline-assignment-btn-101'),
            );
            expect(onReject).not.toHaveBeenCalled();

            // "Other" needs the operator's own words before it can be sent.
            await fireEvent.press(view.getByTestId('decline-reason-Other'));
            expect(
                view.getByTestId('decline-reason-confirm').props
                    .accessibilityState?.disabled,
            ).toBe(true);
            await fireEvent.changeText(
                view.getByTestId('decline-reason-note'),
                'Crane license expired',
            );
            await fireEvent.press(view.getByTestId('decline-reason-confirm'));

            expect(onReject).toHaveBeenCalledWith(
                101,
                99,
                'Crane license expired',
                2,
            );
        });

        it('renders clean status badges without in-progress progression buttons for active jobs', async () => {
            // 1. Accepted state
            const acceptedView = await render(
                <JobListItemCard
                    job={{
                        ...mockJob,
                        status: { value: 'accepted', label: 'Accepted' },
                    }}
                />,
            );
            expect(acceptedView.getByText('Accepted')).toBeTruthy();
            expect(
                acceptedView.queryByTestId('action-en-route-btn-101'),
            ).toBeNull();

            await cleanup();

            // 2. En Route state
            const enRouteView = await render(
                <JobListItemCard
                    job={{
                        ...mockJob,
                        status: { value: 'en_route', label: 'En Route' },
                    }}
                />,
            );
            expect(enRouteView.getByText('En Route')).toBeTruthy();
            expect(
                enRouteView.queryByTestId('action-arrive-btn-101'),
            ).toBeNull();

            await cleanup();

            // 3. Arrived state
            const arrivedView = await render(
                <JobListItemCard
                    job={{
                        ...mockJob,
                        status: { value: 'arrived', label: 'Arrived on Site' },
                    }}
                />,
            );
            expect(arrivedView.getByText('Arrived on Site')).toBeTruthy();
            expect(
                arrivedView.queryByTestId('action-start-work-btn-101'),
            ).toBeNull();

            await cleanup();

            // 4. Working state
            const workingView = await render(
                <JobListItemCard
                    job={{
                        ...mockJob,
                        status: { value: 'working', label: 'Working' },
                    }}
                />,
            );
            expect(
                within(
                    workingView.getByTestId('job-status-badge-101'),
                ).getByText('Working'),
            ).toBeTruthy();
            expect(
                workingView.queryByTestId('action-complete-btn-101'),
            ).toBeNull();
        });
    });
});
