import { cn } from '@/lib/utils';
import type { PersonnelWorkspaceState } from './use-personnel-workspace';

export function PersonnelOverview({
    state,
}: {
    state: PersonnelWorkspaceState;
}) {
    const overview = state.roster?.overview;

    if (!overview) {
        return null;
    }

    return (
        <section
            aria-label="Personnel overview"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-line py-2.5 text-sm"
        >
            <p className="inline-flex items-baseline gap-1.5">
                <span
                    className="font-semibold text-ink tabular-nums"
                    data-testid="personnel-overview-people"
                >
                    {overview.people}
                </span>
                <span className="text-ink-soft">people</span>
            </p>
            <span
                aria-hidden="true"
                className="hidden h-4 border-l border-line sm:block"
            />
            <p className="inline-flex items-baseline gap-1.5">
                <span
                    className="font-semibold text-ink tabular-nums"
                    data-testid="personnel-overview-credentials"
                >
                    {overview.credentials}
                </span>
                <span className="text-ink-soft">credentials on file</span>
            </p>
            <span
                aria-hidden="true"
                className="hidden h-4 border-l border-line sm:block"
            />
            <p
                className="inline-flex flex-wrap items-baseline gap-x-1.5"
                data-testid="personnel-overview-review"
            >
                <span className="text-ink-soft">Needs review:</span>
                <span
                    className={cn(
                        'font-medium tabular-nums',
                        overview.expired > 0 ? 'text-danger' : 'text-ink',
                    )}
                >
                    {overview.expired} expired
                </span>
                <span aria-hidden="true" className="text-ink-soft">
                    ·
                </span>
                <span
                    className={cn(
                        'font-medium tabular-nums',
                        overview.expiring_soon > 0
                            ? 'text-warning-strong'
                            : 'text-ink',
                    )}
                >
                    {overview.expiring_soon} expiring soon
                </span>
                {overview.missing > 0 && (
                    <>
                        <span aria-hidden="true" className="text-ink-soft">
                            ·
                        </span>
                        <span className="font-medium text-danger tabular-nums">
                            {overview.missing} missing
                        </span>
                    </>
                )}
            </p>
        </section>
    );
}
