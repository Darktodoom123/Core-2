import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { CredentialLine } from '@/components/personnel/credential-line';
import { Button } from '@/components/ui';
import { keepPageOnFailure } from '@/lib/background-check';
import { formatDateTime, humanize } from '@/lib/formatters';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import type { WithCandidateCredential } from '@/types/workspace-planning';

interface BlockerAdvisoryState {
    requesting: boolean;
    error: string | null;
    pollingStoppedFor: number | null;
}

type BlockerAdvisoryAction =
    | { type: 'REQUEST_START' }
    | { type: 'REQUEST_ERROR'; message: string }
    | { type: 'REQUEST_FINISH' }
    | { type: 'POLLING_STOPPED'; pendingId: number }
    | { type: 'POLLING_RESET' };

function blockerAdvisoryReducer(
    state: BlockerAdvisoryState,
    action: BlockerAdvisoryAction,
): BlockerAdvisoryState {
    switch (action.type) {
        case 'REQUEST_START':
            return {
                requesting: true,
                error: null,
                pollingStoppedFor: null,
            };
        case 'REQUEST_ERROR':
            return { ...state, error: action.message };
        case 'REQUEST_FINISH':
            return { ...state, requesting: false };
        case 'POLLING_STOPPED':
            return { ...state, pollingStoppedFor: action.pendingId };
        case 'POLLING_RESET':
            return { ...state, pollingStoppedFor: null };
    }
}

function normalizeCoverageUrl(rawUrl: string): string {
    try {
        const parsed = new URL(rawUrl, 'http://dispatch.local');

        if (
            parsed.searchParams.get('view') === 'dispatch' &&
            parsed.searchParams.get('dispatch_tab') === 'project-plans'
        ) {
            parsed.searchParams.set('view', 'assign');
            parsed.searchParams.delete('dispatch_tab');
            parsed.searchParams.set('assign_tab', 'coverage');

            return `${parsed.pathname}${parsed.search}${parsed.hash}`;
        }

        return rawUrl;
    } catch {
        return rawUrl;
    }
}

