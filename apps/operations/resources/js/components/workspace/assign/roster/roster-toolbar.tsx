import { Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { DateWordsInput } from '../../dispatch-desk/desk-toolbar';
import { cleanDate, SEARCH_MAX_LENGTH } from './roster-query';
import { STATES } from './roster-words';
import type { OperatorRosterState } from './use-operator-roster';

function manilaToday(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Manila',
    }).format(new Date());
}

const chip = (selected: boolean) =>
    cn(
        'inline-flex min-h-9 items-center rounded-lg border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring pointer-coarse:min-h-11',
        selected
            ? 'border-ink bg-ink text-surface'
            : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
    );

export function RosterToolbar({ state }: { state: OperatorRosterState }) {
    const { query, roster, searchDraft, changeSearch, update } = state;
    // A year typed digit by digit is not a date yet; keep what is in the box.
    const [dateDraft, setDateDraft] = useState<string | null>(null);
    const today = roster?.meta.is_today ? roster.meta.date : manilaToday();

    const changeDate = (value: string) => {
        const date = cleanDate(value);

        if (date === null) {
            setDateDraft(value);

            return;
        }

        setDateDraft(null);
        update({ date: date === today ? null : date });
    };

    return (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-2.5">
            <label className="relative min-w-[12rem] flex-1 sm:max-w-[16rem]">
                <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                    aria-hidden="true"
                />
                <input
                    aria-label="Search operators"
                    type="search"
                    value={searchDraft}
                    maxLength={SEARCH_MAX_LENGTH}
                    autoComplete="off"
                    enterKeyHint="search"
                    onChange={(event) => changeSearch(event.target.value)}
                    placeholder="Search name or certificate"
                    className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring pointer-coarse:min-h-11"
                />
            </label>
            <DateWordsInput
                value={dateDraft ?? query.date ?? today}
                label="Roster date"
                className="flex min-h-9"
                onChange={changeDate}
            />
            {query.date !== null && (
                <Button
                    size="sm"
                    variant="quiet"
                    onClick={() => update({ date: null })}
                >
                    Back to today
                </Button>
            )}
            {roster && (
                <div
                    role="group"
                    aria-label="Readiness filter"
                    className="flex w-full flex-wrap items-center gap-2"
                >
                    <button
                        type="button"
                        aria-pressed={query.state === 'all'}
                        onClick={() => update({ state: 'all' })}
                        className={chip(query.state === 'all')}
                    >
                        All ({roster.counts.all})
                    </button>
                    {STATES.map((entry) => (
                        <button
                            key={entry.value}
                            type="button"
                            aria-pressed={query.state === entry.value}
                            onClick={() => update({ state: entry.value })}
                            className={chip(query.state === entry.value)}
                        >
                            {entry.label} ({roster.counts[entry.value]})
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
