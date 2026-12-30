import type { ReactNode } from 'react';
import { Panel } from '@/components/ui';
import { cn } from '@/lib/utils';

export function Tile({
    label,
    value,
    hint,
    tone,
}: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    tone?: 'danger';
}) {
    return (
        <div className="min-w-0 rounded-lg border border-line bg-surface px-3 py-2.5">
            <div className="text-[11px] font-semibold text-ink-soft">
                {label}
            </div>
            <div
                className={cn(
                    'mt-0.5 truncate text-lg font-bold text-ink tabular-nums',
                    tone === 'danger' && 'text-danger-strong',
                )}
            >
                {value}
            </div>
            {hint && (
                <div className="truncate text-[11px] text-ink-soft">{hint}</div>
            )}
        </div>
    );
}

export function Section({
    icon,
    title,
    count,
    children,
}: {
    icon: ReactNode;
    title: string;
    count?: number;
    children: ReactNode;
}) {
    return (
        <Panel className="overflow-hidden p-0">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <span className="text-ink-soft">{icon}</span>
                <h3 className="text-sm font-semibold text-ink">{title}</h3>
                {count !== undefined && (
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                        {count}
                    </span>
                )}
            </div>
            <div className="p-4">{children}</div>
        </Panel>
    );
}

export function DataTable({
    label,
    headers,
    rows,
    empty,
    numeric = [],
}: {
    label?: string;
    headers: string[];
    rows: ReactNode[][];
    empty: string;
    numeric?: number[];
}) {
    if (rows.length === 0) {
        return <p className="text-sm text-ink-soft">{empty}</p>;
    }

    return (
        <div
            role="region"
            aria-label={label ?? 'Weekly report table'}
            tabIndex={0}
            className="-mx-4 overflow-x-auto px-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
        >
            <table className="w-full min-w-[640px] text-left text-sm">
                <caption className="sr-only">
                    {label ?? 'Weekly report table'}
                </caption>
                <thead>
                    <tr className="border-b border-line text-xs tracking-wide text-ink-soft uppercase">
                        {headers.map((header, i) => (
                            <th
                                key={header}
                                className={cn(
                                    'py-2 pr-3 font-semibold',
                                    numeric.includes(i) && 'text-right',
                                )}
                            >
                                {header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-line">
                    {rows.map((row, r) => (
                        <tr key={r} className="align-top">
                            {row.map((cell, i) => (
                                <td
                                    key={i}
                                    className={cn(
                                        'py-2 pr-3 text-ink',
                                        numeric.includes(i) &&
                                            'text-right tabular-nums',
                                    )}
                                >
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
