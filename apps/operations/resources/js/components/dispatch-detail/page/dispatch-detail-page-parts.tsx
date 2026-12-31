import {
    describeNeeds,
    joinWords,
} from '@/components/dispatch-detail/next-action';
import type { ReadinessCheck } from '@/components/dispatch-detail/next-action';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    DispatchDetailPageProps,
    DispatchTimelineEntry,
} from '@/types/workspace';
import {
    timelineDotTone,
    timelineSpan,
    timelineWhen,
} from './dispatch-detail-page-helpers';

/** v3 M14 "Timeline & audit": what happened to this job, oldest first. */
export function DispatchTimelineCard({
    events,
}: {
    events: DispatchTimelineEntry[];
}) {
    if (events.length === 0) {
        return null;
    }

    return (
        <section
            aria-labelledby="dispatch-timeline-heading"
            className="rounded-xl border border-line bg-surface px-5 pt-[18px] pb-5 shadow-(--shadow-card)"
        >
            <h2
                id="dispatch-timeline-heading"
                className="text-[15px] leading-[18px] font-bold text-ink"
            >
                Timeline &amp; audit
            </h2>
            <ol className="relative mt-5 space-y-3">
                {events.map((event, index) => (
                    <li key={event.id} className="relative flex gap-3">
                        <span
                            aria-hidden="true"
                            className="relative mt-[5px] flex w-2.5 shrink-0 justify-center"
                        >
                            <span
                                className={cn(
                                    'h-2.5 w-2.5 rounded-full',
                                    timelineDotTone(event.label),
                                )}
                            />
                            {index < events.length - 1 && (
                                <span className="absolute top-[13px] -bottom-[17px] w-0.5 bg-divider" />
                            )}
                        </span>
                        <span className="min-w-0">
                            <span className="block text-[13px] leading-4 font-semibold text-ink">
                                {event.label}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted">
                                {timelineWhen(event.occurred_at)} ·{' '}
                                {event.actor}
                            </span>
                            {event.moved && (
                                <span className="mt-0.5 block text-xs text-ink-soft">
                                    {timelineSpan(
                                        event.moved.from,
                                        event.moved.from_end,
                                    )}{' '}
                                    →{' '}
                                    {timelineSpan(
                                        event.moved.to,
                                        event.moved.to_end,
                                    )}
                                </span>
                            )}
                            {event.reason && (
                                <span className="mt-0.5 block text-xs wrap-break-word text-ink-soft">
                                    {event.reason}
                                </span>
                            )}
                        </span>
                    </li>
                ))}
            </ol>
        </section>
    );
}

/**
 * Where the job comes from and its written requirements. The crew and equipment
 * it needs are listed under Readiness and the window is in the header; only a
 * page without a readiness list (`withPlan`) repeats the planned resources here.
 */
export function RequirementFacts({
    job,
    withPlan = false,
}: {
    job: DispatchDetailPageProps['job'];
    withPlan?: boolean;
}) {
    const rows: Array<[string, string]> = [
        ...(job.source?.reference
            ? [['Source', job.source.reference] as [string, string]]
            : []),
        ...job.requirements.map((requirement, index): [string, string] => [
            index === 0 ? 'Needs' : '',
            requirement,
        ]),
        ...(withPlan && job.resource_requirements
            ? ([
                  ['Crew', describeNeeds(job, 'personnel')],
                  ['Equipment', describeNeeds(job, 'assets')],
              ] as Array<[string, string]>)
            : []),
    ];

    if (rows.length === 0) {
        return null;
    }

    const sourceHeading =
        job.source?.type === 'service_request'
            ? 'Job requirements · Job order'
            : job.source?.type === 'rental_reservation'
              ? 'Job requirements · Rental order'
              : 'Job requirements';

    return (
        <section aria-labelledby="requirements-heading" className="mt-3.5">
            <h3
                id="requirements-heading"
                className="text-xs font-bold text-muted"
            >
                {sourceHeading}
            </h3>
            <dl className="mt-[7px] space-y-2.5">
                {rows.map(([label, value], index) => (
                    <div
                        key={`${label}-${index}`}
                        className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 text-[13px] leading-5"
                    >
                        <dt className="text-muted">{label}</dt>
                        <dd className="font-medium text-ink">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

/**
 * Everyone and everything saved on the job. A check that is done already names
 * its own side, so this lists only the sides whose check shows a problem.
 */
export function SavedResources({
    job,
    checks,
}: {
    job: DispatchDetailPageProps['job'];
    /** The checks on screen; empty when a refusal is shown in their place. */
    checks: ReadinessCheck[];
}) {
    const named = (id: ReadinessCheck['id']) =>
        checks.some((check) => check.id === id && check.state === 'done');
    const rows = [
        {
            label: 'Saved crew',
            names: named('crew')
                ? []
                : job.personnel_assignments.map(({ name }) => name),
        },
        {
            label: 'Saved equipment',
            names: named('equipment')
                ? []
                : job.asset_assignments.map(({ code }) => code),
        },
    ].filter(({ names }) => names.length > 0);

    if (rows.length === 0) {
        return null;
    }

    return (
        <dl className="mt-3 space-y-1.5">
            {rows.map(({ label, names }) => (
                <div
                    key={label}
                    className="flex flex-wrap gap-x-3 text-[13px] leading-5"
                >
                    <dt className="text-muted">{label}</dt>
                    <dd className="min-w-0 font-medium break-words text-ink">
                        {joinWords(names)}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

export function CandidateDeferredState({
    error,
    onRetry,
}: {
    error: string | null;
    onRetry: () => void;
}) {
    if (error !== null) {
        return (
            <div
                role="alert"
                className="space-y-2 rounded-xl border border-danger/30 bg-surface p-4"
            >
                <p className="font-semibold text-danger">
                    Couldn't load candidates. Nothing you saved is lost.
                </p>
                <p className="text-sm text-ink-soft">{error}</p>
                <Button type="button" variant="secondary" onClick={onRetry}>
                    Retry
                </Button>
            </div>
        );
    }

    return (
        <div
            className="space-y-2 rounded-xl border border-line bg-surface p-4"
            aria-busy="true"
            aria-live="polite"
        >
            {[0, 1, 2, 3].map((row) => (
                <div
                    key={row}
                    className="h-row animate-pulse rounded-lg bg-surface-subtle motion-reduce:animate-none"
                />
            ))}
            <p className="sr-only">Loading candidates…</p>
        </div>
    );
}

export function DeferredPanelFallback() {
    return (
        <div
            className="h-32 animate-pulse rounded-xl border border-line bg-surface motion-reduce:animate-none"
            aria-busy="true"
            aria-live="polite"
        />
    );
}
