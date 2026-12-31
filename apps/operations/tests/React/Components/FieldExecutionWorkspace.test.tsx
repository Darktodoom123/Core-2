import { router } from '@inertiajs/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FieldExecutionWorkspace } from '@/components/dispatch-detail/field-execution-workspace';
import type { DispatchDetailPageProps } from '@/types/workspace';

const job = {
    id: 7,
    reference: 'EXEC-7001',
    client: 'Northline Construction',
    title: 'Field lift',
    site: 'Pasig City',
    site_notes: null,
    source: null,
    priority: { value: 'routine', label: 'Routine' },
    status: { value: 'working', label: 'Working' },
    scheduled_start: null,
    scheduled_end: null,
    requirements: [],
    version: 2,
    updated_at: '2026-09-08T01:00:00Z',
    personnel_assignments: [
        {
            id: 1,
            user_id: 9,
            name: 'Assigned operator',
            type: 'crane_operator',
            response_status: { value: 'accepted', label: 'Accepted' },
            responded_at: null,
            response_reason: null,
        },
    ],
    asset_assignments: [],
} satisfies DispatchDetailPageProps['job'];

const execution = {
    status: { value: 'working', label: 'Working' },
    updated_at: '2026-09-08T01:00:00Z',
    milestones: [],
    issues: [],
    site: {
        name: 'Pasig City',
        notes: null,
        planned_coordinates: null,
        latest_location: null,
    },
    completion_record: null,
    activity: [],
} satisfies NonNullable<DispatchDetailPageProps['execution']>;

const capabilities = {
    assign_resources: false,
    reassign_resources: false,
    view_assignment_candidates: false,
    activate: false,
    cancel: false,
    reopen: false,
    archive: false,
    restore: false,
};

