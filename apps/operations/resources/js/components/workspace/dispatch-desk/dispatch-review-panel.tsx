import { Link, router } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, Lock, UserCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DetailPanel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DispatchGptAdvisory } from '@/components/workspace/dispatch-gpt-advisory';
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

/** The seven lifecycle steps the v3 panel counts ("Draft · step 1 of 7 · next: Scheduled"). */
const LIFECYCLE: ReadonlyArray<[string, string]> = [
    ['draft', 'Draft'],
    ['scheduled', 'Scheduled'],
    ['dispatched', 'Dispatched'],
    ['en_route', 'En route'],
    ['arrived', 'Arrived'],
    ['working', 'Working'],
    ['completed', 'Completed'],
];

function lifecycleLine(value: string, label: string): string | null {
    const lookup =
        value === 'pending_approval'
            ? 'draft'
            : value === 'accepted'
              ? 'dispatched'
              : value;
    const index = LIFECYCLE.findIndex(([step]) => step === lookup);

    if (index === -1) {
        return null;
    }

    const next = LIFECYCLE[index + 1];

    return [
        label,
        `step ${index + 1} of ${LIFECYCLE.length}`,
        next ? `next: ${next[1]}` : null,
    ]
        .filter(Boolean)
        .join(' · ');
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

    if (!job) {
        return (
            <DetailPanel
                mode="docked"
                aria-label="Dispatch details"
                title="Dispatch details"
                state="empty"
                emptyTitle={
                    selectionUnavailable
                        ? 'Selected dispatch is outside these results'
                        : 'Select a dispatch'
                }
                emptyMessage="Clear a filter or change page to see it again."
                closeLabel="Close dispatch details"
                onClose={onClose}
                className="lg:w-full"
            />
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
    const checks = group === 'preparation' ? deskReadiness(job, conflicts) : [];
    const ready =
        group === 'preparation' &&
        checks.every(
            (check) => check.state === 'done' || check.id === 'before',
        );
    const missingPeopleOrKit =
        job.personnel_assignments.length === 0 ||
        job.asset_assignments.length === 0;
    const assignHref = `${pageHref}#assignment-summary`;
    const lifecycle = lifecycleLine(job.status.value, job.status.label);

    // v3 M02 action bar: one gold action, Activate locked with its reason, More.
    const primaryAction =
        group === 'preparation' && missingPeopleOrKit
            ? {
                  label: 'Assign crew & equipment',
                  icon: <UserCheck className="h-4 w-4" aria-hidden="true" />,
                  onClick: () => router.visit(assignHref),
              }
            : group === 'preparation' && ready
              ? {
                    label: 'Activate',
                    onClick: () => router.visit(`${pageHref}#activate`),
                }
              : {
                    label: 'Open dispatch',
                    variant: terminal
                        ? ('secondary' as const)
                        : ('primary' as const),
                    onClick: () => router.visit(href),
                };
    const secondaryActions =
        group === 'preparation' && !ready
            ? [
                  {
                      id: 'activate',
                      label: 'Activate',
                      icon: <Lock className="h-4 w-4" aria-hidden="true" />,
                      locked: true,
                      lockedReason: missingPeopleOrKit
                          ? 'Activate locked until crew + crane are saved'
                          : 'Activate locked until every check is cleared',
                      onClick: () => undefined,
                  },
              ]
            : [];
    const moreActions =
        group === 'preparation'
            ? [
                  {
                      id: 'open',
                      label: 'Open dispatch',
                      onClick: () => router.visit(href),
                  },
              ]
            : [];

    return (
        <DetailPanel
            mode="docked"
            aria-label="Dispatch details"
            referenceId={job.reference}
            status={<CanonicalStatusBadge status={job.status} />}
            primaryAction={primaryAction}
            secondaryActions={secondaryActions}
            moreActions={moreActions}
            moreButtonLabel={`More actions for ${job.reference}`}
            flags={
                <>
                    {job.priority.value !== 'routine' && (
                        <span
                            className={cn(
                                'text-xs font-semibold',
                                job.priority.value === 'emergency'
                                    ? 'text-danger'
                                    : 'text-[#9a3412]',
                            )}
                        >
                            {job.priority.label}
                        </span>
                    )}
                    {job.latest_delay && (
                        <Link
                            href={`/operations/dispatch-jobs/${job.id}#reported-delays`}
                            aria-label={`View reported delay for ${job.reference}: ${job.latest_delay.reason_label}${job.latest_delay.estimated_minutes ? `, estimated impact ${job.latest_delay.estimated_minutes} minutes` : ''}`}
                            className="inline-flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong hover:bg-warning-soft/80 focus-visible:ring-2 focus-visible:ring-warning-strong focus-visible:outline-none"
                        >
                            <AlertTriangle
                                className="size-3"
                                aria-hidden="true"
                            />
                            Delay: {job.latest_delay.reason_label}
                            {job.latest_delay.estimated_minutes
                                ? ` +${job.latest_delay.estimated_minutes}m`
                                : ''}
                        </Link>
                    )}
                </>
            }
            title={job.title}
            subtitle={[
                job.site.split(',')[0],
                formatWorkWindow(job.scheduled_start, job.scheduled_end),
            ]
                .filter(Boolean)
                .join(' · ')}
            closeLabel="Close dispatch details"
            onClose={onClose}
            className="lg:w-full"
        >
            <div className="space-y-4">
                {group === 'preparation' && (
                    <section
                        aria-labelledby={`ready-${job.id}`}
                        className="rounded-xl bg-surface-subtle p-4"
                    >
                        <h3
                            id={`ready-${job.id}`}
                            className="text-xs font-bold text-ink-soft"
                        >
                            Ready to activate?
                        </h3>
                        <ul className="mt-3 space-y-2.5">
                            {checks
                                .filter(
                                    (check) =>
                                        check.id !== 'before' ||
                                        check.state === 'blocked',
                                )
                                .map((check) => (
                                    <li key={check.id} className="flex gap-2.5">
                                        {check.state === 'done' ? (
                                            <CheckCircle2
                                                className="mt-px h-4 w-4 shrink-0 text-success"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <AlertTriangle
                                                className={cn(
                                                    'mt-px h-4 w-4 shrink-0',
                                                    check.state === 'blocked'
                                                        ? 'text-danger'
                                                        : 'text-warning',
                                                )}
                                                aria-hidden="true"
                                            />
                                        )}
                                        <span className="min-w-0">
                                            <span className="block text-sm leading-[17px] font-semibold text-ink">
                                                {check.title}
                                            </span>
                                            <span className="mt-0.5 block text-xs text-ink-soft">
                                                {check.detail}
                                            </span>
                                        </span>
                                    </li>
                                ))}
                        </ul>
                        <a
                            href={pageHref}
                            className="sr-only focus:not-sr-only"
                        >
                            Open the readiness check on the dispatch page
                        </a>
                    </section>
                )}

                {lifecycle && (
                    <section aria-label="Lifecycle">
                        <h3 className="text-xs font-bold text-muted">
                            Lifecycle
                        </h3>
                        <p className="mt-[17px] text-xs text-ink-soft">
                            {lifecycle}
                        </p>
                    </section>
                )}

                {group !== 'preparation' && (
                    <dl className="divide-y divide-divider border-y border-divider">
                        <Fact label="When">
                            {formatWorkWindow(
                                job.scheduled_start,
                                job.scheduled_end,
                            )}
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
                                {formatWorkWindow(
                                    job.completed_at ?? null,
                                    null,
                                )}
                            </Fact>
                        )}
                        {job.status.value === 'cancelled' && (
                            <Fact label="Cancelled">
                                {`${formatWorkWindow(job.cancelled_at ?? null, null)}${job.cancellation_reason ? `. ${job.cancellation_reason}` : ''}`}
                            </Fact>
                        )}
                        {!terminal && (
                            <Fact label="Next step">{step.label}</Fact>
                        )}
                    </dl>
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
                        {/* v3 M02 AI suggestion card: advisory only, opened with Review →. */}
                        <section
                            aria-label="AI suggestion"
                            className="rounded-xl bg-surface px-3.5 py-3"
                        >
                            <div className="flex items-start gap-2.5">
                                <span className="inline-flex h-[22px] shrink-0 items-center rounded-full bg-info-soft px-2 text-xs font-semibold text-info">
                                    Suggested
                                </span>
                                <p className="min-w-0 pt-0.5 text-[13px] leading-4 font-bold text-ink">
                                    {latestAdvice?.response_summary ??
                                        hint ??
                                        'Crew and crane suggestion'}
                                </p>
                            </div>
                            <div className="mt-2.5 flex items-end justify-between gap-3">
                                <p className="text-xs leading-[15px] text-ink-soft">
                                    Advisory only — nothing is applied. You
                                    review and save.
                                    {hint && (
                                        <span role="status" className="sr-only">
                                            {` ${hint}`}
                                        </span>
                                    )}
                                </p>
                                <button
                                    type="button"
                                    aria-expanded={adviceOpen}
                                    aria-controls="dispatch-ai-assistance"
                                    onClick={() => {
                                        setAdviceOpenFor(
                                            adviceOpen ? null : job.id,
                                        );

                                        if (!adviceOpen) {
                                            requestAnimationFrame(() =>
                                                adviceRef.current?.focus({
                                                    preventScroll: true,
                                                }),
                                            );
                                        }
                                    }}
                                    className="shrink-0 text-xs font-bold text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    Review →
                                </button>
                            </div>
                        </section>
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
            </div>
        </DetailPanel>
    );
}
