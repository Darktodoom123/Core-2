import { SegmentedTabs } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import type { FuelTab } from '../fuel-helpers';
import type { FuelSurfaceState } from './use-fuel-surface';

export function FuelSurfaceHeader({ surface }: { surface: FuelSurfaceState }) {
    // Split out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        query,
        state,
        setMobileDetail,
        canViewSummary,
        counts,
        loggedLitresTotal,
        globalAnomalyCount,
        isMultiPage,
        filtered,
        awaitingReviewCount,
    } = surface;

    return (
        <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs<FuelTab>
                label="Fuel views"
                value={state.tab}
                onChange={(nextTab) => {
                    setMobileDetail(false);
                    query.setTab(nextTab);
                }}
                options={[
                    {
                        value: 'requests',
                        label: 'Requests',
                        count: counts.all,
                    },
                    {
                        value: 'logs',
                        label: 'Fuel logs',
                        count: counts.logged,
                    },
                    ...(canViewSummary
                        ? [
                              {
                                  value: 'consumption' as const,
                                  label: 'Weekly summary',
                              },
                          ]
                        : []),
                ]}
            />

            {/* Quiet inline Penpot M07 weekly summary ribbon */}
            {state.tab === 'requests' && (
                <p className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink-soft tabular-nums">
                    <span className="font-semibold text-ink">
                        {loggedLitresTotal.toLocaleString()} L
                    </span>{' '}
                    logged
                    {isMultiPage
                        ? ' (this page)'
                        : filtered
                          ? ' (this list)'
                          : ''}{' '}
                    ·{' '}
                    <span
                        className={cn(
                            'font-semibold',
                            globalAnomalyCount > 0
                                ? 'text-danger-strong'
                                : 'text-ink',
                        )}
                    >
                        {globalAnomalyCount} variance{' '}
                        {globalAnomalyCount === 1 ? 'flag' : 'flags'}
                    </span>{' '}
                    ·{' '}
                    <span className="font-semibold text-ink">
                        {awaitingReviewCount}
                    </span>{' '}
                    awaiting review{isMultiPage || filtered ? ' overall' : ''}
                </p>
            )}
        </div>
    );
}