describe('FieldExecutionWorkspace', () => {
    it('does not say it waits for acceptance once the crew accepted a dispatched job', () => {
        render(
            <FieldExecutionWorkspace
                job={{
                    ...job,
                    status: { value: 'dispatched', label: 'Dispatched' },
                    personnel_assignments: [
                        {
                            ...job.personnel_assignments[0],
                            responded_at: '2026-09-08T06:17:00Z',
                        },
                    ],
                }}
                execution={{
                    ...execution,
                    status: { value: 'dispatched', label: 'Dispatched' },
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByText(
                'Assigned operator accepted. Next, the crew starts the trip to the site.',
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText(/Waiting for/)).not.toBeInTheDocument();
        const accepted = within(
            screen.getByRole('list', { name: 'Field progress' }),
        )
            .getByText('Accepted')
            .closest('li')!;
        expect(accepted).toHaveAttribute('aria-current', 'step');
        expect(accepted).not.toHaveTextContent('Not yet');
        expect(accepted).not.toHaveTextContent('Time not recorded');
    });

    it('keeps a dispatched job waiting while anyone has not answered', () => {
        render(
            <FieldExecutionWorkspace
                job={{
                    ...job,
                    status: { value: 'dispatched', label: 'Dispatched' },
                    personnel_assignments: [
                        ...job.personnel_assignments,
                        {
                            ...job.personnel_assignments[0],
                            id: 2,
                            user_id: 10,
                            name: 'Second operator',
                            response_status: {
                                value: 'pending',
                                label: 'Pending',
                            },
                        },
                    ],
                }}
                execution={{
                    ...execution,
                    status: { value: 'dispatched', label: 'Dispatched' },
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByText(
                'Waiting for Second operator to accept the job in the field app.',
            ),
        ).toBeInTheDocument();
        expect(
            within(screen.getByRole('list', { name: 'Field progress' }))
                .getByText('Accepted')
                .closest('li'),
        ).toHaveTextContent('Not yet');
    });

    it('shows an honest empty evidence state and keeps restricted resources read only', () => {
        render(
            <FieldExecutionWorkspace
                job={job}
                execution={execution}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByText(
                'Work is under way. Next, the crew completes the job and records how it finished.',
            ),
        ).toBeInTheDocument();
        expect(screen.getByTestId('planned-location-name')).toHaveTextContent(
            'Pasig City',
        );
        expect(
            screen.queryByText(/Planned coordinates/),
        ).not.toBeInTheDocument();
        expect(screen.getByText('Site pin not set')).toBeInTheDocument();
        expect(
            screen.queryByRole('group', { name: 'Weather observation' }),
        ).not.toBeInTheDocument();
        // The status is in the page header; it is not repeated here.
        expect(
            document.querySelector('[data-status-pill="true"]'),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText(
                'No shared location is available to you for this dispatch.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Reassign' }),
        ).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Resources' })).toHaveAttribute(
            'href',
            '#assignment-summary',
        );
    });

    it('refreshes the evidence snapshot with the current supporting props', () => {
        const reload = vi.mocked(router.reload);
        reload.mockClear();
        render(
            <FieldExecutionWorkspace
                job={job}
                execution={execution}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Refresh record' }));
        expect(reload).toHaveBeenCalledWith(
            expect.objectContaining({
                only: expect.arrayContaining([
                    'job',
                    'execution',
                    'capabilities',
                    'progression',
                    'personnel_candidates',
                    'asset_candidates',
                ]),
            }),
        );
    });

    it('keeps the recorded snapshot visible when refresh fails and allows a retry', () => {
        const reload = vi.mocked(router.reload);
        reload.mockClear();
        reload.mockImplementationOnce((options) => {
            (options as { onError?: () => void }).onError?.();
        });
        reload.mockImplementationOnce((options) => {
            (options as { onFinish?: () => void }).onFinish?.();
        });

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={execution}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Refresh record' }));
        expect(
            screen.getByText(
                'Refresh failed. Showing the last recorded execution snapshot.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'Work is under way. Next, the crew completes the job and records how it finished.',
            ),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('renders rental handoff evidence panel with operator metrics, signature, and authoritative action', () => {
        const executionWithEvidence = {
            ...execution,
            handoff_evidence: {
                type: 'rental' as const,
                source_id: 42,
                source_reference: 'REN-2026-0042',
                handover_type: 'checkout' as const,
                submitted_at: '2026-09-17T08:30:00Z',
                submitted_by: { id: 9, name: 'Assigned operator' },
                signee_name: 'Jane Customer',
                signee_role: 'Site Supervisor',
                hour_meter: 124.5,
                fuel_percent: 85,
                condition_assessment: 'good' as const,
                condition_notes: 'Clean crane, no hydraulic leaks.',
                damage_noted: true,
                damage_notes: 'Minor scratch on left outrigger pad.',
                photos: [
                    { path: 'rentals/photos/pad.jpg', label: 'Outrigger pad' },
                ],
                signature_path: 'rentals/signatures/sig.png',
                signature_url: 'https://storage.local/sig.png',
                managerial_status: 'reserved',
                managerial_status_label: 'Reserved',
                can_checkout: true,
                can_return: false,
            },
        };

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={executionWithEvidence}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByText(/Rental Handover Evidence \(Checkout\)/),
        ).toBeInTheDocument();
        expect(screen.getByText('REN-2026-0042')).toBeInTheDocument();
        expect(
            screen.getByText(/Jane Customer \(Site Supervisor\)/),
        ).toBeInTheDocument();
        expect(screen.getByText('124.5 hrs')).toBeInTheDocument();
        expect(screen.getByText('85%')).toBeInTheDocument();
        expect(
            screen.getByText('Damage Noted During Handover'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Minor scratch on left outrigger pad.'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: 'Process authoritative checkout',
            }),
        ).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Evidence' })).toHaveAttribute(
            'href',
            '#handoff-evidence',
        );
    });

    it('renders reported delays panel with context, reason, estimated impact, and notes', () => {
        const executionWithDelays = {
            ...execution,
            delays: [
                {
                    id: 101,
                    context: {
                        value: 'transit' as const,
                        label: 'Transit / Travel',
                    },
                    reason: 'traffic',
                    reason_label: 'Heavy Traffic Congestion',
                    estimated_minutes: 45,
                    notes: 'EDSA gridlock due to road re-blocking.',
                    reported_at: '2026-09-17T09:15:00Z',
                    reporter: { id: 9, name: 'Assigned operator' },
                    asset: {
                        id: 12,
                        code: 'CR-001',
                        name: 'Liebherr LTM 1050',
                    },
                },
            ],
            activity: [
                {
                    id: 'delay-101',
                    kind: 'delay' as const,
                    title: 'Delay reported: Heavy Traffic Congestion',
                    detail: 'EDSA gridlock due to road re-blocking.',
                    recorded_at: '2026-09-17T09:15:00Z',
                },
            ],
        };

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={executionWithDelays}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByRole('heading', { name: 'Current delay' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Transit / Travel')).toBeInTheDocument();
        expect(
            screen.getByText('Heavy Traffic Congestion'),
        ).toBeInTheDocument();
        expect(screen.getByText('About 45 min')).toBeInTheDocument();
        expect(
            screen.getByText(/days ago\) by Assigned operator/),
        ).toBeVisible();
        expect(
            screen.getAllByText('EDSA gridlock due to road re-blocking.'),
        ).toHaveLength(2);
        // The second copy is the closed activity log.
        expect(
            document.querySelector('details#execution-activity'),
        ).not.toHaveAttribute('open');
        expect(screen.getByText(/CR-001/)).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: 'Delays (1)' }),
        ).toHaveAttribute('href', '#reported-delays');
    });

    it('lists every step with its recorded time and never invents one', () => {
        render(
            <FieldExecutionWorkspace
                job={job}
                execution={{
                    ...execution,
                    status: { value: 'arrived', label: 'Arrived' },
                    milestones: [
                        {
                            id: 1,
                            status: { value: 'en_route', label: 'En route' },
                            recorded_at: '2026-09-08T01:00:00Z',
                        },
                    ],
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );
        const steps = within(
            screen.getByRole('list', { name: 'Field progress' }),
        ).getAllByRole('listitem');

        expect(steps).toHaveLength(6);
        expect(steps[0]).toHaveTextContent('DispatchedTime not recorded');
        expect(steps[2]).toHaveTextContent(/En route.*09:00/);
        expect(steps[3]).toHaveAttribute('aria-current', 'step');
        expect(steps[3]).toHaveTextContent('Time not recorded');
        expect(steps[4]).toHaveTextContent('WorkingNot yet');
    });

    it("times the Completed step from the job's completion when no milestone did", () => {
        render(
            <FieldExecutionWorkspace
                job={{ ...job, completed_at: '2026-09-08T02:40:00Z' }}
                execution={{
                    ...execution,
                    status: { value: 'completed', label: 'Completed' },
                    milestones: [],
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );
        const steps = within(
            screen.getByRole('list', { name: 'Field progress' }),
        ).getAllByRole('listitem');

        expect(steps[5]).toHaveTextContent(/Completed.*10:40/);
        expect(steps[4]).toHaveTextContent('WorkingTime not recorded');
    });

    it('keeps the newest delay in view and earlier ones closed, and calls them history once completed', () => {
        const delay = (id: number, label: string) => ({
            id,
            context: { value: 'site' as const, label: 'On site' },
            reason: 'other',
            reason_label: label,
            estimated_minutes: null,
            notes: null,
            reported_at: '2026-09-17T09:15:00Z',
            reporter: null,
            asset: null,
        });
        const delays = [delay(2, 'Rain'), delay(1, 'Late permit')];
        const view = (status: { value: string; label: string }) => (
            <FieldExecutionWorkspace
                job={job}
                execution={{ ...execution, status, delays } as never}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />
        );
        const { rerender } = render(
            view({ value: 'working', label: 'Working' }),
        );
        const current = screen.getByRole('list', { name: 'Reported delays' });
        expect(within(current).getAllByRole('listitem')).toHaveLength(1);
        expect(current).toHaveTextContent('Rain');
        expect(
            screen.getByText('1 earlier delay').closest('details'),
        ).not.toHaveAttribute('open');

        rerender(view({ value: 'completed', label: 'Completed' }));
        expect(
            screen.getByRole('heading', { name: 'Reported delays (2)' }),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Finished: time not recorded.'),
        ).toBeInTheDocument();
    });

    it('shows the completion record with meter, sign-off and a link to the full record', () => {
        render(
            <FieldExecutionWorkspace
                job={job}
                execution={{
                    ...execution,
                    status: { value: 'completed', label: 'Completed' },
                    completion_record: {
                        id: 31,
                        author: { id: 9, name: 'Assigned operator' },
                        submitted_at: '2026-09-08T05:00:00Z',
                        work_summary: 'Set two girders on pier 4.',
                        remarks: null,
                        ending_meter_value: 1250,
                        meter_type: 'hour_meter',
                        signer_name: 'Engr. Cruz',
                        signer_role: 'Site engineer',
                        signed_at: '2026-09-08T04:55:00Z',
                        attachments_count: 2,
                    },
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        const panel = screen
            .getByRole('heading', { name: 'Completion record' })
            .closest('section, div[id="completion-record"]') as HTMLElement;
        expect(panel).toHaveTextContent('1,250 hrs');
        expect(panel).toHaveTextContent('Engr. Cruz, Site engineer');
        expect(panel).toHaveTextContent('2 attached');
        expect(panel).toHaveTextContent('Set two girders on pier 4.');
        expect(
            screen.getByRole('link', { name: 'Open the full record' }),
        ).toHaveAttribute('href', '/operations?view=reports&job_report=31');
        expect(
            screen.getByRole('link', { name: 'Completion record' }),
        ).toHaveAttribute('href', '#completion-record');
        expect(
            screen.queryByRole('button', { name: /approve/i }),
        ).not.toBeInTheDocument();
    });

    it('says when a completed job has no completion record, and stays quiet while work is under way', () => {
        const { unmount } = render(
            <FieldExecutionWorkspace
                job={job}
                execution={{
                    ...execution,
                    status: { value: 'completed', label: 'Completed' },
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );
        expect(screen.getByText('No completion record')).toBeInTheDocument();
        unmount();

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={execution}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );
        expect(screen.queryByText('No completion record')).toBeNull();
    });

    it('does not link to raw JSON rental-reservations and separates office return from checkout evidence', () => {
        const postSpy = vi.mocked(router.post);
        postSpy.mockClear();

        const executionWithCheckoutEvidence = {
            ...execution,
            handoff_evidence: {
                type: 'rental' as const,
                source_id: 42,
                source_reference: 'REN-2026-0042',
                handover_type: 'checkout' as const,
                submitted_at: '2026-09-17T08:30:00Z',
                submitted_by: { id: 9, name: 'Assigned operator' },
                signee_name: 'Jane Customer',
                signee_role: 'Site Supervisor',
                hour_meter: 124.5,
                fuel_percent: 85,
                condition_assessment: 'poor' as const,
                condition_notes: 'Pre-existing checkout scratch.',
                damage_noted: true,
                damage_notes: 'Checkout bumper scuff.',
                photos: [],
                signature_path: null,
                signature_url: null,
                managerial_status: 'checked_out',
                managerial_status_label: 'Checked Out',
                can_checkout: false,
                can_return: true,
            },
        };

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={executionWithCheckoutEvidence}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.queryByRole('link', { name: /REN-2026-0042/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', {
                name: 'Process authoritative return',
            }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Record office return…' }),
        );
        fireEvent.change(screen.getByLabelText('Return condition'), {
            target: { value: 'good' },
        });
        fireEvent.change(
            screen.getByLabelText('Return / damage notes (optional)'),
            {
                target: { value: 'Returned clean to base yard.' },
            },
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Confirm office return' }),
        );

        expect(postSpy).toHaveBeenCalledWith(
            '/operations/rental-reservations/42/return',
            {
                condition: ['good'],
                damage_notes: 'Returned clean to base yard.',
            },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('posts return evidence directly when return handover evidence exists and announces validation errors', () => {
        const postSpy = vi.mocked(router.post);
        postSpy.mockClear();
        postSpy.mockImplementationOnce((_url, _data, options) => {
            (
                options as {
                    onError?: (errors: Record<string, string>) => void;
                }
            ).onError?.({
                status: 'Reservation cannot be returned in its current state.',
            });
        });

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={{
                    ...execution,
                    handoff_evidence: {
                        type: 'rental',
                        source_id: 55,
                        source_reference: 'REN-2026-0055',
                        handover_type: 'return',
                        submitted_at: '2026-09-18T16:00:00Z',
                        submitted_by: { id: 9, name: 'Assigned operator' },
                        signee_name: 'Jane Customer',
                        signee_role: 'Site Supervisor',
                        hour_meter: 132.0,
                        fuel_percent: 70,
                        condition_assessment: 'good',
                        condition_notes: 'Returned intact.',
                        damage_noted: false,
                        damage_notes: null,
                        photos: [],
                        signature_path: null,
                        signature_url: null,
                        managerial_status: 'checked_out',
                        managerial_status_label: 'Checked Out',
                        can_checkout: false,
                        can_return: true,
                    },
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Process authoritative return',
            }),
        );

        expect(postSpy).toHaveBeenCalledWith(
            '/operations/rental-reservations/55/return',
            {
                condition: ['good'],
                damage_notes: undefined,
                notes: 'Returned intact.',
            },
            expect.objectContaining({ preserveScroll: true }),
        );
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Reservation cannot be returned in its current state.',
        );
    });

    it('hides report links in CompletionRecordPanel when view_reports capability is false', () => {
        render(
            <FieldExecutionWorkspace
                job={{
                    ...job,
                    asset_assignments: [
                        {
                            id: 3,
                            operational_asset_id: 19,
                            code: 'CRN-19',
                            name: '50T Crane',
                            type: 'crane',
                            kind: 'crane',
                        },
                    ],
                }}
                execution={{
                    ...execution,
                    status: { value: 'completed', label: 'Completed' },
                    completion_record: {
                        id: 31,
                        author: { id: 9, name: 'Assigned operator' },
                        submitted_at: '2026-09-08T05:00:00Z',
                        work_summary: 'Completed lift.',
                        remarks: null,
                        ending_meter_value: 1250,
                        meter_type: 'hour_meter',
                        signer_name: 'Engr. Cruz',
                        signer_role: 'Site engineer',
                        signed_at: '2026-09-08T04:55:00Z',
                        attachments_count: 1,
                    },
                }}
                capabilities={{ ...capabilities, view_reports: false }}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.queryByRole('link', { name: 'Open the full record' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('link', { name: /View asset weekly/ }),
        ).not.toBeInTheDocument();
    });

    it('renders office checkout, return, and cancel controls from rental_control even without handoff_evidence', () => {
        const postSpy = vi.mocked(router.post);
        postSpy.mockClear();
        postSpy.mockImplementation((_url, _data, options) => {
            (
                options as { onSuccess?: () => void; onFinish?: () => void }
            )?.onSuccess?.();
            (
                options as { onSuccess?: () => void; onFinish?: () => void }
            )?.onFinish?.();
        });

        render(
            <FieldExecutionWorkspace
                job={{
                    ...job,
                    source: {
                        id: 88,
                        type: 'rental_reservation',
                        label: 'Rental Reservation',
                        reference: 'REN-2026-0088',
                        status: { value: 'reserved', label: 'Reserved' },
                        fulfillment_mode: 'delivery',
                        location: 'Yard',
                        can_cancel: true,
                    },
                }}
                execution={{
                    ...execution,
                    handoff_evidence: null,
                    rental_control: {
                        reservation_id: 88,
                        reference: 'REN-2026-0088',
                        fulfillment_mode: 'delivery',
                        status: 'reserved',
                        status_label: 'Reserved',
                        has_checkout_evidence: false,
                        has_return_evidence: false,
                        can_checkout: true,
                        can_return: false,
                        can_cancel: true,
                        asset: {
                            id: 4,
                            code: 'CRN-04',
                            name: '50T Crane',
                        },
                    },
                }}
                capabilities={capabilities}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(
            screen.getByText('Awaiting field submission'),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Record office checkout…' }),
        );
        fireEvent.change(screen.getByLabelText('Checkout condition'), {
            target: { value: 'fair' },
        });
        fireEvent.click(
            screen.getByRole('button', { name: 'Confirm office checkout' }),
        );
        expect(postSpy).toHaveBeenCalledWith(
            '/operations/rental-reservations/88/checkout',
            { condition: ['fair'], damage_notes: undefined },
            expect.objectContaining({ preserveScroll: true }),
        );

        fireEvent.click(screen.getByRole('button', { name: 'Cancel rental…' }));
        fireEvent.change(
            screen.getByLabelText('Cancellation reason (required)'),
            {
                target: { value: 'Client postponed project start' },
            },
        );
        fireEvent.click(screen.getByRole('button', { name: 'Cancel rental' }));
        expect(postSpy).toHaveBeenCalledWith(
            '/operations/rental-reservations/88/cancel',
            { reason: 'Client postponed project start' },
            expect.objectContaining({ preserveScroll: true }),
        );
    });
});

describe('FieldExecutionWorkspace blocker advice handoff', () => {
    it('opens the advised replacement already selected on a live dispatch', () => {
        const post = vi.mocked(router.post);
        post.mockClear();
        const candidate = {
            id: 33,
            name: 'Standby operator',
            assignment_type: 'crane_operator',
            assignment_label: 'Crane operator',
            eligible: true,
            reasons: [],
            availability: { value: 'available', label: 'Available' },
            account_status: { value: 'active', label: 'Active' },
            credential: {
                kind: 'crane_operator_license',
                label: 'License valid',
                status: 'valid',
                expires_at: null,
            },
            schedule_conflicts: [],
            already_assigned: false,
        } as unknown as NonNullable<
            DispatchDetailPageProps['advice_prefill']
        >['candidate'];

        render(
            <FieldExecutionWorkspace
                job={job}
                execution={execution}
                capabilities={{
                    ...capabilities,
                    reassign_resources: true,
                    view_assignment_candidates: true,
                }}
                personnelCandidates={[candidate as never]}
                assetCandidates={[]}
                advicePrefill={{
                    advice_id: 5,
                    option_id: 1,
                    action: 'reassign',
                    resource_kind: 'personnel',
                    replace_assignment_id: 1,
                    candidate,
                }}
            />,
        );

        const replace = screen.getByRole('button', {
            name: 'Replace operator',
        });
        expect(replace).toBeEnabled();
        fireEvent.click(replace);
        expect(post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/7/reassign',
            expect.objectContaining({
                advice_id: 5,
                option_id: 1,
                end_personnel_assignment_ids: [1],
            }),
            expect.any(Object),
        );
    });
});
