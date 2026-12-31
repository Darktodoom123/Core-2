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

function stateText({ state, danger }: ReadinessCheck): string {
    return danger ? `${STATE_TEXT[state]}, with a danger` : STATE_TEXT[state];
}

function StateIcon({ state, danger }: { state: CheckState; danger: boolean }) {
    const className = 'mt-0.5 size-4 shrink-0';

    if (danger) {
        return (
            <AlertTriangle
                className={cn(className, 'text-danger')}
                aria-hidden="true"
            />
        );
    }

    switch (state) {
        case 'done':
            return (
                <CheckCircle2
                    className={cn(className, 'text-success')}
                    aria-hidden="true"
                />
            );
        case 'selected':
            return (
                <CircleDot
                    className={cn(className, 'text-warning')}
                    aria-hidden="true"
                />
            );
        case 'blocked':
            return (
                <AlertTriangle
                    className={cn(className, 'text-warning')}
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
    interactive = true,
    idPrefix,
}: {
    checks: ReadinessCheck[];
    pageHref?: string;
    /** One check per line, for narrow panels. */
    stacked?: boolean;
    /**
     * When false (e.g. M14 overview before opening the Assign picker), render
     * check titles as plain text instead of dead in-page `#crew-candidates` /
     * `#equipment-candidates` anchors while keeping external `check.fix` links.
     */
    interactive?: boolean;
    /** Gives each line an id (`{prefix}-{check}`) a disabled button can point to. */
    idPrefix?: string;
}) {
    return (
        // v3 M14 "Ready to activate?": one grey box, one line per check.
        <section
            aria-label="Readiness checks"
            data-stacked={stacked ? 'true' : undefined}
            className="rounded-xl bg-surface-subtle p-4"
        >
            <p className="mb-3 text-xs font-bold text-ink-soft">
                Ready to activate?
            </p>
            <ul className="grid grid-cols-1 gap-2.5">
                {checks.map((check) => (
                    <li
                        key={check.id}
                        id={idPrefix ? `${idPrefix}-${check.id}` : undefined}
                        data-check={check.id}
                        data-state={check.state}
                        className="flex min-w-0 items-start gap-2.5"
                    >
                        <StateIcon
                            state={check.state}
                            danger={check.danger !== undefined}
                        />
                        <div className="min-w-0">
                            {interactive ? (
                                <a
                                    href={`${pageHref}${TARGETS[check.id]}`}
                                    className="inline-flex items-center rounded text-sm leading-[17px] font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                                >
                                    {check.title}
                                    <span className="sr-only">
                                        : {stateText(check)}
                                    </span>
                                </a>
                            ) : (
                                <span className="inline-flex items-center text-sm leading-[17px] font-semibold text-ink">
                                    {check.title}
                                    <span className="sr-only">
                                        : {stateText(check)}
                                    </span>
                                </span>
                            )}
                            {check.danger?.map((line) => (
                                <p
                                    key={line}
                                    data-check-danger
                                    className="mt-0.5 text-xs leading-[15px] font-semibold text-danger-strong"
                                >
                                    {line}
                                </p>
                            ))}
                            <p
                                className={cn(
                                    'mt-0.5 text-xs leading-[15px]',
                                    check.state === 'selected' ||
                                        check.state === 'blocked'
                                        ? 'text-warning'
                                        : 'text-ink-soft',
                                )}
                            >
                                {check.detail}
                            </p>
                            {check.notes?.map((note) => (
                                <p
                                    key={note}
                                    className="mt-1 text-xs leading-[15px] font-semibold break-words text-warning-strong"
                                >
                                    {note}
                                </p>
                            ))}
                            {check.more?.map((blocker) => (
                                <p
                                    key={blocker}
                                    className="mt-1 text-xs leading-[15px] text-warning"
                                >
                                    {blocker}
                                </p>
                            ))}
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
