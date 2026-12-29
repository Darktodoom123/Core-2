import { Link, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle,
    ShieldCheck,
    Truck,
    User,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { CredentialLine } from '@/components/personnel/credential-line';
import { Button } from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import { clockTime, humanize } from '@/lib/formatters';
import {
    hasProposedResources as recommendationHasProposedResources,
    normalizeConflicts,
    suggestionPickerUrl,
} from '@/lib/gpt-advice';
import type { Auth } from '@/types/auth';
import type {
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import type { WithCredential } from '@/types/workspace-planning';
import {
    isProposalContentHidden,
    sentenceCase,
} from './gpt-recommendation-helpers';
import {
    Gpt15MinCountdown,
    RecommendationDetails,
} from './recommendation-details';

function CrewCertificate({ person }: { person: object }) {
    const { credential } = person as WithCredential;

    return credential ? (
        <span className="block">
            <CredentialLine credential={credential} />
        </span>
    ) : null;
}

export function PendingRecommendationCard({
    rec,
    now,
    capabilities,
    onAccept,
    onReject,
}: {
    rec: GptRecommendationViewModel;
    now: number;
    capabilities: WorkspaceCapabilities;
    onAccept: () => void;
    onReject: () => void;
}) {
    const { auth } = usePage<{ auth?: Auth }>().props;
    const [expiredByCountdown, setExpiredByCountdown] = useState(false);
    const isAdmin =
        auth?.role === 'system_administrator' ||
        auth?.role === 'admin' ||
        auth?.prototype_role === 'system_administrator';
    const hiddenByState =
        expiredByCountdown || isProposalContentHidden(rec, now);
    const hasProposedResources = recommendationHasProposedResources(rec);
    const conflicts = normalizeConflicts(rec.conflicts);
    const eligibilityCheckedDate = rec.eligibility_checked_at
        ? new Date(rec.eligibility_checked_at)
        : null;
    const validEligibilityCheckedDate =
        eligibilityCheckedDate !== null &&
        !Number.isNaN(eligibilityCheckedDate.getTime())
            ? eligibilityCheckedDate
            : null;

    if (rec.purpose === 'dispatch_blocker_resolution') {
        return (
            <SectionCard
                data-testid={`gpt-recommendation-card-${rec.id}`}
                className="space-y-3 p-5"
            >
                <h4 className="text-sm font-semibold text-ink">
                    Resource blocker advice #{rec.id} · Dispatch #
                    {rec.subject_id}
                </h4>
                <RecommendationDetails rec={rec} />
                {capabilities.decide_gpt_recommendation && (
                    <Button size="sm" variant="secondary" onClick={onReject}>
                        Dismiss advice
                    </Button>
                )}
            </SectionCard>
        );
    }

    return (
        <SectionCard
            data-testid={`gpt-recommendation-card-${rec.id}`}
            className="space-y-4 border-line bg-surface p-5 shadow-sm"
        >
            {/* Header / Purpose & 15-Minute Expiry Countdown */}
            <div className="flex items-start justify-between border-b border-line pb-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-ink">
                            {sentenceCase(rec.purpose)}
                        </span>
                        <span className="text-xs text-ink-soft">
                            Suggested · advisory only
                        </span>
                        {isAdmin && (
                            <span className="font-mono text-xs text-ink-soft">
                                {rec.model}
                            </span>
                        )}
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-ink">
                        Advisory proposal #{rec.id} · Dispatch #{rec.subject_id}
                    </h4>
                </div>

                {/* Expiry countdown indicator */}
                <Gpt15MinCountdown
                    expiresAt={rec.expires_at}
                    expiresInSeconds={rec.expires_in_seconds}
                    onExpire={() => setExpiredByCountdown(true)}
                />
            </div>

            {hiddenByState ? (
                <p className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
                    This proposal is no longer active. Details are hidden;
                    request a fresh suggestion from the dispatch workspace.
                </p>
            ) : (
                <>
                    {/* Prompt context summary */}
                    {rec.prompt_summary && (
                        <div className="rounded-lg bg-surface-subtle p-2.5 text-xs text-ink-soft">
                            <span className="font-semibold text-ink">
                                Prompt context:
                            </span>{' '}
                            {rec.prompt_summary}
                        </div>
                    )}

                    {/* Explainability & Assumptions Details */}
                    <RecommendationDetails rec={rec} now={now} />

                    {/* Proposed Resource Plan */}
                    <div className="space-y-2 text-xs">
                        <h5 className="font-semibold text-ink">
                            Proposed resource plan:
                        </h5>

                        {!hasProposedResources && (
                            <p className="rounded-lg border border-dashed border-line bg-surface p-2.5 text-ink-soft">
                                No crew or equipment was proposed.
                            </p>
                        )}

                        {rec.proposed_personnel &&
                            rec.proposed_personnel.length > 0 && (
                                <div className="space-y-1 rounded-lg border border-line bg-surface p-2.5">
                                    <div className="flex items-center gap-1.5 font-semibold text-ink">
                                        <User
                                            className="h-3.5 w-3.5 text-ink-soft"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Personnel (
                                            {rec.proposed_personnel.length}):
                                        </span>
                                    </div>
                                    <ul className="grid gap-1 pl-4 sm:grid-cols-2">
                                        {rec.proposed_personnel.map(
                                            (p, idx) => (
                                                <li
                                                    key={idx}
                                                    className="text-ink"
                                                >
                                                    <strong className="font-medium">
                                                        {p.name ||
                                                            'Crew member (name not recorded)'}
                                                    </strong>{' '}
                                                    <span className="text-ink-soft">
                                                        (
                                                        {humanize(
                                                            p.assignment_type,
                                                        )}
                                                        {p.role &&
                                                        humanize(p.role) !==
                                                            humanize(
                                                                p.assignment_type,
                                                            )
                                                            ? ` · ${humanize(p.role)}`
                                                            : ''}
                                                        )
                                                    </span>
                                                    <CrewCertificate
                                                        person={p}
                                                    />
                                                </li>
                                            ),
                                        )}
                                    </ul>
                                </div>
                            )}

                        {rec.proposed_assets &&
                            rec.proposed_assets.length > 0 && (
                                <div className="space-y-1 rounded-lg border border-line bg-surface p-2.5">
                                    <div className="flex items-center gap-1.5 font-semibold text-ink">
                                        <Truck
                                            className="h-3.5 w-3.5 text-ink-soft"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Assets ({rec.proposed_assets.length}
                                            ):
                                        </span>
                                    </div>
                                    <ul className="grid gap-1 pl-4 sm:grid-cols-2">
                                        {rec.proposed_assets.map((a, idx) => {
                                            const assetLabel = a.name
                                                ? a.asset_code &&
                                                  a.asset_code !== a.name
                                                    ? `${a.asset_code} · ${a.name}`
                                                    : a.name
                                                : a.asset_code ||
                                                  'Equipment (name not recorded)';

                                            return (
                                                <li
                                                    key={idx}
                                                    className="text-ink"
                                                >
                                                    <strong className="font-medium">
                                                        {assetLabel}
                                                    </strong>{' '}
                                                    <span className="text-ink-soft">
                                                        (
                                                        {humanize(
                                                            a.assignment_type,
                                                        )}
                                                        {a.capacity
                                                            ? ` · ${a.capacity}`
                                                            : ''}
                                                        )
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}
                    </div>

                    {/* Conflict Check Results */}
                    {conflicts.length > 0 ? (
                        <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft/40 p-3 text-xs text-danger-strong">
                            <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <div>
                                <span className="font-semibold">
                                    Conflict warnings:
                                </span>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                    {conflicts.map((c, i) => (
                                        <li key={i}>
                                            {typeof c === 'string'
                                                ? c
                                                : String(
                                                      c.reason ||
                                                          c.message ||
                                                          JSON.stringify(c),
                                                  )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    ) : hasProposedResources && validEligibilityCheckedDate ? (
                        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft/30 px-3 py-2 text-xs text-success-strong">
                            <ShieldCheck
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <span>
                                {`Eligible when checked at ${clockTime(validEligibilityCheckedDate)}; checked again on save.`}
                            </span>
                        </div>
                    ) : hasProposedResources ? (
                        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-soft">
                            <span>
                                Eligibility and schedule conflicts are checked
                                on save.
                            </span>
                        </div>
                    ) : null}
                </>
            )}

            {/* Footer / Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs">
                {isAdmin && (
                    <span className="text-ink-soft">
                        Requested by{' '}
                        <strong className="font-medium text-ink">
                            {rec.requested_by.name}
                        </strong>
                    </span>
                )}

                {capabilities.decide_gpt_recommendation && !hiddenByState && (
                    <div className="flex items-center gap-2">
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={onReject}
                        >
                            <XCircle
                                className="mr-1.5 h-3.5 w-3.5 text-danger-strong"
                                aria-hidden="true"
                            />
                            Reject proposal
                        </Button>
                        {!isAdmin &&
                            (hasProposedResources ? (
                                <Link
                                    href={suggestionPickerUrl(
                                        rec.subject_id,
                                        rec,
                                        undefined,
                                        undefined,
                                        '/?view=gpt-recommendations',
                                    )}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                >
                                    <CheckCircle
                                        className="h-3.5 w-3.5 text-success-strong"
                                        aria-hidden="true"
                                    />
                                    Review &amp; apply in picker
                                    <span className="sr-only">
                                        {' '}
                                        for dispatch #{rec.subject_id}
                                    </span>
                                </Link>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={hiddenByState}
                                    onClick={onAccept}
                                >
                                    <CheckCircle
                                        className="mr-1.5 h-3.5 w-3.5 text-success-strong"
                                        aria-hidden="true"
                                    />
                                    Review advisory
                                </Button>
                            ))}
                    </div>
                )}
            </div>
        </SectionCard>
    );
}
