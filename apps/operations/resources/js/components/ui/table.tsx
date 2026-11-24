import {
    createContext,
    forwardRef,
    useContext,
    useEffect,
    useRef,
    useState,
} from 'react';
import type {
    HTMLAttributes,
    TdHTMLAttributes,
    ThHTMLAttributes,
} from 'react';
import { cn } from '@/lib/utils';

type TableDensity = 'comfortable' | 'compact';

interface TableLayout {
    density: TableDensity;
    stack: boolean;
    stickyHeader: boolean;
    headerStuck: boolean;
}

const TableLayoutContext = createContext<TableLayout>({
    density: 'comfortable',
    stack: false,
    stickyHeader: false,
    headerStuck: false,
});

/** Explicit table roles, kept on stacked tables whose CSS changes `display`. */
function stackRole(stack: boolean, role: string): string | undefined {
    return stack ? role : undefined;
}

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
    containerClassName?: string;
    /** Accessible name for the scrollable wrapper when keyboard users scroll horizontally. */
    scrollLabel?: string;
    /** `compact` uses 40px rows (`h-row`) and sentence-case headers. */
    density?: TableDensity;
    /**
     * Below 760px, show each row as a stacked block with its cell labels.
     * Give every TableCell a `label` that matches its column header.
     */
    stack?: boolean;
    /** Keeps column headers sticky at the top of a scrollable container. */
    stickyHeader?: boolean;
}

export const Table = forwardRef<HTMLTableElement, TableProps>(
    (
        {
            className,
            containerClassName,
            scrollLabel,
            density = 'comfortable',
            stack = false,
            stickyHeader = false,
            ...props
        },
        ref,
    ) => {
        const scrollRef = useRef<HTMLDivElement>(null);
        const sentinelRef = useRef<HTMLDivElement>(null);
        const [headerStuck, setHeaderStuck] = useState(false);

        // Fallback stuck-state detector for browsers without CSS scroll-state queries.
        useEffect(() => {
            if (
                !stickyHeader ||
                typeof IntersectionObserver === 'undefined' ||
                !sentinelRef.current
            ) {
                return;
            }

            const observer = new IntersectionObserver(
                (entries) => {
                    const entry = entries[0];
                    if (entry) {
                        setHeaderStuck(!entry.isIntersecting);
                    }
                },
                {
                    root: scrollRef.current,
                    threshold: 0,
                },
            );

            observer.observe(sentinelRef.current);

            return () => observer.disconnect();
        }, [stickyHeader]);

        return (
            <TableLayoutContext.Provider
                value={{ density, stack, stickyHeader, headerStuck }}
            >
                <div
                    ref={scrollRef}
                    role={scrollLabel ? 'region' : undefined}
                    aria-label={scrollLabel}
                    tabIndex={scrollLabel ? 0 : undefined}
                    className={cn(
                        'ui-table-scroll relative w-full overflow-x-auto rounded-lg border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                        (stack || stickyHeader) && 'ui-table-container',
                        containerClassName,
                    )}
                >
                    {stickyHeader && (
                        <div
                            ref={sentinelRef}
                            aria-hidden="true"
                            className="pointer-events-none h-px w-full"
                        />
                    )}
                    <table
                        ref={ref}
                        role={stackRole(stack, 'table')}
                        className={cn(
                            'w-full caption-bottom text-sm text-ink',
                            stickyHeader && 'border-separate border-spacing-0',
                            stack && 'ui-table-stack',
                            className,
                        )}
                        {...props}
                    />
                </div>
            </TableLayoutContext.Provider>
        );
    },
);
Table.displayName = 'Table';

export const TableHeader = forwardRef<
    HTMLTableSectionElement,
    HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => {
    const { stack, stickyHeader, headerStuck } = useContext(TableLayoutContext);

    return (
        <thead
            ref={ref}
            role={stackRole(stack, 'rowgroup')}
            data-stuck={stickyHeader && headerStuck ? 'true' : undefined}
            className={cn(
                'border-b border-border-raised bg-surface-subtle font-semibold text-ink-soft',
                stickyHeader && 'ui-table-sticky-head',
                className,
            )}
            {...props}
        />
    );
});
TableHeader.displayName = 'TableHeader';

export const TableBody = forwardRef<
    HTMLTableSectionElement,
    HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => {
    const { stack } = useContext(TableLayoutContext);

    return (
        <tbody
            ref={ref}
            role={stackRole(stack, 'rowgroup')}
            className={cn('[&_tr:last-child]:border-0 divide-y divide-line', className)}
            {...props}
        />
    );
});
TableBody.displayName = 'TableBody';

export const TableFooter = forwardRef<
    HTMLTableSectionElement,
    HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
    <tfoot
        ref={ref}
        className={cn(
            'border-t border-line bg-surface-subtle font-medium text-ink',
            className,
        )}
        {...props}
    />
));
TableFooter.displayName = 'TableFooter';

export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
    hoverable?: boolean;
    selected?: boolean;
}

export const TableRow = forwardRef<HTMLTableRowElement, TableRowProps>(
    ({ className, hoverable = true, selected = false, ...props }, ref) => {
        const { density, stack } = useContext(TableLayoutContext);

        return (
            <tr
                ref={ref}
                role={stackRole(stack, 'row')}
                data-state={selected ? 'selected' : undefined}
                data-selected-row={selected ? 'true' : undefined}
                aria-selected={selected ? true : undefined}
                className={cn(
                    'border-b border-line transition-colors',
                    density === 'compact' &&
                        'h-row [@media(pointer:coarse)]:h-row-touch',
                    hoverable && 'hover:bg-surface-subtle',
                    selected &&
                        'ui-table-row-selected relative z-[1] bg-surface elevation-1 [&_td:first-child]:shadow-[inset_3px_0_0_0_var(--color-brand)]',
                    className,
                )}
                {...props}
            />
        );
    },
);
TableRow.displayName = 'TableRow';

export const TableHead = forwardRef<
    HTMLTableCellElement,
    ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => {
    const { density, stack } = useContext(TableLayoutContext);

    return (
        <th
            ref={ref}
            role={stackRole(stack, 'columnheader')}
            className={cn(
                density === 'compact'
                    ? 'h-row px-3 text-left align-middle text-xs font-semibold normal-case text-ink-soft [&:has([role=checkbox])]:pr-0'
                    : 'h-11 px-4 text-left align-middle text-xs font-semibold normal-case text-ink-soft [&:has([role=checkbox])]:pr-0',
                className,
            )}
            {...props}
        />
    );
});
TableHead.displayName = 'TableHead';

export interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
    /** Column name shown beside the value when a stacked table collapses. */
    label?: string;
}

export const TableCell = forwardRef<HTMLTableCellElement, TableCellProps>(
    ({ className, label, ...props }, ref) => {
        const { density, stack } = useContext(TableLayoutContext);

        return (
            <td
                ref={ref}
                role={stackRole(stack, 'cell')}
                data-label={label}
                className={cn(
                    density === 'compact'
                        ? 'px-3 py-2 align-middle text-sm text-ink [&:has([role=checkbox])]:pr-0'
                        : 'p-4 align-middle text-sm text-ink [&:has([role=checkbox])]:pr-0',
                    className,
                )}
                {...props}
            />
        );
    },
);
TableCell.displayName = 'TableCell';

export const TableCaption = forwardRef<
    HTMLTableCaptionElement,
    HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
    <caption
        ref={ref}
        className={cn('mt-4 text-xs text-ink-soft', className)}
        {...props}
    />
));
TableCaption.displayName = 'TableCaption';
