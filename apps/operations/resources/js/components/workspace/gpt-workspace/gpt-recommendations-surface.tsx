import { Power } from 'lucide-react';
import { PauseAiDialog } from '@/components/dashboards/admin/pause-ai-dialog';
import { Button } from '@/components/ui';
import { ContextBand } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import { AcceptGptModal, RejectGptModal } from './gpt-decision-modals';
import { GptGovernanceSummary } from './gpt-governance-summary';
import { GptHistorySection } from './gpt-history-section';
import { GptPendingQueue } from './gpt-pending-queue';
import { GptRecommendationDrawer } from './gpt-recommendation-drawer';
import type { GptRecommendationsSurfaceProps } from './gpt-recommendations-surface-props';
import { useGptRecommendationsSurface } from './use-gpt-recommendations-surface';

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
                label="AI advisory governance"
                className="px-4 py-3 sm:px-5 lg:px-7"
            >
                <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h2 className="text-xl font-semibold text-ink">
                                AI advice &amp; governance
                            </h2>
                            {telemetry && (
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                                        telemetry.circuit_breaker_active
                                            ? 'bg-danger-soft text-danger-strong'
                                            : 'border border-line bg-surface-subtle text-success-strong',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'h-1.5 w-1.5 rounded-full',
                                            telemetry.circuit_breaker_active
                                                ? 'bg-danger-solid'
                                                : 'bg-success-strong',
                                        )}
                                    />
                                    {telemetry.circuit_breaker_active
                                        ? 'Paused'
                                        : 'Running'}
                                </span>
                            )}
                        </div>
                        <p className="mt-0.5 text-sm text-ink-soft">
                            Review explainable AI dispatch and resource
                            proposals. All recommendations are purely advisory
                            and require explicit human confirmation to apply.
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
                <GptGovernanceSummary state={state} />

                <GptPendingQueue state={state} />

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
