import { router } from '@inertiajs/react';
import { fireEvent, render, screen } from '@testing-library/react';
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

        expect(screen.getByText(/Current status:/)).toBeInTheDocument();
        expect(screen.getByTestId('planned-location-name')).toHaveTextContent(
            'Pasig City',
        );
        expect(
            screen.queryByText(/Planned coordinates/),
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
        expect(screen.getByText(/Current status:/)).toBeInTheDocument();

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

        expect(screen.getByText(/Reported Delays \(1\)/)).toBeInTheDocument();
        expect(screen.getByText('Transit / Travel')).toBeInTheDocument();
        expect(
            screen.getByText('Heavy Traffic Congestion'),
        ).toBeInTheDocument();
        expect(screen.getByText('+45m estimated impact')).toBeInTheDocument();
        expect(
            screen.getAllByText('EDSA gridlock due to road re-blocking.'),
        ).toHaveLength(2);
        expect(screen.getByText(/CR-001/)).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: 'Delays (1)' }),
        ).toHaveAttribute('href', '#reported-delays');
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
});
