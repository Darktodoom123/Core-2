import { ReadinessChip } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { ResourceRow } from './dispatch-resources-types';
import type { DispatchResourcesState } from './use-dispatch-resources';

export function ResourceTable({ state }: { state: DispatchResourcesState }) {
    const {
        refreshing,
        query,
        date,
        rows,
        selectedRow,
        setSelectedRowKey,
        setInspectorDismissed,
    } = state;

    const selectRow = (row: ResourceRow) => {
        setInspectorDismissed(false);
        setSelectedRowKey(`assets:${row.id}`);
    };

    return (
        <>
            {rows.length === 0 ? (
                <p className="p-6 text-sm text-ink-soft">
                    {refreshing
                        ? 'Loading resources…'
                        : query
                          ? 'No matches. Try another search.'
                          : 'No asset records are loaded for your access.'}
                </p>
            ) : (
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Resource results"
                    className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <table
                        aria-label="Units and their availability"
                        className="w-full border-collapse text-left text-sm"
                    >
                        <thead>
                            <tr className="border-b border-line bg-surface text-xs font-bold text-ink-soft">
                                <th className="px-4 py-2.5 sm:px-5">Unit</th>
                                <th className="px-4 py-2.5">Readiness</th>
                                <th className="px-4 py-2.5 sm:px-5">Today</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-divider">
                            {rows.map((row) => {
                                const isSelected = selectedRow?.id === row.id;

                                return (
                                    <tr
                                        key={row.id}
                                        onClick={() => selectRow(row)}
                                        className={cn(
                                            'cursor-pointer transition-colors',
                                            isSelected
                                                ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                : 'hover:bg-surface-subtle/60',
                                        )}
                                    >
                                        <td className="px-4 py-3 align-top sm:px-5">
                                            <button
                                                type="button"
                                                onClick={() => selectRow(row)}
                                                aria-pressed={isSelected}
                                                className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                            >
                                                <span className="font-semibold text-ink">
                                                    {row.name}
                                                </span>
                                                <span className="mt-0.5 block text-xs text-ink-soft">
                                                    {row.detail}
                                                </span>
                                            </button>
                                        </td>
                                        <td className="px-4 py-3 align-top">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {row.hasOverlap ? (
                                                    <ReadinessChip
                                                        tone="danger"
                                                        label="Overlap"
                                                    />
                                                ) : row.warning ? (
                                                    <ReadinessChip
                                                        tone="warning"
                                                        label="Needs attention"
                                                    />
                                                ) : (
                                                    <ReadinessChip
                                                        tone="ready"
                                                        label="Ready"
                                                    />
                                                )}
                                                <span className="text-xs text-ink-soft">
                                                    {row.status}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 align-top sm:px-5">
                                            {row.commitments.length === 0 ? (
                                                <p className="text-xs text-ink-soft">
                                                    Free on {date}
                                                </p>
                                            ) : (
                                                <p className="text-xs font-medium text-ink">
                                                    {row.commitments
                                                        .map((j) => j.reference)
                                                        .join(', ')}
                                                </p>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );
}
