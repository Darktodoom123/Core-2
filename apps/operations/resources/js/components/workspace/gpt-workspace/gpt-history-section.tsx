import { router } from '@inertiajs/react';
import { Clock, RefreshCw } from 'lucide-react';
import {
    Button,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { GptDisclosure } from './gpt-disclosure';
import {
    isRecommendationExpired,
    recommendationStatusLabel,
    sentenceCase,
} from './gpt-recommendation-helpers';
import type { GptRecommendationsSurfaceState } from './use-gpt-recommendations-surface';

export function GptHistorySection({
    state,
}: {
    state: GptRecommendationsSurfaceState;
}) {
    // React Compiler cannot compile the try/finally blocks in useGptRecommendationsSurface, so this
    // surface has never been memoised. Keep it opted out until memoisation is tested here.
    'use no memo';

    const {
        historyPagination,
        capabilities,
        setSelectedForDetails,
        setModalTrigger,
        retryingId,
        setRetryingId,
        recommendationDetails,
        clockNow,
        history,
        historyFilter,
        setHistoryFilter,
        acceptedHistoryCount,
        rejectedHistoryCount,
        expiredHistoryCount,
        filteredHistory,
        navigateHistoryPage,
    } = state;

    const failedCount = history.filter((rec) => rec.status === 'failed').length;

    return (
        <>
            <GptDisclosure
                title="Recommendation decision history"
                hint={failedCount > 0 ? `${failedCount} failed` : undefined}
                defaultOpen={(historyPagination?.current_page ?? 1) > 1}
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-ink-soft">
                        Retained decisions are available for 90 days. Filters
                        apply to the current page.
                    </p>
                    {history.length > 0 && (
                        <div
                            className="flex flex-wrap gap-1 rounded-lg bg-surface-subtle p-1 text-xs"
                            role="group"
                            aria-label="Filter this page of decision history"
                        >
                            <button
                                type="button"
                                aria-pressed={historyFilter === 'all'}
                                onClick={() => setHistoryFilter('all')}
                                className={cn(
                                    'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                    historyFilter === 'all'
                                        ? 'bg-surface font-semibold text-ink shadow-xs'
                                        : 'text-ink-soft hover:text-ink',
                                )}
                            >
                                All ({history.length})
                            </button>
                            {acceptedHistoryCount > 0 && (
                                <button
                                    type="button"
                                    aria-pressed={historyFilter === 'accepted'}
                                    onClick={() => setHistoryFilter('accepted')}
                                    className={cn(
                                        'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                        historyFilter === 'accepted'
                                            ? 'bg-surface font-semibold text-success-strong shadow-xs'
                                            : 'text-success-strong hover:text-ink',
                                    )}
                                >
                                    Accepted ({acceptedHistoryCount})
                                </button>
                            )}
                            {rejectedHistoryCount > 0 && (
                                <button
                                    type="button"
                                    aria-pressed={historyFilter === 'rejected'}
                                    onClick={() => setHistoryFilter('rejected')}
                                    className={cn(
                                        'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                        historyFilter === 'rejected'
                                            ? 'bg-surface font-semibold text-danger shadow-xs'
                                            : 'text-danger hover:text-danger-strong',
                                    )}
                                >
                                    Rejected ({rejectedHistoryCount})
                                </button>
                            )}
                            {expiredHistoryCount > 0 && (
                                <button
                                    type="button"
                                    aria-pressed={historyFilter === 'expired'}
                                    onClick={() => setHistoryFilter('expired')}
                                    className={cn(
                                        'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                        historyFilter === 'expired'
                                            ? 'bg-surface font-semibold text-warning-strong shadow-xs'
                                            : 'text-warning-strong hover:text-ink',
                                    )}
                                >
                                    Expired ({expiredHistoryCount})
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {history.length === 0 ? (
                    <SectionCard className="p-6">
                        <div className="mx-auto max-w-xl text-center">
                            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-ink-soft">
                                <Clock className="h-5 w-5" />
                            </div>
                            <h4 className="mt-2.5 text-sm font-semibold text-ink">
                                No historical decisions logged yet
                            </h4>
                            <p className="mt-1 text-xs text-ink-soft">
                                When proposals are accepted, rejected, or expire
                                after their 15-minute validity window, complete
                                forensic audit records (including reasoning,
                                token volume, model latency, and cost) will
                                appear here.
                            </p>
                        </div>
                    </SectionCard>
                ) : (
                    <SectionCard className="overflow-hidden">
                        <div
                            className="workspace-scroll-region"
                            role="region"
                            aria-label="GPT recommendations table scroll region"
                            tabIndex={0}
                        >
                            <Table
                                density="compact"
                                stack
                                stickyHeader
                                containerClassName="border-0 rounded-none overflow-x-visible"
                                aria-label="AI recommendation decision history"
                            >
                                <TableHeader>
                                    <TableRow hoverable={false}>
                                        <TableHead scope="col">
                                            Status
                                        </TableHead>
                                        <TableHead scope="col">
                                            Proposal
                                        </TableHead>
                                        <TableHead scope="col">
                                            Purpose
                                        </TableHead>
                                        <TableHead scope="col">Model</TableHead>
                                        <TableHead scope="col">
                                            Cost / tokens
                                        </TableHead>
                                        <TableHead scope="col">
                                            Requested by
                                        </TableHead>
                                        <TableHead scope="col">
                                            Decided by
                                        </TableHead>
                                        <TableHead scope="col">
                                            Decided at
                                        </TableHead>
                                        <TableHead
                                            scope="col"
                                            className="text-right"
                                        >
                                            Action
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredHistory.map((rec) => (
                                        <TableRow
                                            key={rec.id}
                                            selected={
                                                recommendationDetails?.id ===
                                                rec.id
                                            }
                                            className="text-xs"
                                        >
                                            <TableCell label="Status">
                                                <div className="space-y-1">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
                                                            rec.status ===
                                                                'accepted'
                                                                ? 'border border-line bg-surface-subtle text-success-strong'
                                                                : rec.status ===
                                                                    'rejected'
                                                                  ? 'bg-danger-soft text-danger-strong'
                                                                  : rec.status ===
                                                                          'stale' ||
                                                                      Boolean(
                                                                          rec.is_stale,
                                                                      ) ||
                                                                      isRecommendationExpired(
                                                                          rec,
                                                                          clockNow,
                                                                      )
                                                                    ? 'bg-warning-soft text-warning-strong'
                                                                    : 'bg-surface-subtle text-ink-soft',
                                                        )}
                                                    >
                                                        {recommendationStatusLabel(
                                                            rec,
                                                            clockNow,
                                                        )}
                                                    </span>
                                                    {rec.error_message && (
                                                        <p
                                                            className="max-w-xs text-xs text-danger"
                                                            role="status"
                                                        >
                                                            {rec.error_message}
                                                        </p>
                                                    )}
                                                </div>
                                            </TableCell>

                                            <TableCell
                                                label="Proposal"
                                                className="font-mono font-semibold whitespace-nowrap text-ink"
                                            >
                                                #{rec.id}
                                                <span className="block text-xs font-normal text-ink-soft">
                                                    Dispatch #{rec.subject_id}
                                                </span>
                                            </TableCell>

                                            <TableCell
                                                label="Purpose"
                                                className="font-medium text-ink"
                                            >
                                                {sentenceCase(rec.purpose)}
                                            </TableCell>

                                            <TableCell
                                                label="Model"
                                                className="font-mono text-xs text-ink-soft"
                                            >
                                                {rec.model}
                                            </TableCell>

                                            <TableCell
                                                label="Cost / tokens"
                                                className="text-xs text-ink-soft tabular-nums"
                                            >
                                                <span>
                                                    {rec.cost_usd !== null
                                                        ? `$${rec.cost_usd.toFixed(4)}`
                                                        : '—'}
                                                </span>
                                                {rec.usage && (
                                                    <span className="block text-xs text-ink-soft">
                                                        {rec.usage.total_tokens.toLocaleString()}{' '}
                                                        tok
                                                    </span>
                                                )}
                                            </TableCell>

                                            <TableCell
                                                label="Requested by"
                                                className="text-xs text-ink"
                                            >
                                                {rec.requested_by.name}
                                            </TableCell>

                                            <TableCell
                                                label="Decided by"
                                                className="text-xs text-ink"
                                            >
                                                {rec.decided_by?.name ||
                                                    rec.decided_by_name ||
                                                    'N/A'}
                                            </TableCell>

                                            <TableCell
                                                label="Decided at"
                                                className="text-xs whitespace-nowrap text-ink-soft tabular-nums"
                                            >
                                                {rec.decided_at
                                                    ? formatDateTime(
                                                          rec.decided_at,
                                                      )
                                                    : '—'}
                                            </TableCell>

                                            <TableCell
                                                label="Action"
                                                className="text-right"
                                            >
                                                <div className="flex justify-end gap-2">
                                                    <Button
                                                        size="sm"
                                                        variant="quiet"
                                                        onClick={(event) => {
                                                            setModalTrigger(
                                                                event.currentTarget,
                                                            );
                                                            setSelectedForDetails(
                                                                rec,
                                                            );
                                                        }}
                                                    >
                                                        View details
                                                    </Button>
                                                    {capabilities.retry_gpt_recommendation &&
                                                        rec.is_retryable && (
                                                            <Button
                                                                size="sm"
                                                                variant="secondary"
                                                                disabled={
                                                                    retryingId ===
                                                                    rec.id
                                                                }
                                                                onClick={() => {
                                                                    setRetryingId(
                                                                        rec.id,
                                                                    );
                                                                    router.post(
                                                                        rec.retry_url,
                                                                        {},
                                                                        {
                                                                            onFinish:
                                                                                () =>
                                                                                    setRetryingId(
                                                                                        null,
                                                                                    ),
                                                                        },
                                                                    );
                                                                }}
                                                            >
                                                                <RefreshCw
                                                                    className={cn(
                                                                        'mr-1 h-3.5 w-3.5',
                                                                        retryingId ===
                                                                            rec.id &&
                                                                            'animate-spin',
                                                                    )}
                                                                    aria-hidden="true"
                                                                />
                                                                {retryingId ===
                                                                rec.id
                                                                    ? 'Retrying…'
                                                                    : 'Retry'}
                                                            </Button>
                                                        )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </SectionCard>
                )}
                {historyPagination && historyPagination.last_page > 1 && (
                    <nav
                        aria-label="Recommendation history pages"
                        className="flex items-center justify-between gap-3"
                    >
                        <Button
                            variant="secondary"
                            disabled={historyPagination.current_page <= 1}
                            onClick={() =>
                                navigateHistoryPage(
                                    historyPagination.current_page - 1,
                                )
                            }
                        >
                            Previous page
                        </Button>
                        <span className="text-xs text-ink-soft tabular-nums">
                            Showing {historyPagination.from ?? 0}–
                            {historyPagination.to ?? 0} of{' '}
                            {historyPagination.total} retained decisions · page{' '}
                            {historyPagination.current_page} of{' '}
                            {historyPagination.last_page}
                        </span>
                        <Button
                            variant="secondary"
                            disabled={
                                historyPagination.current_page >=
                                historyPagination.last_page
                            }
                            onClick={() =>
                                navigateHistoryPage(
                                    historyPagination.current_page + 1,
                                )
                            }
                        >
                            Next page
                        </Button>
                    </nav>
                )}
            </GptDisclosure>
        </>
    );
}
