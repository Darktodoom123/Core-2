import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AssignmentSummary } from '@/components/dispatch-detail/assignment-summary';
import { CurrentAssignments } from '@/components/dispatch-detail/current-assignments';
import { DispatchAdvisoryCard } from '@/components/workspace/dispatch-advisory-card';
import { DispatchBlockerAdvisory } from '@/components/workspace/dispatch-blocker-advisory';
import { PendingRecommendationCard } from '@/components/workspace/gpt-workspace/pending-recommendation-card';
import { RecommendationDetails } from '@/components/workspace/gpt-workspace/recommendation-details';
import { person } from '../support/assign-page';

const certificate = {
    name: 'TESDA NC II Mobile Crane Operation',
    kind_label: 'Operator certification',
    status: 'valid',
    expires_at: '2099-03-04',
    expires_soon: false,
};
const LINE = /TESDA NC II Mobile Crane Operation · valid until .*2099/;

const recommendation = {
    id: 1,
    subject_id: 10,
    subject_type: 'dispatch_job',
    purpose: 'dispatch_assignment',
    context_hash: 'test',
    status: 'pending_review',
    prompt_summary: null,
    response_summary: 'Crew for the lift.',
    recommendation: {},
    proposed_personnel: [
        {
            user_id: 19,
            name: 'Sarah Jenkins',
            assignment_type: 'crane_operator',
            credential: certificate,
        },
        { user_id: 20, assignment_type: 'driver', credential: null },
    ],
    proposed_assets: [],
    conflicts: [],
    model: 'test',
    cost_usd: null,
    usage: null,
    generated_at: null,
    latency_ms: null,
    purge_at: null,
    expires_at: null,
    is_expired: false,
    is_retryable: false,
    error_message: null,
    retry_url: '/recommendations/1/retry',
    requested_by: { id: 1, name: 'Manager' },
    decided_by: null,
    decided_at: null,
    created_at: null,
    is_advisory: true,
} as any;

const blocker = {
    ...recommendation,
    purpose: 'dispatch_blocker_resolution',
    recommendation: { summary: 'One option.' },
    proposed_personnel: [],
    blocker_options: [
        {
            id: 2,
            candidate_id: 77,
            candidate_credential: certificate,
            resource_kind: 'personnel',
            assignment_type: 'crane_operator',
            explanation: 'Free all day.',
            evidence: { credential: 'valid' },
        },
    ],
};

const job = {
    id: 10,
    version: 3,
    status: { value: 'draft', label: 'Draft' },
    personnel_assignments: [],
    asset_assignments: [],
    requirements: [],
} as any;

describe('the certificate wherever a crew is shown', () => {
    it('is on the AI advice card, with names instead of ids', () => {
        const { container } = render(
            <DispatchAdvisoryCard
                jobId={10}
                recommendation={recommendation}
                automatic
                busy={false}
                canRequest
                canReview
                canRetry
                canViewHistory
                error={null}
                onRequest={vi.fn()}
                onRetry={vi.fn()}
                onReview={vi.fn()}
                onReject={vi.fn()}
            />,
        );

        expect(screen.getByText(LINE)).toBeInTheDocument();
        expect(
            screen.getByText('Crew member (name not recorded)'),
        ).toBeInTheDocument();
        expect(container).not.toHaveTextContent(/#(19|20)\b/);
        expect(container.innerHTML).not.toMatch(/text-\[(9|10|11)px\]/);
    });

    it('is on the suggestion waiting for review', () => {
        const { container } = render(
            <PendingRecommendationCard
                rec={recommendation}
                now={Date.now()}
                capabilities={{} as any}
                onAccept={vi.fn()}
                onReject={vi.fn()}
            />,
        );

        expect(screen.getByText(LINE)).toBeInTheDocument();
        expect(container).not.toHaveTextContent(/User #/);
    });

    it('is on a blocker option, in place of the bare state', () => {
        render(
            <DispatchBlockerAdvisory
                job={job}
                recommendations={[blocker]}
                capabilities={{} as any}
            />,
        );

        expect(screen.getByText(LINE)).toBeInTheDocument();
        expect(screen.queryByText('Credential:')).toBeNull();
        expect(
            screen.getByRole('link', {
                name: /Review crew member \(name not recorded\)/i,
            }),
        ).toBeInTheDocument();
    });

    it('is in the advice details', () => {
        const { container } = render(
            <RecommendationDetails rec={blocker} now={Date.now()} />,
        );

        expect(screen.getByText(LINE)).toBeInTheDocument();
        expect(container).not.toHaveTextContent(/#77/);
    });

    it('is on saved crew, with its name, and not called expired too early', () => {
        render(
            <CurrentAssignments
                job={{
                    ...job,
                    personnel_assignments: [
                        {
                            id: 1,
                            user_id: 2,
                            name: 'Noel Castillo',
                            type: 'crane_operator',
                            response_status: {
                                value: 'pending',
                                label: 'Waiting',
                            },
                            responded_at: null,
                            response_reason: null,
                            credential: {
                                ...certificate,
                                status: 'expired',
                            },
                        },
                    ],
                }}
                capabilities={{} as any}
                personnelCandidates={[]}
                assetCandidates={[]}
                embedded="personnel"
            />,
        );

        expect(
            screen.getByText(
                /TESDA NC II Mobile Crane Operation · ends .*2099, before this job/,
            ),
        ).toBeInTheDocument();
    });

    it('is on a person picked but not saved', () => {
        render(
            <AssignmentSummary
                job={job}
                capabilities={{} as any}
                checks={[]}
                action={{
                    kind: 'none',
                    label: null,
                    enabled: false,
                    reason: '',
                }}
                activation={{ processing: false } as any}
                formId="form"
                saving={false}
                selectedPersonnel={[person(3, 'Dina Cruz')]}
                selectedAssets={[]}
                onRemovePersonnel={vi.fn()}
                onRemoveAsset={vi.fn()}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        expect(screen.getByText(LINE)).toBeInTheDocument();
    });
});
