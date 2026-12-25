import { Clock, Layers, RefreshCw, Cpu } from 'lucide-react';
import { Button } from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import { PendingRecommendationCard } from './pending-recommendation-card';
import type { GptRecommendationsSurfaceState } from './use-gpt-recommendations-surface';

export function GptPendingQueue({
    state,
}: {
    state: GptRecommendationsSurfaceState;
}) {
    // React Compiler cannot compile the try/finally blocks in useGptRecommendationsSurface, so this
    // surface has never been memoised. Keep it opted out until memoisation is tested here.
    'use no memo';

    const {
        capabilities,
        onSectionChange,
        setSelectedForAccept,
        setSelectedForReject,
        setModalTrigger,
        clockNow,
        pending,
        processing,
        pollingStopped,
        refreshRecommendations,
    } = state;

    return (
        <>
            {/* Pending Recommendations Section */}
            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                        <Cpu
                            className="h-5 w-5 text-ink-soft"
                            aria-hidden="true"
                        />
                        Pending human review ({pending.length})
                    </h3>
                </div>

                {pending.length === 0 ? (
                    <SectionCard className="overflow-hidden">
                        <div className="p-6 text-center md:p-8">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-surface-subtle text-ink-soft">
                                <Cpu className="h-6 w-6" aria-hidden="true" />
                            </div>
                            <h4 className="mt-3 text-base font-bold text-ink">
                                No pending AI advisory proposals
                            </h4>
                            <p className="mx-auto mt-1 max-w-lg text-xs text-ink-soft">
                                Operations Managers generate AI advisory
                                proposals directly from the Dispatch Workspace
                                to synthesize crane load requirements, operator
                                certifications, and conflict-free schedules.
                            </p>

                            {onSectionChange && (
                                <div className="mt-6">
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() =>
                                            onSectionChange('dispatch')
                                        }
                                    >
                                        <Layers
                                            className="mr-1.5 h-4 w-4"
                                            aria-hidden="true"
                                        />
                                        Open dispatch workspace
                                    </Button>
                                </div>
                            )}
                        </div>
                    </SectionCard>
                ) : (
                    <div className="grid gap-6 lg:grid-cols-2">
                        {pending.map((rec) => (
                            <PendingRecommendationCard
                                key={rec.id}
                                rec={rec}
                                now={clockNow}
                                capabilities={capabilities}
                                onAccept={() => {
                                    setModalTrigger(
                                        document.activeElement instanceof
                                            HTMLElement
                                            ? document.activeElement
                                            : null,
                                    );
                                    setSelectedForAccept(rec);
                                }}
                                onReject={() => {
                                    setModalTrigger(
                                        document.activeElement instanceof
                                            HTMLElement
                                            ? document.activeElement
                                            : null,
                                    );
                                    setSelectedForReject(rec);
                                }}
                            />
                        ))}
                    </div>
                )}
            </div>
            {/* Processing In-Flight Proposals */}
            {processing.length > 0 && (
                <div className="space-y-3" aria-live="polite">
                    <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                        <Clock
                            className="h-5 w-5 text-ink-soft"
                            aria-hidden="true"
                        />
                        Processing Proposals ({processing.length})
                    </h3>
                    <SectionCard className="space-y-2">
                        {processing.map((rec) => (
                            <div
                                key={rec.id}
                                className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-2.5 last:border-0 last:pb-0"
                            >
                                <div>
                                    <p className="text-sm font-medium text-ink">
                                        Proposal #{rec.id} · Dispatch #
                                        {rec.subject_id}
                                    </p>
                                    <p className="text-xs text-ink-soft">
                                        {rec.status === 'draft'
                                            ? 'Queued for advisory synthesis.'
                                            : 'Evaluating personnel availability, credentials, and asset maintenance…'}
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-3 py-1 text-xs font-semibold text-info-strong">
                                    <RefreshCw
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    {rec.status === 'draft'
                                        ? 'Queued'
                                        : 'Processing AI'}
                                </span>
                            </div>
                        ))}
                    </SectionCard>
                </div>
            )}
            {pollingStopped && (
                <SectionCard className="flex flex-wrap items-center justify-between gap-3 border-warning/30 bg-warning-soft/40">
                    <p className="text-sm text-ink" role="status">
                        Automatic polling stopped. Click below to refresh latest
                        AI proposal status.
                    </p>
                    <Button
                        size="sm"
                        variant="secondary"
                        onClick={refreshRecommendations}
                    >
                        <RefreshCw
                            className="mr-1.5 h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                        Refresh recommendations
                    </Button>
                </SectionCard>
            )}
        </>
    );
}
