import { Search } from 'lucide-react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { useOwner } from '@/hooks/use-kept-draft';
import { cn } from '@/lib/utils';
import { FILTER_LABELS, FUEL_SOURCE_LABELS } from '../fuel-helpers';
import type { FuelSourceFilter } from '../fuel-helpers';
import {
    WeeklyFuelForbidden,
    WeeklyFuelReport,
} from '../weekly/weekly-fuel-report';
import { SOURCE_OPTIONS } from './fuel-surface-options';
import { wasJustDecided } from './just-decided';
import type { FuelSurfaceState } from './use-fuel-surface';

function FuelSourceSelect({ surface }: { surface: FuelSurfaceState }) {
    const { query, state, setMobileDetail } = surface;

    return (
        <select
            aria-label="Fuel source"
            value={state.fuelSource}
            onChange={(event) => {
                setMobileDetail(false);
                query.setFuelSource(event.target.value as FuelSourceFilter);
            }}
            className="h-11 rounded-lg border border-border-control bg-surface px-2.5 text-xs font-medium text-ink focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
        >
            {SOURCE_OPTIONS.map((source) => (
                <option key={source} value={source}>
                    {FUEL_SOURCE_LABELS[source]}
                </option>
            ))}
        </select>
    );
}

function FuelWeekTab({ surface }: { surface: FuelSurfaceState }) {
    const {
        canViewSummary,
        openFromWeek,
        query,
        selected,
        state,
        weeklyReport,
    } = surface;

    if (!canViewSummary) {
        return <WeeklyFuelForbidden />;
    }

    const missing =
        state.selectedId !== null && selected === null && !query.pending;

    return (
        <WeeklyFuelReport
            report={weeklyReport}
            onOpen={openFromWeek}
            selectedRequestId={state.selectedId}
            toolbar={
                <>
                    <FuelSourceSelect surface={surface} />
                    {(query.pending || missing) && (
                        <span role="status" className="text-xs text-ink-soft">
                            {missing
                                ? 'This request could not be opened.'
                                : 'Loading…'}
                        </span>
                    )}
                </>
            }
        />
    );
}

/**
 * A row kept open beside a filtered list is not in its total. Say so, or the
 * footer and the rows disagree.
 */
function keptOpenCount(surface: FuelSurfaceState, owner: string) {
    const { pagination, requests, state } = surface;
    const kept = requests.find(
        (request) => request.id === pagination?.kept_open_id,
    );

    if (!kept || state.tab !== 'requests') {
        return null;
    }

    const status = kept.status.value;
    const isWaiting = status === 'submitted' || status === 'forwarded';

    if (status === state.status || (state.status === 'pending' && isWaiting)) {
        return { waiting: false, note: ', plus the one you opened' };
    }

    const decided: Record<string, string> = {
        approved: 'approved',
        verified: 'released',
        rejected: 'rejected',
    };
    const justNow = wasJustDecided(kept.id, owner)
        ? decided[status]
        : undefined;

    return {
        waiting: state.status === 'pending',
        note: justNow ? `, 1 just ${justNow}` : ', 1 also open',
    };
}

export function FuelSurfaceList({ surface }: { surface: FuelSurfaceState }) {
    // Split out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        requests,
        pagination,
        query,
        state,
        setMobileDetail,
        isWeekly,
        counts,
        tab,
        rows,
        visibleFilters,
        list,
        showMobileDetail,
    } = surface;
    const keptOpen = keptOpenCount(surface, useOwner());

    if (isWeekly) {
        return (
            <section
                aria-label={tab.region}
                data-surface-card=""
                data-elevation="1"
                className={cn(
                    'elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface',
                    showMobileDetail && 'hidden lg:block',
                )}
            >
                <FuelWeekTab surface={surface} />
            </section>
        );
    }

    return (
        <div
            data-surface-card=""
            data-elevation="1"
            className={cn(
                'elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface',
                showMobileDetail && 'hidden lg:block',
            )}
        >
            <FilterBar label="Fuel filters" className="px-4 sm:px-5">
                <label className="relative w-full sm:w-64">
                    <span className="sr-only">Search fuel requests</span>
                    <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        value={query.searchDraft}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        onChange={(event) => {
                            setMobileDetail(false);
                            query.changeSearch(event.target.value);
                        }}
                        placeholder="Reference, PO #, unit, station, job"
                        className="h-11 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                    />
                </label>
                <FuelSourceSelect surface={surface} />
                {visibleFilters.map((filter) => (
                    <Button
                        key={filter}
                        size="sm"
                        variant="secondary"
                        aria-pressed={state.status === filter}
                        className={cn(
                            'text-xs font-medium',
                            state.status === filter &&
                                'border-ink bg-surface-subtle font-semibold text-ink',
                        )}
                        onClick={() => {
                            setMobileDetail(false);
                            query.setStatus(filter);
                        }}
                    >
                        {`${filter === 'logged' && state.tab !== 'requests' ? 'All logs' : FILTER_LABELS[filter]} (${counts[filter]})`}
                    </Button>
                ))}
                {query.pending && (
                    <span role="status" className="text-xs text-ink-soft">
                        Refreshing…
                    </span>
                )}
            </FilterBar>

            <section
                aria-label={tab.region}
                aria-busy={query.pending || undefined}
                className={cn(
                    'min-w-0 bg-surface',
                    showMobileDetail && 'hidden lg:block',
                )}
            >
                {list}
                {rows > 0 && (
                    <ListPager
                        noun={
                            keptOpen?.waiting
                                ? ['waiting', 'waiting']
                                : state.tab === 'requests'
                                  ? ['request', 'requests']
                                  : ['request with logs', 'requests with logs']
                        }
                        label="Fuel request pages"
                        page={pagination}
                        shown={requests.length}
                        pending={query.pending}
                        onPage={(page) => {
                            setMobileDetail(false);
                            query.setPage(page);
                        }}
                    >
                        {keptOpen?.note}
                    </ListPager>
                )}
            </section>
        </div>
    );
}
