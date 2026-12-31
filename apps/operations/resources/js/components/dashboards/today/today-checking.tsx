import { TriangleAlert } from 'lucide-react';
import type { DoNowItem } from './today-model';

const WAITING_ROWS = [0, 1, 2];

/** Units held and hours limits are said before the dispatches are checked. */
const isSafetyItem = ({ icon, tone }: DoNowItem) =>
    icon === 'blocked' || icon === 'hours' || tone === 'danger';

/**
 * Holds the place of the next decision and the list until the dispatches of
 * today and tomorrow are in: what they add goes above what is already known,
 * so a button shown now would move away from under the pointer.
 */
export function TodayChecking({ known }: { known: DoNowItem[] }) {
    const safety = known.filter(isSafetyItem);

    return (
        <>
            <section
                aria-labelledby="today-hero-title"
                aria-busy="true"
                className="min-h-[196px] rounded-xl border border-line bg-surface px-4 pt-[22px] pb-4 shadow-(--shadow-hero) sm:px-8"
            >
                <p className="text-xs font-bold text-warning">Next decision</p>
                <h2
                    id="today-hero-title"
                    className="mt-[9px] text-2xl leading-[29px] font-bold text-ink"
                >
                    Checking what needs you…
                </h2>
                {safety.length > 0 && (
                    <ul
                        aria-label="Already known"
                        className="mt-3 space-y-2 text-sm leading-5"
                    >
                        {safety.map((item) => (
                            <li key={item.key} className="flex gap-2.5">
                                <TriangleAlert
                                    className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 break-words text-ink-soft">
                                    <span className="font-semibold text-ink">
                                        {item.title}
                                    </span>
                                    {item.facts && <span> · {item.facts}</span>}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <div
                aria-hidden="true"
                className="divide-y divide-divider rounded-xl border border-line bg-surface shadow-(--shadow-card)"
            >
                <div className="h-[54px]" />
                {WAITING_ROWS.map((row) => (
                    <div
                        key={row}
                        className="flex h-[68px] items-center gap-4 px-4 sm:px-6"
                    >
                        <div className="h-8 w-8 shrink-0 rounded-lg bg-surface-subtle" />
                        <div className="h-4 w-2/3 rounded bg-surface-subtle" />
                    </div>
                ))}
            </div>
        </>
    );
}
