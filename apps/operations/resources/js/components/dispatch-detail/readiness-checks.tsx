import { Link } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, Circle, CircleDot } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CheckState, ReadinessCheck } from './next-action';

const STATE_TEXT: Record<CheckState, string> = {
    missing: 'Not done',
    selected: 'Selected, not saved',
    done: 'Done',
    blocked: 'Blocked',
};

const TARGETS: Record<ReadinessCheck['id'], string> = {
    crew: '#crew-candidates',
    equipment: '#equipment-candidates',
    before: '#assignment-summary',
};

function StateIcon({ state }: { state: CheckState }) {
    const className = 'mt-0.5 size-4 shrink-0';

    switch (state) {
        case 'done':
            return (
                <CheckCircle2
                    className={cn(className, 'text-success-strong')}
                    aria-hidden="true"
                />
            );
        case 'selected':
            return (
                <CircleDot
                    className={cn(className, 'text-warning-strong')}
                    aria-hidden="true"
                />
            );
        case 'blocked':
            return (
                <AlertTriangle
                    className={cn(className, 'text-warning-strong')}
                    aria-hidden="true"
                />
            );
        default:
            return (
                <Circle
                    className={cn(className, 'text-ink-soft')}
                    aria-hidden="true"
                />
            );
    }
}

/**
 * Crew, Equipment and Before activation in one row: one answer to "what is
 * blocking this job?". Each check links to where it is fixed: on the job page
 * itself, or on the job page at `pageHref` when shown elsewhere.
 */
export function ReadinessChecks({
    checks,
    pageHref = '',
    stacked = false,
}: {
    checks: ReadinessCheck[];
    pageHref?: string;
    /** One check per line, for narrow panels. */
    stacked?: boolean;
}) {
    return (
        <section
            aria-label="Readiness checks"
            data-surface-card={!stacked ? 'true' : undefined}
            data-accent={!stacked ? 'brand-top' : undefined}
            className={cn(
                !stacked &&
                    'elevation-2 overflow-clip rounded-xl border border-border-raised bg-surface p-3.5',
            )}
        >
            <p className="mb-2 text-[11px] font-bold tracking-[0.06em] text-ink-soft uppercase">
                Ready to activate?
            </p>
            <ul
                className={cn(
                    'grid gap-2',
                    stacked
                        ? 'grid-cols-1'
                        : 'grid-cols-2 min-[760px]:grid-cols-3',
                )}
            >
                {checks.map((check) => (
                    <li
                        key={check.id}
                        data-check={check.id}
                        data-state={check.state}
                        className={cn(
                            'flex min-w-0 items-start gap-2 rounded-lg border px-3 py-2.5',
                            check.id === 'before' &&
                                !stacked &&
                                'col-span-2 min-[760px]:col-span-1',
                            check.state === 'done' &&
                                'border-success/30 bg-success-soft/40',
                            (check.state === 'selected' ||
                                check.state === 'blocked') &&
                                'border-warning/40 bg-warning-soft/50',
                            check.state === 'missing' &&
                                'border-line bg-surface',
                        )}
                    >
                        <StateIcon state={check.state} />
                        <div className="min-w-0">
                            <a
                                href={`${pageHref}${TARGETS[check.id]}`}
                                className="inline-flex min-h-11 min-w-11 items-center rounded text-sm font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-6 lg:min-w-6"
                            >
                                {check.title}
                                <span className="sr-only">
                                    : {STATE_TEXT[check.state]}
                                </span>
                            </a>
                            <p
                                className={cn(
                                    'mt-0.5 text-[0.8125rem] leading-5',
                                    check.state === 'selected' ||
                                        check.state === 'blocked'
                                        ? 'text-warning-strong'
                                        : 'text-ink-soft',
                                )}
                            >
                                {check.detail}
                            </p>
                            {check.fix && (
                                <Link
                                    href={check.fix.href}
                                    className="mt-1 inline-flex min-h-11 min-w-11 items-center rounded text-xs font-semibold text-ink underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-6 lg:min-w-6"
                                >
                                    {check.fix.label}
                                </Link>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}
