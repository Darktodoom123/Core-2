import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { WeeklyFuelWeek } from '@/types/workspace-fuel-weekly';
import { addDays, isFuelWeekDate, manilaToday } from './fuel-week';

const TYPING_DELAY_MS = 700;

/** Previous, next, this week, or the week that holds a date. */
export function FuelWeekPicker({
    week,
    loaded,
    onChange,
}: {
    /** The chosen date; '' is the current week. */
    week: string;
    /** The week on screen, or null while another one loads. */
    loaded: WeeklyFuelWeek | null;
    onChange: (week: string) => void;
}) {
    const id = useId();
    const [draft, setDraft] = useState<string | null>(null);
    const typing = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(typing.current), []);

    const go = (next: string) => {
        window.clearTimeout(typing.current);
        setDraft(null);
        onChange(next);
    };

    const goToDraft = (value: string | null) => {
        window.clearTimeout(typing.current);

        if (value !== null && value !== week && isFuelWeekDate(value)) {
            go(value);
        } else {
            setDraft(null);
        }
    };

    const previous = loaded?.previous ?? (week ? addDays(week, -7) : null);
    const next = loaded ? loaded.next : week ? addDays(week, 7) : null;
    const isCurrent = loaded ? loaded.is_current : week === '';
    const canGoNext = next !== null && !isCurrent;

    return (
        <div
            role="group"
            aria-label="Week"
            className="flex flex-wrap items-center gap-2"
        >
            <Button
                size="icon"
                aria-label="Previous week"
                locked={previous === null}
                onClick={() => previous !== null && go(previous)}
            >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <label htmlFor={id} className="sr-only">
                Go to the week of
            </label>
            <input
                id={id}
                type="date"
                max={manilaToday()}
                value={draft ?? (week || loaded?.start || '')}
                onChange={(event) => {
                    const { value } = event.target;
                    setDraft(value);
                    window.clearTimeout(typing.current);

                    if (isFuelWeekDate(value)) {
                        typing.current = window.setTimeout(
                            () => goToDraft(value),
                            TYPING_DELAY_MS,
                        );
                    }
                }}
                onBlur={() => goToDraft(draft)}
                onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                        goToDraft(draft);
                    }
                }}
                className="h-11 min-w-0 rounded-lg border border-border-control bg-surface px-2.5 text-sm text-ink focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-10"
            />
            <Button
                size="icon"
                aria-label="Next week"
                locked={!canGoNext}
                onClick={() =>
                    next !== null && go(next > manilaToday() ? '' : next)
                }
            >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button size="lg" locked={isCurrent} onClick={() => go('')}>
                This week
            </Button>
        </div>
    );
}
