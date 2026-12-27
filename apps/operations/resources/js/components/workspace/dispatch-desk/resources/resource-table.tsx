import { ActiveSosMark } from '@/components/sos/active-sos';
import { ReadinessChip, StatusBadge } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatDeskDate } from '../dispatch-desk-helpers';
import {
    formatQualificationLine,
    isStaleHosShift,
    operatorBlockerLabel,
    standingNote,
} from './dispatch-resources-helpers';
import type { DispatchResourcesFullPageState } from './use-dispatch-resources-full-page';

export function ResourceTable({
    state,
}: {
    state: DispatchResourcesFullPageState;
}) {
    const {
        refreshing,
        kind,
        query,
        quickFilter,
        date,
        rows,
        selectedRow,
        peopleGroups,
        selectRow,
    } = state;

    return (
        <>
            {rows.length === 0 ? (
                <p className="p-6 text-sm text-ink-soft">
                    {refreshing
                        ? 'Loading resources…'
                        : query || quickFilter !== 'all'
                          ? 'No matches. Try another search or clear the filter.'
                          : `No ${kind === 'people' ? 'operator' : 'asset'} records are loaded for your access.`}
                </p>
            ) : kind === 'people' ? (
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Resource results"
                    className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <table className="w-full min-w-[640px] table-fixed border-collapse text-left text-sm">
                        <thead>
                            <tr className="border-b border-line bg-surface text-xs font-bold text-ink-soft">
                                <th className="w-[26%] px-4 py-2.5">
                                    Status &amp; blocker
                                </th>
                                <th className="w-[22%] px-4 py-2.5">
                                    Person &amp; role
                                </th>
                                <th className="px-4 py-2.5">
                                    Qualifications &amp; licence
                                </th>
                                <th className="w-[22%] px-4 py-2.5">
                                    Leave &amp; schedule
                                </th>
                            </tr>
                        </thead>
                        {peopleGroups.map((group) => (
                            <tbody key={group.id}>
                                <tr className="border-b border-divider bg-surface-subtle">
                                    <td colSpan={4} className="px-4 py-2">
                                        <span className="inline-flex items-center gap-2 text-[13px] font-bold text-ink">
                                            <span
                                                aria-hidden="true"
                                                className={cn(
                                                    'h-2.5 w-2.5 rounded-full',
                                                    group.dotClass,
                                                )}
                                            />
                                            {group.label}
                                            <span className="font-semibold text-ink-soft tabular-nums">
                                                {group.rows.length}
                                            </span>
                                        </span>
                                    </td>
                                </tr>
                                {group.rows.map((row) => {
                                    const isSelected =
                                        selectedRow?.id === row.id;
                                    const qual = formatQualificationLine(
                                        row.user,
                                    );
                                    const hos = row.user?.hos_summary ?? null;
                                    const note = standingNote(row);
                                    const scheduleLine =
                                        group.id === 'leave'
                                            ? {
                                                  text: `${row.status} · ${formatDeskDate(date)}`,
                                                  tone: 'ink' as const,
                                              }
                                            : isStaleHosShift(hos)
                                              ? {
                                                    text: 'Unclosed shift (>24 h)',
                                                    tone: 'danger' as const,
                                                }
                                              : hos?.dole_limit_reached
                                                ? {
                                                      text: '10 h cap · Next shift',
                                                      tone: 'danger' as const,
                                                  }
                                                : hos?.dole_warning
                                                  ? {
                                                        text: `${hos.hours_elapsed} h today · Near cap`,
                                                        tone: 'warning' as const,
                                                    }
                                                  : row.commitments.length > 0
                                                    ? {
                                                          text: row.commitments
                                                              .map(
                                                                  (j) =>
                                                                      j.reference,
                                                              )
                                                              .join(', '),
                                                          tone: 'ink' as const,
                                                      }
                                                    : {
                                                          text: 'No jobs this day',
                                                          tone: 'muted' as const,
                                                      };

                                    return (
                                        <tr
                                            key={row.id}
                                            onClick={() => selectRow(row)}
                                            className={cn(
                                                'cursor-pointer border-b border-divider transition-colors',
                                                isSelected
                                                    ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                    : 'bg-surface hover:bg-surface-subtle/60',
                                            )}
                                        >
                                            <td className="px-4 py-3 align-middle">
                                                {group.id === 'blocked' ? (
                                                    <ReadinessChip
                                                        tone="danger"
                                                        label={operatorBlockerLabel(
                                                            row,
                                                        )}
                                                    />
                                                ) : group.id === 'leave' ? (
                                                    <ReadinessChip
                                                        tone="neutral"
                                                        label={row.status}
                                                    />
                                                ) : row.unrecorded ? (
                                                    <StatusBadge status="unknown" />
                                                ) : group.id === 'check' ? (
                                                    <ReadinessChip
                                                        tone="neutral"
                                                        label={row.status}
                                                    />
                                                ) : (
                                                    <ReadinessChip
                                                        tone="ready"
                                                        label="Ready"
                                                    />
                                                )}
                                                {note && (
                                                    <span className="mt-1 block text-xs text-ink">
                                                        {note}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 align-middle">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        selectRow(row)
                                                    }
                                                    aria-pressed={isSelected}
                                                    className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                >
                                                    <span className="block text-xs font-semibold text-ink-soft tabular-nums">
                                                        #EMP-
                                                        {row.id} · Operator
                                                    </span>
                                                    <span className="mt-0.5 block text-sm font-semibold text-ink">
                                                        {row.name}
                                                    </span>
                                                </button>
                                                <ActiveSosMark
                                                    workerId={row.id}
                                                    className="mt-1"
                                                />
                                            </td>
                                            <td className="px-4 py-3 align-middle">
                                                {qual.tone === 'danger' ? (
                                                    <ReadinessChip
                                                        tone="danger"
                                                        className="rounded-lg whitespace-normal"
                                                        label={qual.text}
                                                    />
                                                ) : qual.tone === 'warning' ? (
                                                    <ReadinessChip
                                                        tone="warning"
                                                        className="rounded-lg whitespace-normal"
                                                        label={qual.text}
                                                    />
                                                ) : (
                                                    <span
                                                        className={cn(
                                                            'text-[13px]',
                                                            isSelected
                                                                ? 'font-medium text-ink'
                                                                : 'text-ink-soft',
                                                        )}
                                                    >
                                                        {qual.text}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 align-middle">
                                                {scheduleLine.tone ===
                                                'danger' ? (
                                                    <ReadinessChip
                                                        tone="danger"
                                                        label={
                                                            scheduleLine.text
                                                        }
                                                        className="rounded-lg whitespace-normal tabular-nums"
                                                    />
                                                ) : scheduleLine.tone ===
                                                  'warning' ? (
                                                    <ReadinessChip
                                                        tone="warning"
                                                        label={
                                                            scheduleLine.text
                                                        }
                                                        className="rounded-lg whitespace-normal tabular-nums"
                                                    />
                                                ) : (
                                                    <span
                                                        className={cn(
                                                            'text-[13px] tabular-nums',
                                                            scheduleLine.tone ===
                                                                'ink' ||
                                                                isSelected
                                                                ? 'font-medium text-ink'
                                                                : 'text-ink-soft',
                                                        )}
                                                    >
                                                        {scheduleLine.text}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        ))}
                    </table>
                </div>
            ) : (
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Resource results"
                    className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <table className="w-full border-collapse text-left text-sm">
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