export function DispatchBlockerAdvisory({
    job,
    recommendations,
    capabilities,
}: {
    job: DispatchJobViewModel;
    recommendations: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
}) {
    const page = usePage();
    const [advisoryState, dispatchAdvisory] = useReducer(
        blockerAdvisoryReducer,
        {
            requesting: false,
            error: null,
            pollingStoppedFor: null,
        },
    );
    const { requesting, error, pollingStoppedFor } = advisoryState;
    const [clockNow, setClockNow] = useState(() => Date.now());
    const rec = useMemo(
        () =>
            recommendations
                .filter(
                    (item) =>
                        item.subject_type === 'dispatch_job' &&
                        item.subject_id === job.id &&
                        item.purpose === 'dispatch_blocker_resolution',
                )
                .reduce<GptRecommendationViewModel | undefined>(
                    (latest, item) =>
                        !latest || item.id > latest.id ? item : latest,
                    undefined,
                ),
        [job.id, recommendations],
    );
    const isPendingRecommendation =
        rec?.status === 'draft' || rec?.status === 'processing';
    const pending = requesting || isPendingRecommendation;
    const pendingId = rec?.id ?? -job.id;
    const pollingStopped = pending && pollingStoppedFor === pendingId;
    const shouldPoll =
        !requesting && isPendingRecommendation && !pollingStopped;
    const expiresAt = rec?.expires_at ? Date.parse(rec.expires_at) : null;
    const expired =
        rec?.status !== 'accepted' &&
        (Boolean(rec?.is_expired) ||
            (expiresAt !== null &&
                Number.isFinite(expiresAt) &&
                expiresAt <= clockNow));
    const stale =
        rec?.is_stale ||
        (rec?.recommendation.job_version !== undefined &&
            rec.recommendation.job_version !== job.version);
    const ready = rec?.status === 'pending_review' && !expired && !stale;
    const blocker = rec?.recommendation.blocker as
        | {
              code?: string;
              resource_kind?: string;
              action?: string;
              assignment_type?: string;
              reasons?: string[];
          }
        | undefined;
    const resourceLabel = humanize(blocker?.assignment_type ?? 'resource');
    const blockerHeading =
        blocker?.action === 'reassign'
            ? `Replace ${resourceLabel}`
            : blocker?.resource_kind === 'asset'
              ? `Find ${resourceLabel} equipment`
              : `Find a ${resourceLabel}`;

    useEffect(() => {
        if (!rec?.expires_at || rec.status === 'accepted') {
            return;
        }

        const timer = window.setInterval(() => setClockNow(Date.now()), 1_000);

        return () => window.clearInterval(timer);
    }, [rec?.expires_at, rec?.status]);

    useEffect(() => {
        if (!shouldPoll) {
            return;
        }

        let attempts = 0;
        const timer = window.setInterval(() => {
            attempts += 1;
            router.reload({
                only: ['gptRecommendations'],
                ...keepPageOnFailure,
            });

            if (attempts >= 17) {
                window.clearInterval(timer);
                dispatchAdvisory({ type: 'POLLING_STOPPED', pendingId });
            }
        }, 3500);

        return () => window.clearInterval(timer);
    }, [pendingId, shouldPoll]);

    const request = (refresh: boolean) => {
        dispatchAdvisory({ type: 'REQUEST_START' });
        router.post(
            '/operations/gpt-recommendations',
            {
                subject_type: 'dispatch_job',
                subject_id: job.id,
                purpose: 'dispatch_blocker_resolution',
                refresh,
            },
            {
                preserveScroll: true,
                errorBag: `dispatchAdvisory${job.id}`,
                only: ['gptRecommendations', 'errors', 'flash'],
                onError: (errors) =>
                    dispatchAdvisory({
                        type: 'REQUEST_ERROR',
                        message: Object.values(errors).join(' '),
                    }),
                onFinish: () => dispatchAdvisory({ type: 'REQUEST_FINISH' }),
            },
        );
    };
    const retryPending = () => {
        if (rec?.retry_url && capabilities.retry_gpt_recommendation) {
            dispatchAdvisory({ type: 'REQUEST_START' });
            router.post(
                rec.retry_url,
                {},
                {
                    preserveScroll: true,
                    errorBag: `dispatchAdvisory${job.id}`,
                    only: ['gptRecommendations', 'errors', 'flash'],
                    onError: (errors) =>
                        dispatchAdvisory({
                            type: 'REQUEST_ERROR',
                            message: Object.values(errors).join(' '),
                        }),
                    onFinish: () =>
                        dispatchAdvisory({ type: 'REQUEST_FINISH' }),
                },
            );

            return;
        }

        request(true);
    };
    const manualUrl = `/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: page.url })}`;

    return (
        <section
            className="rounded-xl border border-line bg-surface p-4"
            aria-labelledby={`blocker-advice-${job.id}`}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                    id={`blocker-advice-${job.id}`}
                    className="text-sm font-semibold text-ink"
                >
                    {rec?.model === 'rules'
                        ? 'Resource eligibility check'
                        : rec?.status === 'pending_review'
                          ? 'AI-ranked resource options'
                          : 'Resource assistance'}
                </h3>
                {rec && capabilities.view_gpt_governance && (
                    <Link
                        href={`/?view=gpt-recommendations&selected=${rec.id}`}
                        className="inline-flex min-h-11 items-center text-xs text-brand-link underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Advice history
                    </Link>
                )}
            </div>
            {job.project_coverage_url ? (
                <div className="mt-3 space-y-2 text-sm text-ink-soft">
                    <p>
                        Project shift coverage is managed in the project plan.
                        Review open crew slots and asset reservations there.
                    </p>
                    {capabilities.edit_project_plan ? (
                        <Link
                            href={normalizeCoverageUrl(
                                job.project_coverage_url,
                            )}
                            className="inline-flex min-h-11 items-center font-medium text-brand-link underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            Fill coverage
                        </Link>
                    ) : (
                        <p>Ask a project planner to fill coverage.</p>
                    )}
                </div>
            ) : (
                <div className="mt-3 space-y-3 text-sm">
                    {pending ? (
                        <p role="status" className="text-ink-soft">
                            {pollingStopped
                                ? 'Automatic status checks paused. Check status for the latest result.'
                                : 'Checking the current resource blocker…'}
                        </p>
                    ) : ready ? (
                        <>
                            <div>
                                <p className="font-medium text-ink">
                                    {blockerHeading}
                                </p>
                                {blocker?.reasons?.[0] && (
                                    <p className="mt-1 text-ink-soft">
                                        {blocker.reasons[0]}
                                    </p>
                                )}
                                <p className="mt-1 text-ink-soft">
                                    {String(rec?.recommendation.summary ?? '')}
                                </p>
                                {rec?.generated_at && (
                                    <p className="mt-2 text-xs text-ink-soft">
                                        Checked{' '}
                                        {formatDateTime(rec.generated_at)}
                                        {rec.expires_at &&
                                            ` · Valid until ${formatDateTime(rec.expires_at)}`}
                                    </p>
                                )}
                                {rec?.model === 'rules' && (
                                    <p className="mt-1 text-xs text-ink-soft">
                                        Based on recorded eligibility checks; no
                                        AI model was used for this result.
                                    </p>
                                )}
                            </div>
                            {(rec?.blocker_options ?? []).length ? (
                                <div>
                                    <p className="mb-2 text-xs font-medium text-ink-soft">
                                        {(rec?.blocker_options ?? []).length}{' '}
                                        eligible{' '}
                                        {(rec?.blocker_options ?? []).length ===
                                        1
                                            ? 'option'
                                            : 'options'}
                                        {rec?.model !== 'rules'
                                            ? ' · AI ranked'
                                            : ''}
                                    </p>
                                    <ul className="space-y-2">
                                        {rec?.blocker_options?.map((option) => {
                                            const url = `/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ advice_id: String(rec.id), option_id: String(option.id), return_to: page.url })}#assignment-summary`;
                                            const candidateName =
                                                option.candidate_name ??
                                                option.candidate_code ??
                                                (option.resource_kind ===
                                                'personnel'
                                                    ? 'Crew member (name not recorded)'
                                                    : 'Equipment (name not recorded)');
                                            const evidence = option.evidence;
                                            const certificate = (
                                                option as typeof option &
                                                    WithCandidateCredential
                                            ).candidate_credential;

                                            return (
                                                <li
                                                    key={option.id}
                                                    className="rounded-lg border border-line p-3"
                                                >
                                                    <p className="font-medium text-ink">
                                                        {candidateName}
                                                    </p>
                                                    {option.candidate_code && (
                                                        <p className="text-xs text-ink-soft">
                                                            {
                                                                option.candidate_code
                                                            }
                                                        </p>
                                                    )}
                                                    <p className="mt-1 text-xs text-ink-soft">
                                                        {humanize(
                                                            option.assignment_type,
                                                        )}{' '}
                                                        ·{' '}
                                                        {option.resource_kind ===
                                                        'asset'
                                                            ? 'equipment'
                                                            : 'crew'}
                                                    </p>
                                                    <dl className="mt-2 grid gap-1 text-xs text-ink-soft sm:grid-cols-2">
                                                        {option.resource_kind ===
                                                        'personnel' ? (
                                                            <>
                                                                <div>
                                                                    <dt className="inline font-medium text-ink">
                                                                        Availability:{' '}
                                                                    </dt>
                                                                    <dd className="inline">
                                                                        {humanize(
                                                                            evidence?.availability ??
                                                                                'not recorded',
                                                                        )}
                                                                    </dd>
                                                                </div>
                                                                {certificate ? (
                                                                    <div className="sm:col-span-2">
                                                                        <dt className="sr-only">
                                                                            Certificate
                                                                        </dt>
                                                                        <dd>
                                                                            <CredentialLine
                                                                                credential={
                                                                                    certificate
                                                                                }
                                                                            />
                                                                        </dd>
                                                                    </div>
                                                                ) : (
                                                                    <div>
                                                                        <dt className="inline font-medium text-ink">
                                                                            Credential:{' '}
                                                                        </dt>
                                                                        <dd className="inline">
                                                                            {humanize(
                                                                                evidence?.credential ??
                                                                                    'not recorded',
                                                                            )}
                                                                        </dd>
                                                                    </div>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <div>
                                                                <dt className="inline font-medium text-ink">
                                                                    Readiness:{' '}
                                                                </dt>
                                                                <dd className="inline">
                                                                    {humanize(
                                                                        evidence?.readiness ??
                                                                            'not recorded',
                                                                    )}
                                                                </dd>
                                                            </div>
                                                        )}
                                                        <div>
                                                            <dt className="inline font-medium text-ink">
                                                                Schedule:{' '}
                                                            </dt>
                                                            <dd className="inline">
                                                                {evidence?.schedule_conflicts ===
                                                                0
                                                                    ? 'No overlap found'
                                                                    : 'Review in assignments'}
                                                            </dd>
                                                        </div>
                                                    </dl>
                                                    {evidence?.activation_constraints?.map(
                                                        (constraint) => (
                                                            <p
                                                                key={constraint}
                                                                className="mt-2 text-xs font-medium text-warning-strong"
                                                            >
                                                                Before
                                                                activation:{' '}
                                                                {constraint}
                                                            </p>
                                                        ),
                                                    )}
                                                    <p className="mt-2 text-xs text-ink-soft">
                                                        Highlighted check:{' '}
                                                        {option.explanation}
                                                    </p>
                                                    <Link
                                                        href={url}
                                                        aria-label={`Review ${candidateName} for ${humanize(option.assignment_type)}`}
                                                        className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-xs font-medium text-brand-link underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                    >
                                                        Review {candidateName}
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            ) : (
                                <p className="text-ink-soft">
                                    No eligible {resourceLabel} was found.
                                    Review resources manually.
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="text-ink-soft">
                            {rec?.status === 'accepted'
                                ? 'The reviewed option was saved. Check the readiness panel for any remaining blockers.'
                                : rec?.status === 'failed'
                                  ? 'The resource check could not finish. Try again or review assignments manually.'
                                  : rec?.status === 'stale' || stale || expired
                                    ? 'Resources may have changed. Refresh before reviewing an option.'
                                    : 'Request a check for the current dispatch resource blocker.'}
                        </p>
                    )}
                    {error && (
                        <p role="alert" className="text-danger">
                            {error}
                        </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {pollingStopped && (
                            <Button
                                size="sm"
                                variant="secondary"
                                className="min-h-11"
                                onClick={() => {
                                    dispatchAdvisory({ type: 'POLLING_RESET' });
                                    router.reload({
                                        only: ['gptRecommendations'],
                                    });
                                }}
                            >
                                Check status
                            </Button>
                        )}
                        {pending &&
                            rec?.is_retryable &&
                            (capabilities.retry_gpt_recommendation ||
                                capabilities.request_gpt_assistance) && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    className="min-h-11"
                                    disabled={requesting}
                                    onClick={retryPending}
                                >
                                    Retry check
                                </Button>
                            )}
                        {capabilities.request_gpt_assistance && !pending && (
                            <Button
                                size="sm"
                                variant="secondary"
                                className="min-h-11"
                                onClick={() => request(Boolean(rec))}
                            >
                                {rec?.status === 'accepted'
                                    ? 'Check next blocker'
                                    : rec
                                      ? 'Refresh advice'
                                      : 'Check blockers'}
                            </Button>
                        )}
                        <Link
                            href={manualUrl}
                            className="inline-flex min-h-11 items-center text-xs font-medium text-brand-link underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            Review assignments manually
                        </Link>
                    </div>
                </div>
            )}
        </section>
    );
}
