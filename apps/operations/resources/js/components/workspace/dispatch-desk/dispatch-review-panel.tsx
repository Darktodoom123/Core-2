import { Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    Lock,
    UserCheck,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { JobSosMark } from '@/components/sos/active-sos';
import { DetailPanel, PriorityBadge } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DispatchGptAdvisory } from '@/components/workspace/dispatch-gpt-advisory';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { formatWorkWindow } from '@/lib/formatters';
import {
    acceptsNewAssignments,
    isAdviceExpiredOrStale,
} from '@/lib/gpt-advice';
import { cn } from '@/lib/utils';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    assignUrl,
    currentDelay,
    lateReason,
    declinedNames,
    declinedReasons,
    delayLength,
    deskNextStep,
    lacksPlan,
    deskReadiness,
    dispatchDetailUrl,
    jobGroup,
    missingTag,
    replaceCrewUrl,
    SHOWN_BY_SIDE,
} from './dispatch-desk-helpers';

function adviceHint(
    advice: GptRecommendationViewModel | undefined,
    jobVersion: number,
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

    if (advice.status === 'rejected') {
        return 'Suggestion declined';
    }

    if (advice.status === 'expired' || advice.status === 'stale') {
        return 'Refresh needed';
    }

    if (advice.status !== 'pending_review') {
        return null;
    }

    if (isAdviceExpiredOrStale(advice, jobVersion, now)) {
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

        if (!Number.isFinite(expiresAt)) {
            return;
        }

        const remainingMs = expiresAt - Date.now();
        const delayMs =
            remainingMs <= 0 ? 0 : Math.min(remainingMs + 1, 2_147_483_647);

        const timer = window.setTimeout(() => setNow(Date.now()), delayMs);

        return () => window.clearTimeout(timer);
    }, [advice?.id, advice?.expires_at, advice?.status]);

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

