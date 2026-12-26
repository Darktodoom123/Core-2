import { CalendarClock } from 'lucide-react';
import { Button } from '@/components/ui';
import { FilterBar, SegmentedTabs } from '@/components/ui/surface';
import { FleetTriageBar } from '@/components/workspace/fleet/fleet-triage-bar';
import { cn } from '@/lib/utils';
import type { FleetSurfaceState } from './use-fleet-surface';

export function FleetSurfaceFiltersPanel({
    state,
}: {
    state: FleetSurfaceState;
}) {
    const {
        scopeParam,
        windowOpen,
        setWindowOpen,
        freeFromDraft,
        setFreeFromDraft,
        freeUntilDraft,
        setFreeUntilDraft,
        windowError,
        setWindowError,
        triageFilter,
        setTriageFilter,
        scopeTab,
        handleScopeTabChange,
        scopeCounts,
        handleApplyWindow,
        handleClearWindow,
        triageCounts,
        hasActiveWindow,
        showFilters,
        viewToggle,
        historyToggle,
        chips,
        isPartialList,
        pagination,
    } = state;

    return (
        <>
            {showFilters && (
                <>
                    <div className="px-4 pt-1 pb-3 sm:px-5 lg:px-7">
                        <SegmentedTabs<'all' | 'fleet' | 'equipment'>
                            label="Fleet scope"
                            mode="group"
                            value={scopeTab}
                            onChange={handleScopeTabChange}
                            options={[
                                {
                                    value: 'all',
                                    label: 'All',
                                    count:
                                        scopeParam !== ''
                                            ? undefined
                                            : isPartialList
                                              ? scopeTab === 'all'
                                                  ? pagination?.total
                                                  : undefined
                                              : scopeCounts.all,
                                },
                                {
                                    value: 'fleet',
                                    label: 'Vehicles',
                                    count:
                                        scopeParam === '' && !isPartialList
                                            ? scopeCounts.fleet
                                            : undefined,
                                },
                                {
                                    value: 'equipment',
                                    label: 'Cranes & equipment',
                                    count:
                                        scopeParam === '' && !isPartialList
                                            ? scopeCounts.equipment
                                            : undefined,
                                },
                            ]}
                        />
                    </div>
                    <search aria-label="Fleet availability filters">
                        <FilterBar
                            label="Fleet filters"
                            className="px-4 sm:px-5 lg:px-7"
                        >
                            {chips.map((chip) => {
                                const selected = triageFilter === chip.value;

                                return (
                                    <Button
                                        key={chip.label}
                                        size="sm"
                                        variant="secondary"
                                        aria-pressed={selected}
                                        className={cn(
                                            'h-9 text-xs font-medium',
                                            selected &&
                                                chip.value === 'needs_attention'
                                                ? 'border-warning/50 bg-warning-soft font-semibold text-warning-strong'
                                                : selected &&
                                                      'border-ink bg-surface-subtle font-semibold text-ink',
                                        )}
                                        onClick={() =>
                                            setTriageFilter(chip.value)
                                        }
                                    >
                                        {`${chip.label} (${chip.count})`}
                                    </Button>
                                );
                            })}
                            <Button
                                size="sm"
                                variant="secondary"
                                aria-expanded={windowOpen}
                                aria-pressed={hasActiveWindow}
                                className={cn(
                                    'h-9 text-xs font-medium',
                                    hasActiveWindow &&
                                        'border-ink bg-surface-subtle font-semibold text-ink',
                                )}
                                onClick={() => setWindowOpen((open) => !open)}
                            >
                                <CalendarClock
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Free in window
                            </Button>
                            <FleetTriageBar
                                activeFilter={
                                    triageFilter === 'needs_attention'
                                        ? null
                                        : triageFilter
                                }
                                onFilterChange={setTriageFilter}
                                counts={triageCounts}
                                pageOnly={isPartialList}
                            />
                            <div className="ml-auto flex gap-2">
                                {historyToggle}
                                {viewToggle}
                            </div>
                        </FilterBar>

                        {windowOpen && (
                            <div
                                role="group"
                                aria-label="Availability window filter"
                                className="flex flex-wrap items-end gap-3 border-b border-line bg-surface-subtle/50 px-4 py-2.5 sm:px-5 lg:px-7"
                            >
                                <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
                                    <span>Window start</span>
                                    <input
                                        type="datetime-local"
                                        value={freeFromDraft}
                                        onChange={(event) => {
                                            setWindowError(null);
                                            setFreeFromDraft(
                                                event.target.value,
                                            );
                                        }}
                                        className="min-h-11 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
                                    <span>Window end</span>
                                    <input
                                        type="datetime-local"
                                        value={freeUntilDraft}
                                        onChange={(event) => {
                                            setWindowError(null);
                                            setFreeUntilDraft(
                                                event.target.value,
                                            );
                                        }}
                                        className="min-h-11 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9"
                                    />
                                </label>
                                <div className="flex items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={handleApplyWindow}
                                    >
                                        Apply window
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="quiet"
                                        onClick={handleClearWindow}
                                    >
                                        Clear window
                                    </Button>
                                </div>
                                {windowError && (
                                    <p
                                        role="alert"
                                        className="w-full text-xs font-medium text-danger"
                                    >
                                        {windowError}
                                    </p>
                                )}
                            </div>
                        )}
                    </search>
                </>
            )}
        </>
    );
}
