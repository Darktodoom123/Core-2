import { Link } from '@inertiajs/react';
import { AlertTriangle, ClipboardList, Cpu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import { Button, EmptyState } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DispatchGptAdvisory } from '@/components/workspace/dispatch-gpt-advisory';
import { DispatchStatusTracker } from '@/components/workspace/dispatch-status-tracker';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    deskNextStep,
    deskReadiness,
    dispatchDetailUrl,
    jobGroup,
} from './dispatch-desk-helpers';

function adviceHint(
    advice: GptRecommendationViewModel | undefined,
    now: number,
    blockerResolution: boolean,
): string | null {
    if (!advice) {
        return null;
    }

    if (advice.status === 'draft' || advice.status === 'processing') {
        return 'Checking resources';
    }

    if (advice.status === 'failed') {
        return 'Check unavailable';
    }

    if (advice.status !== 'pending_review') {
        return null;
    }

    const expired =
        advice.is_expired ||
        (advice.expires_at !== null &&
            advice.expires_at !== undefined &&
            Date.parse(advice.expires_at) <= now);

    if (expired || advice.is_stale) {
        return 'Refresh needed';
    }

    return blockerResolution
        ? `${advice.blocker_options?.length ?? 0} options ready`
        : 'Suggestion ready';
}

/** Re-renders when a pending suggestion expires, so its hint stays true. */
function useAdviceClock(advice: GptRecommendationViewModel | undefined) {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!advice?.expires_at || advice.status !== 'pending_review') {
            return;
        }

        const expiresAt = Date.parse(advice.expires_at);

        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            return;
        }

        const timer = window.setTimeout(
            () => setNow(Date.now()),
            expiresAt - Date.now() + 1,
        );

        return () => window.clearTimeout(timer);
    }, [advice?.expires_at, advice?.status]);

    return now;
}

function Fact({ label, children }: { label: string; children: string }) {
    return (
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 py-1.5 text-sm">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="min-w-0 break-words text-ink">{children}</dd>
        </div>
    );
}

export interface DispatchReviewPanelProps {
    job: DispatchJobViewModel | null;
    selectionUnavailable: boolean;
    conflicts: DerivedConflict[];
    returnTo: string;
    recommendations: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
    onClose: () => void;
}

/**
 * The selected dispatch beside the list: what it is, what is ready, and one
 * way into the job page. Shown only while a dispatch is selected.
 */
