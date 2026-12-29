import { Search } from 'lucide-react';
import { DateWordsInput } from '../desk-toolbar';
import type { DispatchResourcesState } from './use-dispatch-resources';

export function ResourceTableToolbar({
    state,
}: {
    state: DispatchResourcesState;
}) {
    const {
        refreshing,
        query,
        setQuery,
        dateContext,
        setDateSelection,
        date,
        rows,
    } = state;

    return (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-2.5">
            <label className="relative min-w-[12rem] flex-1 sm:max-w-[14rem]">
                <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                    aria-hidden="true"
                />
                <input
                    aria-label="Search equipment"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search unit code, name…"
                    className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                />
            </label>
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
                            {rows.length} {rows.length === 1 ? 'unit' : 'units'}
                        </>
                    )}
                </p>
            </div>
        </div>
    );
}
