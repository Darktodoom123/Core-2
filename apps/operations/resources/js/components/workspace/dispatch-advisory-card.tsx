import { formatResourceCount } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { AdvisoryCardActions } from './dispatch-advisory/advisory-card-actions';
import { AdvisoryCardHeader } from './dispatch-advisory/advisory-card-header';
import type { DispatchAdvisoryCardProps } from './dispatch-advisory/advisory-card-helpers';
import { AdvisoryCardSummary } from './dispatch-advisory/advisory-card-summary';
import { AdvisoryProlongedNotice } from './dispatch-advisory/advisory-prolonged-notice';
import { AdvisoryResources } from './dispatch-advisory/advisory-resources';
import { AdvisoryStatusNotices } from './dispatch-advisory/advisory-status-notices';
import { useDispatchAdvisoryCard } from './dispatch-advisory/use-dispatch-advisory-card';

export type { DispatchAdvisoryCardProps } from './dispatch-advisory/advisory-card-helpers';

export { formatResourceCount };

export function DispatchAdvisoryCard(props: DispatchAdvisoryCardProps) {
    const state = useDispatchAdvisoryCard(props);
    const { jobId, embedded } = state;

    return (
        <section
            className={cn(
                'min-w-0 overflow-hidden transition-colors',
                embedded
                    ? 'border-t border-line pt-4'
                    : 'rounded-xl border border-line bg-surface shadow-xs',
            )}
            aria-labelledby={`dispatch-gpt-advisory-${jobId}`}
        >
            <AdvisoryCardHeader state={state} />

            <div className={cn('space-y-4', embedded ? 'pt-1' : 'p-4')}>
                <AdvisoryCardSummary state={state} />

                <AdvisoryProlongedNotice state={state} />

                <AdvisoryResources state={state} />

                <AdvisoryStatusNotices state={state} />

                <AdvisoryCardActions state={state} />
            </div>
        </section>
    );
}
