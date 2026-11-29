import type { ReactNode } from 'react';
import { Button } from '@/components/ui';
import type { PaginationMeta } from '@/types/workspace';

export interface ListPagerProps {
    page: PaginationMeta | undefined;
    /** Rows shown when the server sent no page information. */
    shown: number;
    /** Singular and plural, for example ['request', 'requests']. */
    noun: readonly [string, string];
    /** Names the page navigation, for example "Fuel request pages". */
    label: string;
    pending: boolean;
    onPage: (page: number) => void;
    children?: ReactNode;
}

/** "1–25 of 102 requests" with previous and next, or "5 requests" on one page. */
export function ListPager({
    page,
    shown,
    noun,
    label,
    pending,
    onPage,
    children,
}: ListPagerProps) {
    const counted = (count: number) =>
        `${count} ${count === 1 ? noun[0] : noun[1]}`;
    const summary = page
        ? page.last_page > 1
            ? `${(page.current_page - 1) * page.per_page + 1}–${Math.min(page.current_page * page.per_page, page.total)} of ${page.total} ${noun[1]}`
            : counted(page.total)
        : counted(shown);

    return (
        <div className="flex min-h-row flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2 text-xs text-ink-soft sm:px-5 lg:px-7">
            <span role="status" aria-live="polite">
                {summary}
                {children}
            </span>
            {page && page.last_page > 1 && (
                <nav aria-label={label} className="flex items-center gap-2">
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending || page.current_page <= 1}
                        onClick={() => onPage(page.current_page - 1)}
                    >
                        Previous page
                    </Button>
                    <span className="tabular-nums">
                        Page {page.current_page} of {page.last_page}
                    </span>
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={
                            pending || page.current_page >= page.last_page
                        }
                        onClick={() => onPage(page.current_page + 1)}
                    >
                        Next page
                    </Button>
                </nav>
            )}
        </div>
    );
}
