import { MoreHorizontal } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface RowActionItem {
    id?: string;
    label: string;
    onSelect: () => void;
    tone?: 'default' | 'danger';
    disabled?: boolean;
    icon?: ReactNode;
    'data-testid'?: string;
}

export interface RowActionsProps {
    label?: string;
    items: RowActionItem[];
    align?: 'end' | 'start';
    triggerTestId?: string;
    className?: string;
}

/**
 * Accessible WAI-ARIA APG Menu Button for table and list row overflow actions.
 * Keeps destructive or secondary actions out of the primary row scan line.
 */
export function RowActions({
    label = 'More row actions',
    items,
    align = 'end',
    triggerTestId,
    className,
}: RowActionsProps) {
    const visibleItems = items.filter(Boolean);
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const menuId = `row-actions-menu-${useId().replace(/:/g, '')}`;

    const enabledIndices = visibleItems
        .map((item, index) => (item.disabled ? -1 : index))
        .filter((index) => index !== -1);

    const closeMenu = useCallback((restoreFocus: boolean) => {
        setOpen(false);
        if (restoreFocus) {
            window.requestAnimationFrame(() => {
                triggerRef.current?.focus();
            });
        }
    }, []);

    const focusItemAt = useCallback((index: number) => {
        setActiveIndex(index);
        window.requestAnimationFrame(() => {
            itemRefs.current[index]?.focus();
        });
    }, []);

    const openMenu = useCallback(
        (target: 'first' | 'last' = 'first') => {
            if (enabledIndices.length === 0) {
                return;
            }
            const initialIndex =
                target === 'last'
                    ? enabledIndices[enabledIndices.length - 1]
                    : enabledIndices[0];
            setOpen(true);
            focusItemAt(initialIndex);
        },
        [enabledIndices, focusItemAt],
    );

    useEffect(() => {
        if (!open) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !containerRef.current?.contains(event.target)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
        };
    }, [open]);

    if (visibleItems.length === 0) {
        return null;
    }

    const handleTriggerKeyDown = (
        event: ReactKeyboardEvent<HTMLButtonElement>,
    ) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            openMenu('first');
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu('last');
        }
    };

    const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeMenu(true);
            return;
        }

        if (event.key === 'Tab') {
            setOpen(false);
            return;
        }

        if (enabledIndices.length === 0) {
            return;
        }

        const currentPos = enabledIndices.indexOf(activeIndex);

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            const nextPos =
                currentPos === -1
                    ? 0
                    : (currentPos + 1) % enabledIndices.length;
            focusItemAt(enabledIndices[nextPos]);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            const prevPos =
                currentPos <= 0
                    ? enabledIndices.length - 1
                    : currentPos - 1;
            focusItemAt(enabledIndices[prevPos]);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusItemAt(enabledIndices[0]);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusItemAt(enabledIndices[enabledIndices.length - 1]);
        }
    };

    return (
        <div
            ref={containerRef}
            data-row-actions=""
            className={cn('relative inline-flex', className)}
        >
            <button
                ref={triggerRef}
                type="button"
                data-testid={triggerTestId}
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                onClick={(event) => {
                    event.stopPropagation();
                    if (open) {
                        closeMenu(false);
                    } else {
                        openMenu('first');
                    }
                }}
                onKeyDown={handleTriggerKeyDown}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-transparent text-ink-soft transition-colors hover:border-line hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-8 lg:min-w-8 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
            >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>

            {open && (
                <div
                    id={menuId}
                    role="menu"
                    aria-label={label}
                    onKeyDown={handleMenuKeyDown}
                    onClick={(event) => event.stopPropagation()}
                    className={cn(
                        'ui-anchored-menu elevation-3 absolute top-full z-(--z-drawer) mt-1.5 min-w-44 rounded-xl border border-border-raised bg-surface p-1.5 text-ink',
                        align === 'end' ? 'right-0' : 'left-0',
                    )}
                >
                    {visibleItems.map((item, index) => (
                        <button
                            key={item.id ?? item.label}
                            ref={(element) => {
                                itemRefs.current[index] = element;
                            }}
                            type="button"
                            role="menuitem"
                            tabIndex={index === activeIndex ? 0 : -1}
                            disabled={item.disabled}
                            data-testid={item['data-testid']}
                            onClick={() => {
                                if (item.disabled) {
                                    return;
                                }
                                setOpen(false);
                                item.onSelect();
                            }}
                            className={cn(
                                'flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 [@media(pointer:coarse)]:min-h-11',
                                item.tone === 'danger'
                                    ? 'text-danger-strong hover:bg-danger-soft/70'
                                    : 'text-ink hover:bg-surface-subtle',
                            )}
                        >
                            {item.icon && (
                                <span
                                    className="shrink-0"
                                    aria-hidden="true"
                                >
                                    {item.icon}
                                </span>
                            )}
                            <span className="min-w-0 flex-1 truncate">
                                {item.label}
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
