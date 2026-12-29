import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApprovalResourceDelta } from '@/components/approvals/approval-resource-delta';
import type { ApprovalViewModel } from '@/types/workspace';

const changes = (
    checks?: ApprovalViewModel['requested_changes']['crane_type_confirmations'],
): ApprovalViewModel['requested_changes'] => ({
    personnel: [{ id: 4, name: 'Felix', assignment_type: 'crane_operator' }],
    assets: [],
    ended_personnel: [],
    ended_assets: [],
    crane_type_confirmations: checks,
});

describe('crane check on an approval request', () => {
    it('tells the approver who was confirmed, for which crane, and on what certificate', () => {
        render(
            <ApprovalResourceDelta
                requestedChanges={changes([
                    {
                        user_id: 4,
                        name: 'Felix',
                        crane_type: 'mobile_cranes+tower_cranes',
                        certificate_names: ['Gantry crane operation'],
                    },
                ])}
            />,
        );

        expect(screen.getByText(/Felix's certificate/)).toHaveTextContent(
            "Felix's certificate (Gantry crane operation) does not name a mobile crane or a tower crane. The requester confirmed they may operate it.",
        );
    });

    it('says nothing on a request without one', () => {
        render(<ApprovalResourceDelta requestedChanges={changes()} />);

        expect(screen.queryByText(/certificate/)).toBeNull();
    });
});
