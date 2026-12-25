import { AlertCircle, Bot, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import type { GptRecommendationsSurfaceState } from './use-gpt-recommendations-surface';

export function GptGovernanceSummary({
    state,
}: {
    state: GptRecommendationsSurfaceState;
}) {
    // React Compiler cannot compile the try/finally blocks in useGptRecommendationsSurface, so this
    // surface has never been memoised. Keep it opted out until memoisation is tested here.
    'use no memo';

    const {
        telemetry,
        telemetryLoading,
        telemetryError,
        circuitBreakerError,
        setCircuitBreakerError,
        refreshTelemetry,
    } = state;

    return (
        <>
            {/* Circuit Breaker Error Notification */}
            {circuitBreakerError && (
                <div
                    role="alert"
                    className="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger-soft/60 p-4 text-xs font-medium text-danger-strong"
                >
                    <div className="flex items-center gap-2">
                        <AlertCircle
                            className="h-5 w-5 shrink-0 text-danger"
                            aria-hidden="true"
                        />
                        <span>{circuitBreakerError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setCircuitBreakerError(null)}
                        className="inline-flex min-h-7 cursor-pointer items-center rounded px-2 text-xs font-semibold text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                    >
                        Dismiss
                    </button>
                </div>
            )}
            {/* Circuit Breaker Warning if active */}
            {telemetry?.circuit_breaker_active && (
                <div className="flex items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft/60 p-4 text-xs font-medium text-danger-strong">
                    <ShieldAlert className="h-5 w-5 shrink-0" />
                    <div>
                        <strong>AI advice is paused.</strong> No new AI requests
                        are sent until an administrator resumes it. Existing
                        proposals can still be reviewed.
                    </div>
                </div>
            )}
            {/* AI Governance & Spend Telemetry Cards */}
            {telemetry?.blocker_advice && (
                <SectionCard className="mb-3 p-3.5 text-xs text-ink-soft">
                    <span className="font-semibold text-ink">
                        Resource blocker advice this month
                    </span>
                    <p className="mt-1">
                        {telemetry.blocker_advice.generated} prepared ·{' '}
                        {telemetry.blocker_advice.opened} opened ·{' '}
                        {telemetry.blocker_advice.adopted} adopted ·{' '}
                        {telemetry.blocker_advice.edited} edited ·{' '}
                        {telemetry.blocker_advice.resolved} blockers resolved ·{' '}
                        {telemetry.blocker_advice.ready_after_save} ready after
                        save
                    </p>
                    <p className="mt-1">
                        Average time from advice to resolved blocker:{' '}
                        {telemetry.blocker_advice
                            .average_seconds_to_resolution === null
                            ? 'No outcomes yet'
                            : `${telemetry.blocker_advice.average_seconds_to_resolution}s`}{' '}
                        · {telemetry.blocker_advice.no_eligible_option} with no
                        eligible option · {telemetry.blocker_advice.failed}{' '}
                        failed · {telemetry.blocker_advice.stale} stale
                    </p>
                </SectionCard>
            )}
            {telemetry && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                        <span className="text-xs font-medium text-ink-soft">
                            Monthly spend
                        </span>
                        <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                            ${telemetry.monthly_spend_usd.toFixed(2)}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                            Monthly budget: $
                            {telemetry.monthly_budget_ceiling_usd.toFixed(2)}{' '}
                            USD
                        </p>
                    </div>

                    <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                        <span className="text-xs font-medium text-ink-soft">
                            Manager acceptance
                        </span>
                        <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                            {telemetry.acceptance_rate === null
                                ? 'No decisions'
                                : `${telemetry.acceptance_rate}%`}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            {telemetry.accepted_count} accepted,{' '}
                            {telemetry.rejected_count} rejected
                        </p>
                    </div>

                    <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                        <span className="text-xs font-medium text-ink-soft">
                            Monthly token volume
                        </span>
                        <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                            {telemetry.total_tokens.toLocaleString()}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Prompt &amp; completion
                        </p>
                    </div>

                    <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                        <span className="text-xs font-medium text-ink-soft">
                            Average model latency
                        </span>
                        <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                            {telemetry.avg_latency_ms} ms
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Structured inference
                        </p>
                    </div>
                </div>
            )}
            {telemetryLoading && (
                <SectionCard
                    role="status"
                    aria-live="polite"
                    className="p-4 text-sm text-ink-soft"
                >
                    Loading AI governance status…
                </SectionCard>
            )}
            {telemetryError && (
                <SectionCard
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 border-danger/30 p-4"
                >
                    <p className="text-sm text-danger-strong">
                        {telemetryError}
                    </p>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void refreshTelemetry()}
                    >
                        Retry governance status
                    </Button>
                </SectionCard>
            )}
            {/* Informational Guidance Banner */}
            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-subtle p-4">
                <Bot
                    className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft"
                    aria-hidden="true"
                />
                <div className="text-xs text-ink">
                    <span className="font-semibold text-ink">
                        How AI advice works:
                    </span>{' '}
                    it suggests crews and equipment from credentials,
                    availability, and schedule conflicts. Nothing is assigned
                    until a manager accepts it. Proposals expire after 15
                    minutes, and every request has a cost cap.
                </div>
            </div>
        </>
    );
}
