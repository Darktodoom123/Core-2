import { Power } from 'lucide-react';
import { PauseAiDialog } from '@/components/dashboards/admin/pause-ai-dialog';
import { Button } from '@/components/ui';
import { ContextBand } from '@/components/ui/surface';
import { AcceptGptModal, RejectGptModal } from './gpt-decision-modals';
import { GptGovernanceAlerts, GptUsageAndCost } from './gpt-governance-summary';
import { GptHistorySection } from './gpt-history-section';
import { GptPendingQueue } from './gpt-pending-queue';
import { GptRecommendationDrawer } from './gpt-recommendation-drawer';
import type { GptRecommendationsSurfaceProps } from './gpt-recommendations-surface-props';
import { useGptRecommendationsSurface } from './use-gpt-recommendations-surface';

function statusTitle(paused: boolean | undefined): string {
    if (paused === undefined) {
        return 'AI advice status';
    }

    return paused ? 'AI advice is paused' : 'AI advice is running';
}

export function GptRecommendationsSurface(
    props: GptRecommendationsSurfaceProps,
) {
    // React Compiler cannot compile the try/finally blocks in useGptRecommendationsSurface, so this
    // surface has never been memoised. Keep it opted out until memoisation is tested here.
    'use no memo';

    const state = useGptRecommendationsSurface(props);
    const {
        selectedForAccept,
        setSelectedForAccept,
        selectedForReject,
        setSelectedForReject,
        modalTrigger,
        telemetry,
        togglingCircuitBreaker,
        circuitBreakerError,
        confirmingPause,
        setConfirmingPause,
        setCircuitBreaker,
    } = state;

    return (
        <div className="workspace-width-contained">
            <ContextBand
                label="AI advice"
                className="px-4 py-3 sm:px-5 lg:px-7"
            >
                <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="text-xl font-semibold text-ink">
                            {statusTitle(telemetry?.circuit_breaker_active)}
                        </h2>
                        <p className="mt-0.5 text-sm text-ink-soft">
                            {telemetry?.circuit_breaker_active
                                ? 'No new AI requests are sent until an administrator resumes it. Existing proposals can still be reviewed.'
                                : 'It only suggests. Nothing is assigned until an Operations Manager accepts it.'}
                        </p>
                    </div>
                    {telemetry && (
                        <Button
                            variant={
                                telemetry.circuit_breaker_active
                                    ? 'primary'
                                    : 'secondary'
                            }
                            onClick={() =>
                                telemetry.circuit_breaker_active
                                    ? void setCircuitBreaker(false)
                                    : setConfirmingPause(true)
                            }
                            disabled={togglingCircuitBreaker}
                        >
                            <Power className="h-4 w-4" aria-hidden="true" />
                            {telemetry.circuit_breaker_active
                                ? togglingCircuitBreaker
                                    ? 'Resuming…'
                                    : 'Resume AI advice'
                                : 'Pause AI advice'}
                        </Button>
                    )}
                </div>
            </ContextBand>

            <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-7">
                <GptGovernanceAlerts state={state} />

                <GptPendingQueue state={state} />

                <GptUsageAndCost state={state} />

                <GptHistorySection state={state} />
            </div>

            <GptRecommendationDrawer state={state} />

            {/* Accept Modal */}
            {selectedForAccept && (
                <AcceptGptModal
                    rec={selectedForAccept}
                    onClose={() => setSelectedForAccept(null)}
                    returnFocusTo={modalTrigger}
                    focusCancel
                />
            )}

            {/* Reject Modal */}
            {selectedForReject && (
                <RejectGptModal
                    rec={selectedForReject}
                    onClose={() => setSelectedForReject(null)}
                    returnFocusTo={modalTrigger}
                />
            )}

            <PauseAiDialog
                open={confirmingPause}
                saving={togglingCircuitBreaker}
                error={confirmingPause ? circuitBreakerError : null}
                onCancel={() => setConfirmingPause(false)}
                onConfirm={(reason) => setCircuitBreaker(true, reason)}
            />
        </div>
    );
}
