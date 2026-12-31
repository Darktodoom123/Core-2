import { MoreHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

export interface MoreMenuItem {
    label: string;
    onSelect: () => void;
    danger?: boolean;
}

/** The More menu beside the page's one gold action: everything else lives here. */
export function MoreMenu({ items }: { items: MoreMenuItem[] }) {
    const [open, setOpen] = useState(false);
    const menuId = useId();
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const enterMenuRef = useRef(false);

    useEffect(() => {
        if (!open) {
            return;
        }

        if (enterMenuRef.current) {
            enterMenuRef.current = false;
            menuRef.current
                ?.querySelector<HTMLElement>('[role="menuitem"]')
                ?.focus();
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);

        return () =>
            document.removeEventListener('pointerdown', handlePointerDown);
    }, [open]);

    if (items.length === 0) {
        return null;
    }

    const closeToTrigger = () => {
        setOpen(false);
        triggerRef.current?.focus();
    };

    const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeToTrigger();

            return;
        }

        if (event.key === 'Tab') {
            setOpen(false);

            return;
        }

        const entries = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
                '[role="menuitem"]',
            ),
        );
        const current = entries.indexOf(document.activeElement as HTMLElement);
        const targets: Record<string, number> = {
            ArrowDown: (current + 1) % entries.length,
            ArrowUp: (current - 1 + entries.length) % entries.length,
            Home: 0,
            End: entries.length - 1,
        };
        const target = targets[event.key];

        if (target !== undefined) {
            event.preventDefault();
            entries[target]?.focus();
        }
    };

    return (
        <div ref={containerRef} className="relative ml-auto">
            <Button
                ref={triggerRef}
                variant="secondary"
                size="icon"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label="More dispatch actions"
                onClick={(event) => {
                    // A click made with Enter or Space has no pointer detail.
                    enterMenuRef.current = event.detail === 0 && !open;
                    setOpen((value) => !value);
                }}
                onKeyDown={(event) => {
                    if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        enterMenuRef.current = true;
                        setOpen(true);
                    }
                }}
            >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
            {open && (
                <div
                    ref={menuRef}
                    id={menuId}
                    role="menu"
                    aria-label="More dispatch actions"
                    className="absolute right-0 z-30 mt-1.5 min-w-56 rounded-lg border border-line bg-surface py-1 shadow-(--shadow-hero)"
                    onKeyDown={moveFocus}
                >
                    {items.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            tabIndex={-1}
                            onClick={() => {
                                // A dialog opened next hands focus back here.
                                closeToTrigger();
                                item.onSelect();
                            }}
                            className={cn(
                                'flex min-h-9 w-full items-center px-3 py-2 text-left text-sm hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                item.danger ? 'text-danger' : 'text-ink',
                            )}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
