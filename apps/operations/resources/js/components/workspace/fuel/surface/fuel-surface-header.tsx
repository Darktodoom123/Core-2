import { ActionLink } from '@/components/ui/button';
import { SegmentedTabs } from '@/components/ui/surface';
import type { FuelTab } from '../fuel-helpers';
import type { FuelSurfaceState } from './use-fuel-surface';

export function FuelSurfaceHeader({ surface }: { surface: FuelSurfaceState }) {
    // Split out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const { query, state, setMobileDetail, availableTabs, counts } = surface;
    const tabCounts: Partial<Record<FuelTab, number>> = {
        requests: counts.all,
        logs: counts.logged,
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs<FuelTab>
                label="Fuel views"
                value={state.tab}
                onChange={(nextTab) => {
                    setMobileDetail(false);
                    query.setTab(nextTab);
                }}
                options={availableTabs.map(({ value, label }) => ({
                    value,
                    label,
                    count: tabCounts[value],
                }))}
            />

            {state.tab === 'requests' && counts.anomalies > 0 && (
                <ActionLink
                    onClick={() => {
                        setMobileDetail(false);
                        query.setTab('logs', 'anomalies');
                    }}
                >
                    {`Review flagged refuels (${counts.anomalies})`}
                </ActionLink>
            )}
        </div>
    );
}
