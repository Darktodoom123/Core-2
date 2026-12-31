import { Button } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import type { FleetSurfaceState } from './use-fleet-surface';

/** The row above the list: whose units, shown how, and the way into History. */
export function FleetSurfaceFiltersPanel({
    state,
}: {
    state: FleetSurfaceState;
}) {
    const {
        scopeParam,
        scopeTab,
        handleScopeTabChange,
        scopeCounts,
        showFilters,
        viewMode,
        changeView,
        serverScopeCounts,
    } = state;
    // A list already narrowed to one scope has no counts for the others.
    const scopeTotals =
        serverScopeCounts ?? (scopeParam === '' ? scopeCounts : null);

    return (
        <div className="flex flex-wrap items-center gap-2 px-4 pt-1 pb-3 sm:px-5 lg:px-7">
            {showFilters && (
                <SegmentedTabs<'all' | 'fleet' | 'equipment'>
                    label="Fleet scope"
                    mode="group"
                    value={scopeTab}
                    onChange={handleScopeTabChange}
                    options={[
                        {
                            value: 'all',
                            label: 'All',
                            count: scopeTotals?.all,
                        },
                        {
                            value: 'fleet',
                            label: 'Vehicles',
                            count: scopeTotals?.fleet,
                        },
                        {
                            value: 'equipment',
                            label: 'Cranes & equipment',
                            count: scopeTotals?.equipment,
                        },
                    ]}
                />
            )}
            <div className="ml-auto flex items-center gap-2">
                <SegmentedTabs<string>
                    label="Fleet view"
                    mode="group"
                    value={viewMode}
                    onChange={(next) =>
                        changeView(next === 'map' ? 'map' : 'list')
                    }
                    options={[
                        { value: 'list', label: 'List' },
                        { value: 'map', label: 'Map' },
                    ]}
                />
                {!isFleetHistoryView(viewMode) && (
                    <Button
                        size="sm"
                        variant="quiet"
                        className="underline underline-offset-4"
                        onClick={() => changeView('dvir')}
                    >
                        History
                    </Button>
                )}
            </div>
        </div>
    );
}
