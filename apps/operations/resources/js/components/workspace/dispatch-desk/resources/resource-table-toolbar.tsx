import { Search } from 'lucide-react';
import { SegmentedTabs } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import { DateWordsInput } from '../desk-toolbar';
import type { DispatchResourcesFullPageState } from './use-dispatch-resources-full-page';

export function ResourceTableToolbar({
    state,
}: {
    state: DispatchResourcesFullPageState;
}) {
    const {
        refreshing,
        controlledKind,
        setInternalKind,
        kind,
        query,
        setQuery,
        quickFilter,
        setQuickFilter,
        dateContext,
        setDateSelection,
        date,
        allRows,
        attentionCount,
        freeAllDayCount,
        rows,
    } = state;

    return (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-2.5">
            {!controlledKind && (
                <SegmentedTabs<'people' | 'assets'>
                    label="Resource type"
                    mode="group"
                    value={kind}
                    onChange={setInternalKind}
                    options={[
                        { value: 'people', label: 'Operators' },
                        { value: 'assets', label: 'Equipment' },
                    ]}
                />
            )}
            <label className="relative min-w-[12rem] flex-1 sm:max-w-[14rem]">
                <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                    aria-hidden="true"
                />
                <input
                    aria-label="Search people and assets"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={
                        kind === 'people'
                            ? 'Search person, ID…'
                            : 'Search unit code, name…'
                    }
                    className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                />
            </label>
            {kind === 'people' && (
                <div
                    role="group"
                    aria-label="Operator quick filters"
                    className="flex flex-wrap items-center gap-2"
                >
                    <button
                        type="button"
                        aria-pressed={quickFilter === 'attention'}
                        onClick={() =>
                            setQuickFilter((current) =>
                                current === 'attention' ? 'all' : 'attention',
                            )
                        }
                        className={cn(
                            'inline-flex min-h-9 items-center rounded-lg border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            quickFilter === 'attention'
                                ? 'border-ink bg-ink text-surface'
                                : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                        )}
                    >
                        {allRows.some((row) => row.hasOverlap)
                            ? "Can't be assigned or double-booked"
                            : "Can't be assigned"}{' '}
                        ({attentionCount})
                    </button>
                    <button
                        type="button"
                        aria-pressed={quickFilter === 'free'}
                        onClick={() =>
                            setQuickFilter((current) =>
                                current === 'free' ? 'all' : 'free',
                            )
                        }
                        className={cn(
                            'inline-flex min-h-9 items-center rounded-lg border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            quickFilter === 'free'
                                ? 'border-ink bg-ink text-surface'
                                : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                        )}
                    >
                        Free all day ({freeAllDayCount})
                    </button>
                </div>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2.5">
                <DateWordsInput
                    value={date}
                    label="Resource date"
                    className="flex min-h-9"
                    onChange={(value) =>
                        setDateSelection({
                            context: dateContext,
                            value,
                        })
                    }
                />
                <p
                    className="text-xs font-medium text-ink-soft tabular-nums"
                    role="status"
                >
                    {refreshing ? (
                        'Refreshing…'
                    ) : (
                        <>
                            {rows.length}{' '}
                            {kind === 'people'
                                ? rows.length === 1
                                    ? 'operator'
                                    : 'operators'
                                : rows.length === 1
                                  ? 'unit'
                                  : 'units'}
                        </>
                    )}
                </p>
            </div>
        </div>
    );
}