export function DispatchReviewPanel({
    job,
    selectionUnavailable,
    conflicts,
    returnTo,
    recommendations,
    capabilities,
    onClose,
}: DispatchReviewPanelProps) {
    const [adviceOpenFor, setAdviceOpenFor] = useState<number | null>(null);
    const adviceRef = useRef<HTMLDivElement>(null);
    const purpose = capabilities.blocker_resolution_enabled
        ? 'dispatch_blocker_resolution'
        : 'dispatch_assignment';
    const latestAdvice = recommendations
        .filter(
            (item) => item.subject_id === job?.id && item.purpose === purpose,
        )
        .reduce<GptRecommendationViewModel | undefined>(
            (latest, item) => (!latest || item.id > latest.id ? item : latest),
            undefined,
        );
    const now = useAdviceClock(latestAdvice);

    const closeButton = (
        <Button
            size="iconSm"
            variant="quiet"
            aria-label="Close dispatch details"
            className="hidden shrink-0 lg:inline-flex"
            onClick={onClose}
        >
            <X className="h-4 w-4" aria-hidden="true" />
        </Button>
    );

    if (!job) {
        return (
            <section
                className="min-w-0 bg-surface p-4"
                aria-label="Dispatch details"
            >
                <div className="flex justify-end">{closeButton}</div>
                <EmptyState
                    compact
                    icon={ClipboardList}
                    title={
                        selectionUnavailable
                            ? 'Selected dispatch is outside these results'
                            : 'Select a dispatch'
                    }
                    message="Clear a filter or change page to see it again."
                />
            </section>
        );
    }

    const group = jobGroup(job);
    const terminal = group === 'history';
    const href = dispatchDetailUrl(job, returnTo);
    const pageHref = href.replace(/#.*$/, '');
    const step = deskNextStep(job, conflicts);
    const adviceOpen = adviceOpenFor === job.id;
    const hint = adviceHint(
        latestAdvice,
        now,
        Boolean(capabilities.blocker_resolution_enabled),
    );
    const accepted = job.personnel_assignments.filter(
        (person) => person.response_status.value === 'accepted',
    ).length;

    return (
        <section
            className="min-w-0 space-y-4 bg-surface p-4 sm:p-5"
            aria-label="Dispatch details"
        >
            <header className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-medium tracking-tight text-ink-soft">
                            {job.reference}
                        </span>
                        <CanonicalStatusBadge status={job.status} />
                        {job.priority.value !== 'routine' && (
                            <span
                                className={cn(
                                    'text-xs font-semibold',
                                    job.priority.value === 'emergency'
                                        ? 'text-danger'
                                        : 'text-warning-strong',
                                )}
                            >
                                {job.priority.label}
                            </span>
                        )}
                    </div>
                    {closeButton}
                </div>
                <h2
                    id="dispatch-review-heading"
                    className="text-lg font-semibold tracking-[-0.01em] text-ink"
                >
                    {job.title}
                </h2>
                <p className="text-sm text-ink-soft">{job.client}</p>
                {job.latest_delay && (
                    <Link
                        href={`/operations/dispatch-jobs/${job.id}#reported-delays`}
                        aria-label={`View reported delay for ${job.reference}: ${job.latest_delay.reason_label}${job.latest_delay.estimated_minutes ? `, estimated impact ${job.latest_delay.estimated_minutes} minutes` : ''}`}
                        className="inline-flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong hover:bg-warning-soft/80 focus-visible:ring-2 focus-visible:ring-warning-strong focus-visible:outline-none"
                    >
                        <AlertTriangle className="size-3" aria-hidden="true" />
                        Delay: {job.latest_delay.reason_label}
                        {job.latest_delay.estimated_minutes
                            ? ` +${job.latest_delay.estimated_minutes}m`
                            : ''}
                    </Link>
                )}
            </header>

            <Link
                href={href}
                className={cn(
                    'flex min-h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                    terminal
                        ? 'border border-line-strong bg-surface text-ink hover:bg-surface-subtle'
                        : 'border border-brand-edge bg-brand text-brand-contrast hover:bg-brand-hover',
                )}
            >
                Open dispatch
            </Link>

            <DispatchStatusTracker
                status={job.status.value}
                statusLabel={job.status.label}
                compact
            />

            <dl className="divide-y divide-line/60 border-y border-line/60">
                <Fact label="When">
                    {formatWorkWindow(job.scheduled_start, job.scheduled_end)}
                </Fact>
                <Fact label="Site">{job.site || 'Not recorded'}</Fact>
                {group === 'execution' && (
                    <Fact label="Crew">
                        {job.personnel_assignments.length > 0
                            ? `${job.personnel_assignments.map((person) => person.name).join(', ')} (${accepted} of ${job.personnel_assignments.length} accepted)`
                            : 'None recorded'}
                    </Fact>
                )}
                {group === 'execution' && (
                    <Fact label="Equipment">
                        {job.asset_assignments.length > 0
                            ? job.asset_assignments
                                  .map((asset) => asset.code)
                                  .join(', ')
                            : 'None recorded'}
                    </Fact>
                )}
                {job.status.value === 'completed' && (
                    <Fact label="Completed">
                        {formatWorkWindow(job.completed_at ?? null, null)}
                    </Fact>
                )}
                {job.status.value === 'cancelled' && (
                    <Fact label="Cancelled">
                        {`${formatWorkWindow(job.cancelled_at ?? null, null)}${job.cancellation_reason ? `. ${job.cancellation_reason}` : ''}`}
                    </Fact>
                )}
                {!terminal && <Fact label="Next step">{step.label}</Fact>}
            </dl>

            {group === 'preparation' && (
                <ReadinessChecks
                    checks={deskReadiness(job, conflicts)}
                    pageHref={pageHref}
                    stacked
                />
            )}

            {conflicts.length > 0 && (
                <details className="rounded-lg border border-line text-sm">
                    <summary className="cursor-pointer px-3 py-2 font-medium text-ink">
                        {`Recorded issues (${conflicts.length})`}
                    </summary>
                    <ul className="space-y-2 border-t border-line px-3 py-2">
                        {conflicts.map((conflict) => (
                            <li key={conflict.id}>
                                <span className="font-medium text-ink">
                                    {conflict.title}.
                                </span>{' '}
                                <span className="text-ink-soft">
                                    {conflict.actionRequired}
                                </span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            {!terminal && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            aria-expanded={adviceOpen}
                            aria-controls="dispatch-ai-assistance"
                            onClick={() => {
                                setAdviceOpenFor(adviceOpen ? null : job.id);

                                if (!adviceOpen) {
                                    requestAnimationFrame(() =>
                                        adviceRef.current?.focus({
                                            preventScroll: true,
                                        }),
                                    );
                                }
                            }}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            <Cpu
                                className="h-3.5 w-3.5 text-ink-soft"
                                aria-hidden="true"
                            />
                            AI suggestion
                        </button>
                        {hint && (
                            <span
                                role="status"
                                className="text-xs text-ink-soft"
                            >
                                {hint}
                            </span>
                        )}
                    </div>
                    {adviceOpen && (
                        <div
                            ref={adviceRef}
                            id="dispatch-ai-assistance"
                            tabIndex={-1}
                            className="min-w-0 outline-none"
                        >
                            <DispatchGptAdvisory
                                key={job.id}
                                job={job}
                                recommendations={recommendations}
                                capabilities={capabilities}
                            />
                        </div>
                    )}
                </div>
            )}

            {job.updated_at && (
                <p className="text-xs text-ink-soft">
                    Updated {formatWorkWindow(job.updated_at, null)}
                </p>
            )}
        </section>
    );
}