function lifecycleLine(value: string): string | null {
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

    return next ? `Next: ${next[1]}` : 'Final stage';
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
    selectionLoading?: boolean;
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
    selectionLoading = false,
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
                        : selectionLoading
                          ? 'Opening the dispatch…'
                          : 'Select a dispatch'
                }
                emptyMessage={
                    selectionLoading
                        ? 'Its details appear here in a moment.'
                        : 'Clear a filter, or change the date or page, to see it again.'
                }
                closeLabel="Close dispatch details"
                onClose={onClose}
                className="lg:w-full"
            />
        );
    }

    const group = jobGroup(job);
    const terminal = group === 'history';
    // Default suggestions stop at activation; blocker advice can still replace a resource (FR-AI-001/003).
    const showAdvice = capabilities.blocker_resolution_enabled
        ? !terminal
        : acceptsNewAssignments(job);
    const href = dispatchDetailUrl(job, returnTo);
    const pageHref = href.replace(/#.*$/, '');
    const step = deskNextStep(job, conflicts);
    const adviceOpen = adviceOpenFor === job.id;
    const adviceStaleOrExpired = isAdviceExpiredOrStale(
        latestAdvice,
        job.version,
        now,
    );
    const adviceReady =
        latestAdvice?.status === 'pending_review' && !adviceStaleOrExpired;
    const hint = adviceHint(
        latestAdvice,
        job.version,
        now,
        Boolean(capabilities.blocker_resolution_enabled),
    );
    const accepted = job.personnel_assignments.filter(
        (person) => person.response_status.value === 'accepted',
    ).length;
    const checks = group === 'preparation' ? deskReadiness(job, conflicts) : [];
    const ready =
        group === 'preparation' &&
        checks.every((check) =>
            check.id === 'before'
                ? check.state !== 'blocked'
                : check.state === 'done',
        );
    const adviceBadge =
        latestAdvice?.status === 'failed'
            ? {
                  label: 'Unavailable',
                  className: 'bg-warning-soft text-warning-strong',
              }
            : latestAdvice?.status === 'draft' ||
                latestAdvice?.status === 'processing'
              ? {
                    label: 'Checking',
                    className: 'bg-pill-neutral text-ink-soft',
                }
              : latestAdvice?.status === 'rejected'
                ? {
                      label: 'Declined',
                      className: 'bg-pill-neutral text-ink-soft',
                  }
                : adviceStaleOrExpired
                  ? {
                        label: 'Refresh needed',
                        className: 'bg-warning-soft text-warning-strong',
                    }
                  : adviceReady
                    ? {
                          label: 'Suggested',
                          className: 'bg-info-soft text-info',
                      }
                    : {
                          label: 'AI assist',
                          className: 'bg-pill-neutral text-ink-soft',
                      };
    const missingPeopleOrKit = missingTag(job) !== null;
    const declined = declinedNames(job);
    const delay = currentDelay(job);
    // Leaves out what this panel already states: the readiness lines of a job
    // being prepared, or the declined facts of a running one.
    const otherIssues = conflicts.filter((conflict) =>
        group === 'preparation'
            ? !SHOWN_BY_SIDE.includes(conflict.type)
            : conflict.type !== 'response',
    );
    const assignHref = assignUrl(job, returnTo);
    const late = lateReason(job);
    const lifecycle = lifecycleLine(job.status.value);

    // v3 M02 action bar: one gold action, Activate locked with its reason, More.
    const primaryAction = (() => {
        if (declined !== null) {
            return {
                label: 'Replace crew',
                icon: <UserCheck className="h-4 w-4" aria-hidden="true" />,
                onClick: () => router.visit(replaceCrewUrl(job, returnTo)),
            };
        }

        if (missingPeopleOrKit) {
            return {
                label: 'Assign crew & equipment',
                icon: <UserCheck className="h-4 w-4" aria-hidden="true" />,
                onClick: () => router.visit(assignHref),
            };
        }

        if (lacksPlan(job)) {
            return {
                label: 'Add the resource plan',
                onClick: () => router.visit(assignHref),
            };
        }

        if (group === 'preparation' && ready) {
            return {
                label: 'Activate',
                onClick: () => router.visit(`${pageHref}#activate`),
            };
        }

        return {
            label: 'Open dispatch',
            variant: terminal ? ('secondary' as const) : ('primary' as const),
            onClick: () => router.visit(href),
        };
    })();
    const secondaryActions =
        group === 'preparation' && !ready
            ? [
                  {
                      id: 'activate',
                      label: 'Activate',
                      icon: <Lock className="h-4 w-4" aria-hidden="true" />,
                      locked: true,
                      lockedReason:
                          declined !== null
                              ? 'Activate locked until the declined crew is replaced'
                              : missingPeopleOrKit
                                ? 'Activate locked until crew and equipment are saved'
                                : lacksPlan(job)
                                  ? 'Activate locked until the resource plan is recorded'
                                  : 'Activate locked until every check is cleared',
                      onClick: () => undefined,
                  },
              ]
            : [];
    const moreActions =
        primaryAction.label !== 'Open dispatch'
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
                    <JobSosMark jobId={job.id} />
                    {job.priority.value !== 'routine' && (
                        <PriorityBadge
                            priority={job.priority.value}
                            label={job.priority.label}
                        />
                    )}
                    {delay !== null && (
                        <Link
                            href={`/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: returnTo })}#reported-delays`}
                            className="inline-flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong hover:bg-warning-soft/80 focus-visible:ring-2 focus-visible:ring-warning-strong focus-visible:outline-none"
                        >
                            <AlertTriangle
                                className="size-3"
                                aria-hidden="true"
                            />
                            Delayed: {delay.reason_label}, {delayLength(delay)}
                        </Link>
                    )}
                    {late !== null && (
                        <span className="inline-flex w-fit items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong">
                            <Clock className="size-3" aria-hidden="true" />
                            Late: {late}
                        </span>
                    )}
                </>
            }
            title={job.title}
            subtitle={[
                job.site,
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
                    <section aria-label="Next stage">
                        <h3 className="text-xs font-bold text-muted">
                            Next stage
                        </h3>
                        <p className="mt-2 text-xs text-ink-soft">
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
                        {group === 'execution' && declined !== null && (
                            <Fact label="Declined">
                                {`${declined} · ${declinedReasons(job)}`}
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
                                {`${formatWorkWindow(job.cancelled_at ?? null, null)}${job.cancellation_reason ? ` · ${job.cancellation_reason}` : ''}`}
                            </Fact>
                        )}
                        {!terminal && (
                            <Fact label="Next step">{step.label}</Fact>
                        )}
                    </dl>
                )}

                {otherIssues.length > 0 && (
                    <details className="rounded-lg border border-line text-sm">
                        <summary className="cursor-pointer px-3 py-2 font-medium text-ink">
                            {`Problems to fix (${otherIssues.length})`}
                        </summary>
                        <ul className="space-y-2 border-t border-line px-3 py-2">
                            {otherIssues.map((conflict) => (
                                <li key={conflict.id}>
                                    <span className="font-medium text-ink">
                                        {conflict.title}
                                    </span>
                                    <span className="block text-ink-soft">
                                        {conflict.description}{' '}
                                        {conflict.actionRequired}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </details>
                )}

                {showAdvice && (
                    <div className="space-y-3">
                        {/* v3 M02 AI suggestion card: suggestion only, opened with Review →. */}
                        <section
                            aria-label="AI suggestion"
                            className="rounded-xl bg-surface px-3.5 py-3"
                        >
                            <div className="flex items-start gap-2.5">
                                <span
                                    className={cn(
                                        'inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-xs font-semibold',
                                        adviceBadge.className,
                                    )}
                                >
                                    {adviceBadge.label}
                                </span>
                                <p className="min-w-0 pt-0.5 text-[13px] leading-4 font-bold text-ink">
                                    {(adviceReady
                                        ? latestAdvice?.response_summary
                                        : null) ??
                                        hint ??
                                        'Crew and crane suggestion'}
                                </p>
                            </div>
                            <div className="mt-2.5 flex items-end justify-between gap-3">
                                <p className="text-xs leading-[15px] text-ink-soft">
                                    Suggestion only — review and save in the
                                    assignment picker.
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
                                    className="inline-flex min-h-7 shrink-0 items-center rounded-xs text-xs font-bold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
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
