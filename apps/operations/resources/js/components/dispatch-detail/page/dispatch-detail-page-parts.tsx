import { MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    DispatchDetailPageProps,
    DispatchTimelineEntry,
} from '@/types/workspace';
import { timelineDotTone, timelineWhen } from './dispatch-detail-page-helpers';

/** v3 M14 "Timeline & audit": what happened to this job, oldest first. */
export function DispatchTimelineCard({
    events,
}: {
    events: DispatchTimelineEntry[];
}) {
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
            {events.length === 0 ? (
                <p className="mt-4 text-[13px] text-ink-soft">
                    Nothing recorded yet.
                </p>
            ) : (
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
                                    <span className="absolute top-[13px] h-[30px] w-0.5 bg-divider" />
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
                            </span>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}

/** v3 M14 "Requirements · From Core 1" facts under the readiness box. */
export function RequirementFacts({
    job,
}: {
    job: DispatchDetailPageProps['job'];
}) {
    const personnel = job.resource_requirements?.personnel ?? {};
    const crewCount = (personnel.crane_operator ?? 0) + (personnel.driver ?? 0);
    const start = job.scheduled_start ? new Date(job.scheduled_start) : null;
    const end = job.scheduled_end ? new Date(job.scheduled_end) : null;
    const hours =
        start && end
            ? Math.round(((end.getTime() - start.getTime()) / 3_600_000) * 10) /
              10
            : null;
    const rows: Array<[string, string]> = [
        [
            'Source',
            job.source?.reference
                ? `${job.source.reference} · ${job.client}`
                : job.client,
        ],
        ...job.requirements.map((requirement, index): [string, string] => [
            index === 0 ? 'Needs' : '',
            requirement,
        ]),
        ...(crewCount > 0
            ? [
                  [
                      'Crew',
                      `${crewCount} ${crewCount === 1 ? 'Operator' : 'Operators'}`,
                  ] as [string, string],
              ]
            : []),
        [
            'Window',
            `${formatWorkWindow(job.scheduled_start, job.scheduled_end)}${hours ? ` (${hours} h)` : ''}`,
        ],
    ];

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
                        className="grid grid-cols-[140px_minmax(0,1fr)] text-[13px] leading-4"
                    >
                        <dt className="text-muted">{label}</dt>
                        <dd className="font-medium text-ink">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

/** The More ⋯ menu on the M14 action bar. */
export function MoreMenu({
    items,
}: {
    items: Array<{ label: string; onSelect: () => void; danger?: boolean }>;
}) {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);

        return () =>
            document.removeEventListener('pointerdown', handlePointerDown);
    }, [open]);

    if (items.length === 0) {
        return null;
    }

    return (
        <div ref={containerRef} className="relative ml-auto">
            <Button
                ref={triggerRef}
                variant="secondary"
                size="icon"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label="More dispatch actions"
                onClick={() => setOpen((value) => !value)}
            >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
            {open && (
                <div
                    role="menu"
                    aria-label="More dispatch actions"
                    className="absolute right-0 z-30 mt-1.5 min-w-56 rounded-lg border border-line bg-surface py-1 shadow-(--shadow-hero)"
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            setOpen(false);
                            triggerRef.current?.focus();
                        }
                    }}
                >
                    {items.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                setOpen(false);
                                item.onSelect();
                            }}
                            className={cn(
                                'flex w-full px-3 py-2 text-left text-sm hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none',
                                item.danger ? 'text-danger' : 'text-ink',
                            )}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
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
