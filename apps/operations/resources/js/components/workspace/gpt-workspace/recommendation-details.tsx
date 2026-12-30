import { Link, usePage } from '@inertiajs/react';
import { AlertCircle, Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CredentialLine } from '@/components/personnel/credential-line';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { Auth } from '@/types/auth';
import type { GptRecommendationViewModel } from '@/types/workspace';
import type { WithCandidateCredential } from '@/types/workspace-planning';
import { isProposalContentHidden } from './gpt-recommendation-helpers';

export function RecommendationDetails({
    rec,
    now,
}: {
    rec: GptRecommendationViewModel;
    now?: number;
}) {
    const { auth } = usePage<{ auth?: Auth }>().props;
    const [mountedAt] = useState(() => Date.now());
    const isAdmin =
        auth?.role === 'system_administrator' ||
        auth?.role === 'admin' ||
        auth?.prototype_role === 'system_administrator';
    const hideContent = isProposalContentHidden(rec, now ?? mountedAt);

    if (rec.purpose === 'dispatch_blocker_resolution') {
        const blocker = rec.recommendation.blocker as
            { code?: string; reasons?: string[] } | undefined;

        if (hideContent) {
            return (
                <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
                    Proposal details are hidden because this suggestion is no
                    longer active.
                </div>
            );
        }

        return (
            <div className="space-y-2 text-xs text-ink-soft">
                <p className="font-medium text-ink">
                    {humanize(blocker?.code ?? 'resource blocker')}
                </p>
                {blocker?.reasons?.[0] && <p>{blocker.reasons[0]}</p>}
                <p>{String(rec.recommendation.summary ?? '')}</p>
                {(rec.blocker_options ?? []).map((option) => (
                    <div
                        key={option.id}
                        className="rounded-lg border border-line p-2"
                    >
                        <p className="font-medium text-ink">
                            {option.candidate_name ??
                                option.candidate_code ??
                                (option.resource_kind === 'personnel'
                                    ? 'Crew member (name not recorded)'
                                    : 'Equipment (name not recorded)')}
                        </p>
                        {(option as WithCandidateCredential)
                            .candidate_credential && (
                            <CredentialLine
                                credential={
                                    (option as WithCandidateCredential)
                                        .candidate_credential!
                                }
                            />
                        )}
                        <p>{option.explanation}</p>
                        {rec.status === 'pending_review' &&
                            !rec.is_expired &&
                            !rec.is_stale && (
                                <Link
                                    href={`/operations/dispatch-jobs/${rec.subject_id}?${new URLSearchParams({ advice_id: String(rec.id), option_id: String(option.id) })}`}
                                    className="rounded-sm font-medium text-ink underline focus-visible:outline-2 focus-visible:outline-focus-ring"
                                >
                                    Review in assignment workflow
                                </Link>
                            )}
                    </div>
                ))}
            </div>
        );
    }

    const recommendation = rec.recommendation ?? {};
    const reasons = Array.isArray(recommendation.reasons)
        ? recommendation.reasons
        : [];
    const assumptions = Array.isArray(recommendation.assumptions)
        ? recommendation.assumptions
        : [];

    return (
        <div className="space-y-2.5 rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
            {hideContent ? (
                <p>
                    Proposal details are hidden because this suggestion is no
                    longer active.
                </p>
            ) : (
                <>
                    {/* Explanation Reasons */}
                    {reasons.length > 0 && (
                        <div>
                            <span className="font-semibold text-ink">
                                Advisory reasons &amp; rationale:
                            </span>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink">
                                {reasons.map((r, i) => (
                                    <li key={i}>{String(r)}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Assumptions */}
                    {assumptions.length > 0 && (
                        <div
                            className={cn(
                                reasons.length > 0 &&
                                    'border-t border-line/60 pt-2',
                            )}
                        >
                            <span className="font-semibold text-ink">
                                Operational assumptions:
                            </span>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-soft">
                                {assumptions.map((a, i) => (
                                    <li key={i}>{String(a)}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {rec.error_message && (
                        <div
                            className="rounded border border-danger/30 bg-danger-soft p-2 text-danger-strong"
                            role="alert"
                        >
                            {rec.error_message}
                        </div>
                    )}

                    {rec.response_summary && !reasons.length && (
                        <div className="border-t border-line/60 pt-2">
                            <span className="font-semibold text-ink">
                                Synthesis summary:
                            </span>{' '}
                            <span className="text-ink">
                                {rec.response_summary}
                            </span>
                        </div>
                    )}
                </>
            )}

            {/* Collapsible Telemetry & Cost Section (Admin / Developer Audit Only) */}
            {isAdmin && (
                <details className="group border-t border-line/60 pt-2">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-medium text-ink-soft hover:text-ink max-md:min-h-11 pointer-coarse:min-h-11">
                        <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink">
                                Admin telemetry:
                            </span>
                            <span className="font-mono">{rec.model}</span>
                            {rec.latency_ms !== null && (
                                <span>· {rec.latency_ms} ms</span>
                            )}
                            {rec.cost_usd !== null && (
                                <span className="font-semibold text-ink">
                                    · ${rec.cost_usd.toFixed(4)}
                                </span>
                            )}
                        </span>
                        <span className="text-xs text-ink-soft transition-transform group-open:rotate-180">
                            ▼
                        </span>
                    </summary>
                    <div className="mt-2.5 grid gap-2 border-t border-line/40 pt-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                            <span className="font-semibold text-ink">
                                Freshness:
                            </span>{' '}
                            {rec.generated_at
                                ? formatDateTime(rec.generated_at)
                                : 'Not generated yet'}
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Model:
                            </span>{' '}
                            <span className="font-mono">{rec.model}</span>
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Latency:
                            </span>{' '}
                            {rec.latency_ms !== null
                                ? `${rec.latency_ms} ms`
                                : '—'}
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Token usage:
                            </span>{' '}
                            {rec.usage
                                ? `${rec.usage.total_tokens.toLocaleString()} tokens (${rec.usage.prompt_tokens} in / ${rec.usage.completion_tokens} out)`
                                : 'Not available'}
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Requested by:
                            </span>{' '}
                            <span>{rec.requested_by.name}</span>
                        </div>
                        <div className="sm:col-span-2 lg:col-span-2">
                            <span className="font-semibold text-ink">
                                Cost / per-request ceiling:
                            </span>{' '}
                            <span className="font-semibold text-ink">
                                {rec.cost_usd !== null
                                    ? `$${rec.cost_usd.toFixed(4)}`
                                    : 'N/A'}
                            </span>{' '}
                            <span className="text-xs text-ink-soft">
                                ($0.05 ceiling per proposal)
                            </span>
                        </div>
                    </div>
                </details>
            )}
        </div>
    );
}

export function Gpt15MinCountdown({
    expiresAt,
    expiresInSeconds,
    onExpire,
}: {
    expiresAt: string | null;
    expiresInSeconds?: number;
    onExpire?: () => void;
}) {
    const [remainingSec, setRemainingSec] = useState<number | null>(() => {
        if (typeof expiresInSeconds === 'number') {
            return Math.max(0, expiresInSeconds);
        }

        if (expiresAt) {
            const diff = Math.floor(
                (new Date(expiresAt).getTime() - Date.now()) / 1000,
            );

            return Math.max(0, diff);
        }

        // No recorded expiry: show nothing rather than an invented timer.
        return null;
    });

    useEffect(() => {
        if (remainingSec === null || remainingSec <= 0) {
            if (remainingSec === 0) {
                onExpire?.();
            }

            return;
        }

        const interval = window.setInterval(() => {
            setRemainingSec((prev) => {
                if (prev === null) {
                    return null;
                }

                const next = Math.max(0, prev - 1);

                if (next === 0) {
                    onExpire?.();
                }

                return next;
            });
        }, 1000);

        return () => window.clearInterval(interval);
    }, [onExpire, remainingSec]);

    if (remainingSec === null) {
        return null;
    }

    const isUrgent = remainingSec < 180; // under 3 mins
    const hours = Math.floor(remainingSec / 3600);
    const mins = Math.floor((remainingSec % 3600) / 60);
    const secs = remainingSec % 60;
    const remaining =
        hours > 0
            ? `${hours} h ${mins} m`
            : `${mins}:${secs < 10 ? `0${secs}` : secs}`;

    if (remainingSec === 0) {
        return (
            <span className="inline-flex items-center gap-1 rounded bg-danger-soft px-2 py-1 text-xs font-semibold text-danger-strong">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Proposal expired
            </span>
        );
    }

    return (
        <div
            className={cn(
                'flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold shadow-2xs',
                isUrgent
                    ? 'bg-danger-soft text-danger-strong'
                    : 'bg-warning-soft text-warning-strong',
            )}
            title="Proposals must be decided before they expire"
        >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">Expires in {remaining}</span>
        </div>
    );
}
