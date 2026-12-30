import { Smartphone } from 'lucide-react';
import { DetailPanel, FuelUrgencyBadge } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { assetTitle } from './fuel-helpers';
import { FuelRequestProgress } from './fuel-request-progress';
import { FuelRejectDialog } from './request-detail/fuel-reject-dialog';
import { FuelRequestAuthorization } from './request-detail/fuel-request-authorization';
import type { FuelRequestDetailProps } from './request-detail/fuel-request-detail-types';
import { FuelRequestDialogs } from './request-detail/fuel-request-dialogs';
import { FuelRequestFacts } from './request-detail/fuel-request-facts';
import { FuelRequestRelated } from './request-detail/fuel-request-related';
import { useFuelRequestDetail } from './request-detail/use-fuel-request-detail';
import { FuelApproveDraftNote } from './use-fuel-approve-draft';

export type {
    FuelReviewDecision,
    FuelRequestDetailProps,
} from './request-detail/fuel-request-detail-types';

/**
 * The selected fuel request beside the list: authorization inset, what was asked
 * for, the action it is waiting for (rendered in DetailPanel's DS4 action bar),
 * its progress, and the refuelling record.
 */
export function FuelRequestDetail(props: FuelRequestDetailProps) {
    const state = useFuelRequestDetail(props);
    const {
        request,
        onClose,
        urgency,
        primaryAction,
        secondaryActions,
        moreActions,
        actionNote,
        hasActionButtons,
    } = state;

    return (
        <>
            <DetailPanel
                mode="docked"
                aria-label="Fuel request details"
                referenceId={request.reference}
                status={
                    <CanonicalStatusBadge status={request.status} size="sm" />
                }
                flags={
                    <>
                        {urgency && urgency.value !== 'normal' && (
                            <FuelUrgencyBadge
                                data-testid="fuel-urgency-badge"
                                urgency={urgency.value}
                                label={urgency.label}
                            />
                        )}
                        {request.submitted_via === 'field_app' && (
                            <span className="inline-flex items-center gap-1 text-xs text-ink-soft">
                                <Smartphone
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                />
                                Field app
                            </span>
                        )}
                    </>
                }
                title={assetTitle(request)}
                closeLabel="Close request details"
                onClose={onClose}
                primaryAction={primaryAction}
                secondaryActions={secondaryActions}
                moreActions={moreActions}
                moreButtonLabel="More request actions"
                customActions={
                    !hasActionButtons && actionNote ? (
                        <div>{actionNote}</div>
                    ) : undefined
                }
                actionNote={hasActionButtons ? actionNote : undefined}
                className="lg:w-full"
            >
                <div className="space-y-4 text-sm">
                    <FuelApproveDraftNote
                        requestId={request.id}
                        dialogOpen={state.activeDialog === 'approve'}
                    />

                    <FuelRequestAuthorization state={state} />

                    <FuelRequestFacts state={state} />

                    <FuelRequestProgress request={request} />

                    <FuelRequestRelated state={state} />
                </div>
            </DetailPanel>

            <FuelRequestDialogs state={state} />

            <FuelRejectDialog state={state} />
        </>
    );
}
