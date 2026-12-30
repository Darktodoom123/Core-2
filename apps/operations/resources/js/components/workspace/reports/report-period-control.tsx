import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui';
import { reportSelectClass } from './report-parts';
import {
    PERIOD_PRESETS,
    periodLabel,
    presetOf,
    presetRange,
    rangeProblem,
} from './report-period';
import type { PeriodPreset, ReportPeriodValue } from './report-period';

type Choice = PeriodPreset | 'all';

/** The one period control of every report. */
export function ReportPeriodControl({
    period,
    allowAll,
    onChange,
}: {
    period: ReportPeriodValue;
    /** Record lists can also show every date. */
    allowAll: boolean;
    onChange: (next: ReportPeriodValue) => void;
}) {
    const id = useId();
    const [ownOpen, setOwnOpen] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const showAll = allowAll && period.all;
    const choice: Choice = ownOpen ? 'own' : showAll ? 'all' : presetOf(period);

    const choose = (next: Choice) => {
        setProblem(null);
        setOwnOpen(next === 'own');

        if (next === 'all') {
            onChange({ ...period, all: true });
        } else if (next !== 'own') {
            onChange({ ...presetRange(next), all: false });
        }
    };

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const from = String(data.get('from') ?? '');
        const to = String(data.get('to') ?? '');
        const found = rangeProblem(from, to);
        setProblem(found);

        if (!found) {
            onChange({ from, to, all: false });
        }
    };

    return (
        <div className="flex min-w-0 flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
                <label
                    htmlFor={`${id}-period`}
                    className="text-xs font-medium text-ink-soft"
                >
                    Period
                </label>
                <select
                    id={`${id}-period`}
                    value={choice}
                    onChange={(event) => choose(event.target.value as Choice)}
                    className={reportSelectClass}
                >
                    {PERIOD_PRESETS.map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                    {allowAll && <option value="all">All dates</option>}
                </select>
            </div>

            {choice === 'own' && (
                <form
                    key={`${period.from}|${period.to}`}
                    onSubmit={submit}
                    noValidate
                    aria-label="Own dates"
                    className="flex flex-wrap items-end gap-2"
                >
                    {(['from', 'to'] as const).map((name) => (
                        <label
                            key={name}
                            className="flex flex-col gap-1 text-xs font-medium text-ink-soft"
                        >
                            {name === 'from' ? 'First day' : 'Last day'}
                            <input
                                type="date"
                                name={name}
                                required
                                defaultValue={period[name]}
                                aria-invalid={problem ? true : undefined}
                                aria-describedby={
                                    problem ? `${id}-problem` : undefined
                                }
                                className={reportSelectClass}
                            />
                        </label>
                    ))}
                    <Button type="submit" variant="secondary" size="sm">
                        Show
                    </Button>
                </form>
            )}

            <p className="pb-2 text-sm text-ink-soft tabular-nums">
                {showAll ? 'Every date' : periodLabel(period.from, period.to)}
            </p>

            {problem && (
                <p
                    id={`${id}-problem`}
                    role="alert"
                    className="w-full text-xs font-medium text-danger-strong"
                >
                    {problem}
                </p>
            )}
        </div>
    );
}
