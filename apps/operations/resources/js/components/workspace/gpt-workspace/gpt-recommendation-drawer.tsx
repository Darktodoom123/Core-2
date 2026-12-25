import { X } from 'lucide-react';
import { Button, Drawer } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import {
    isProposalContentHidden,
    recommendationStatusLabel,
    sentenceCase,
} from './gpt-recommendation-helpers';
import { RecommendationDetails } from './recommendation-details';
import type { GptRecommendationsSurfaceState } from './use-gpt-recommendations-surface';

export function GptRecommendationDrawer({
    state,
}: {
    state: GptRecommendationsSurfaceState;
}) {
    // React Compiler cannot compile the try/finally blocks in useGptRecommendationsSurface, so this
    // surface has never been memoised. Keep it opted out until memoisation is tested here.
    'use no memo';

    const { recommendationDetails, closeDetailsDrawer, clockNow } = state;

    return (
        <>
            {recommendationDetails && (
                <Drawer
                    open
                    onClose={closeDetailsDrawer}
                    width="wide"
                    aria-labelledby="gpt-recommendation-drawer-title"
                >
                    <header className="flex items-start justify-between gap-3 border-b border-line bg-surface-subtle/50 px-5 py-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink">
                                    {recommendationStatusLabel(
                                        recommendationDetails,
                                        clockNow,
                                    )}
                                </span>
                                <span className="text-xs text-ink-soft">
                                    Suggested · advisory only
                                </span>
                            </div>
                            <h2
                                id="gpt-recommendation-drawer-title"
                                className="mt-1.5 text-base font-semibold text-ink"
                            >
                                Recommendation #{recommendationDetails.id}
                            </h2>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Dispatch #{recommendationDetails.subject_id} ·{' '}
                                {sentenceCase(recommendationDetails.purpose)}
                            </p>
                        </div>
                        <Button
                            type="button"
                            size="icon"
                            variant="quiet"
                            aria-label="Close details"
                            onClick={closeDetailsDrawer}
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </header>
                    <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
                        <div className="space-y-1 text-xs text-ink-soft">
                            <p>
                                Requested by{' '}
                                {recommendationDetails.requested_by.name}
                                {(recommendationDetails.decided_by?.name ||
                                    recommendationDetails.decided_by_name) &&
                                    ` · decided by ${recommendationDetails.decided_by?.name ?? recommendationDetails.decided_by_name}`}
                            </p>
                            <p>
                                Generated{' '}
                                {recommendationDetails.generated_at
                                    ? formatDateTime(
                                          recommendationDetails.generated_at,
                                      )
                                    : 'time unavailable'}
                                {recommendationDetails.expires_at &&
                                    ` · valid until ${formatDateTime(recommendationDetails.expires_at)}`}
                            </p>
                        </div>
                        {!isProposalContentHidden(
                            recommendationDetails,
                            clockNow,
                        ) &&
                            recommendationDetails.response_summary && (
                                <p className="text-sm leading-relaxed text-ink">
                                    {recommendationDetails.response_summary}
                                </p>
                            )}
                        <RecommendationDetails
                            rec={recommendationDetails}
                            now={clockNow}
                        />
                    </div>
                    <footer className="flex justify-end border-t border-line bg-surface px-5 py-3 shadow-(--shadow-up-2)">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={closeDetailsDrawer}
                        >
                            Close
                        </Button>
                    </footer>
                </Drawer>
            )}
        </>
    );
}
