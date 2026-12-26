import { Download, Search } from 'lucide-react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { cn } from '@/lib/utils';
import { FILTER_LABELS, FUEL_SOURCE_LABELS } from '../fuel-helpers';
import type { FuelSourceFilter } from '../fuel-helpers';
import { SOURCE_OPTIONS } from './fuel-surface-options';
import type { FuelSurfaceState } from './use-fuel-surface';

export function FuelSurfaceList({ surface }: { surface: FuelSurfaceState }) {
    // Split out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        requests,
        capabilities,
        pagination,
        query,
        state,
        setMobileDetail,
        setExportOpen,
        setExportSession,
        exportNotice,
        setExportNotice,
        counts,
        tab,
        rows,
        visibleFilters,
        list,
        showMobileDetail,
    } = surface;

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
                <select
                    aria-label="Fuel source"
                    value={state.fuelSource}
                    onChange={(event) => {
                        setMobileDetail(false);
                        query.setFuelSource(
                            event.target.value as FuelSourceFilter,
                        );
                    }}
                    className="h-11 rounded-lg border border-border-control bg-surface px-2.5 text-xs font-medium text-ink focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                >
                    {SOURCE_OPTIONS.map((source) => (
                        <option key={source} value={source}>
                            {FUEL_SOURCE_LABELS[source]}
                        </option>
                    ))}
                </select>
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
                {capabilities.export_reports && (
                    <Button
                        size="sm"
                        variant="secondary"
                        className="ml-auto text-xs font-medium"
                        onClick={() => {
                            setExportNotice(null);
                            setExportSession((session) => session + 1);
                            setExportOpen(true);
                        }}
                    >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Export
                    </Button>
                )}
            </FilterBar>

            {exportNotice && (
                <p
                    role="status"
                    className="border-b border-line bg-surface-subtle px-4 py-2 text-xs font-medium text-success-strong sm:px-5 lg:px-7"
                >
                    {exportNotice}
                </p>
            )}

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
                            state.tab === 'requests'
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
                    />
                )}
            </section>
        </div>
    );
}
