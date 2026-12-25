import { Link } from '@inertiajs/react';
import { Cpu } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DispatchAdvisoryCardState } from './use-dispatch-advisory-card';

export function AdvisoryCardHeader({
    state,
}: {
    state: DispatchAdvisoryCardState;
}) {
    const {
        jobId,
        rec,
        canViewHistory,
        embedded,
        status,
        badgeVariant,
        badgeIcon,
    } = state;

    return (
        <header
            className={cn(
                'flex flex-wrap items-center justify-between gap-3',
                embedded
                    ? 'pb-3'
                    : 'border-b border-line bg-surface px-4 py-3.5',
            )}
        >
            <div className="min-w-0">
                <h3
                    id={`dispatch-gpt-advisory-${jobId}`}
                    className="flex items-center gap-1.5 text-sm font-semibold text-ink"
                >
                    <Cpu
                        className="h-4 w-4 shrink-0 text-brand-strong"
                        aria-hidden="true"
                    />
                    <span>AI suggestion</span>
                </h3>
                {rec && canViewHistory && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium text-ink-soft">
                            Recommendation #{rec.id}
                        </span>
                        <span className="text-ink-soft/40" aria-hidden="true">
                            ·
                        </span>
                        <Link
                            href={`/?view=gpt-recommendations&selected=${rec.id}`}
                            className="font-medium text-brand-link underline underline-offset-2 hover:underline"
                        >
                            View full advisory
                        </Link>
                    </div>
                )}
            </div>
            <span
                className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-[11px] font-semibold',
                    badgeVariant,
                )}
            >
                {badgeIcon}
                {status}
            </span>
        </header>
    );
}
