import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DetailPanelHookState } from './use-detail-panel';

export function DetailPanelActions({
    detail,
}: {
    detail: DetailPanelHookState;
}) {
    const {
        primaryAction,
        secondaryActions,
        moreActions,
        moreButtonLabel,
        customActions,
        actionNote,
        menuOpen,
        setMenuOpen,
        primaryLockedReasonId,
        moreContainerRef,
        moreTriggerRef,
        menuRef,
        focusMenuItemAt,
        handleTriggerKeyDown,
        handleMenuKeyDown,
        defaultMoreItems,
        breakGlassItems,
        showActionBar,
    } = detail;

    return (
        <>
            {/* Action bar directly under title (DS4 / X2) */}
            {showActionBar && (
                <div className="-mx-5 mt-4 space-y-2 border-b border-divider px-5 py-2.5">
                    {customActions}
                    {(primaryAction ||
                        secondaryActions.length > 0 ||
                        moreActions.length > 0) && (
                        <div
                            data-detail-action-bar="true"
                            className="flex flex-wrap items-center gap-2"
                        >
                            {primaryAction && (
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <Button
                                        size="md"
                                        className="shrink-0 px-3"
                                        variant={
                                            primaryAction.variant ?? 'primary'
                                        }
                                        locked={primaryAction.locked}
                                        disabled={primaryAction.busy}
                                        aria-describedby={
                                            primaryAction.locked &&
                                            primaryAction.lockedReason
                                                ? primaryLockedReasonId
                                                : undefined
                                        }
                                        onClick={primaryAction.onClick}
                                    >
                                        {primaryAction.icon}
                                        <span>{primaryAction.label}</span>
                                    </Button>
                                    {primaryAction.locked &&
                                        primaryAction.lockedReason && (
                                            <span
                                                id={primaryLockedReasonId}
                                                className="text-xs leading-4 text-ink-soft"
                                            >
                                                {primaryAction.lockedReason}
                                            </span>
                                        )}
                                </div>
                            )}

                            {secondaryActions.map((action) => (
                                <div
                                    key={action.id}
                                    className="flex items-center gap-1.5"
                                >
                                    <Button
                                        size="md"
                                        className="gap-1.5 px-2.5"
                                        variant="secondary"
                                        locked={action.locked}
                                        disabled={action.busy}
                                        title={
                                            action.locked
                                                ? action.lockedReason
                                                : undefined
                                        }
                                        aria-describedby={
                                            action.locked && action.lockedReason
                                                ? `${primaryLockedReasonId}-${action.id}`
                                                : undefined
                                        }
                                        onClick={action.onClick}
                                    >
                                        {action.icon}
                                        <span>{action.label}</span>
                                    </Button>
                                </div>
                            ))}

                            {moreActions.length > 0 && (
                                <div
                                    ref={moreContainerRef}
                                    className="relative ml-auto"
                                >
                                    <Button
                                        ref={moreTriggerRef}
                                        type="button"
                                        size="md"
                                        variant="secondary"
                                        className="h-9 w-9 px-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                                        aria-haspopup="menu"
                                        aria-expanded={menuOpen}
                                        aria-label={moreButtonLabel}
                                        onClick={() => {
                                            setMenuOpen((prev) => {
                                                const next = !prev;
                                                if (next) {
                                                    window.requestAnimationFrame?.(
                                                        () =>
                                                            focusMenuItemAt(0),
                                                    );
                                                }

                                                return next;
                                            });
                                        }}
                                        onKeyDown={handleTriggerKeyDown}
                                    >
                                        <MoreHorizontal
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </Button>

                                    {menuOpen && (
                                        <div
                                            ref={menuRef}
                                            role="menu"
                                            aria-label={moreButtonLabel}
                                            onKeyDown={handleMenuKeyDown}
                                            className="elevation-3 absolute right-0 z-(--z-drawer) mt-1.5 min-w-52 rounded-lg border border-border-raised bg-surface py-1 text-sm text-ink"
                                        >
                                            {defaultMoreItems.map((item) => (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    role="menuitem"
                                                    disabled={item.disabled}
                                                    onClick={() => {
                                                        setMenuOpen(false);
                                                        item.onClick();
                                                    }}
                                                    className={cn(
                                                        'flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                                        item.tone ===
                                                            'danger' &&
                                                            'text-danger-strong hover:bg-danger-soft/60',
                                                    )}
                                                >
                                                    {item.icon}
                                                    <span>{item.label}</span>
                                                </button>
                                            ))}

                                            {breakGlassItems.length > 0 && (
                                                <>
                                                    {defaultMoreItems.length >
                                                        0 && (
                                                        <hr className="my-1 border-line" />
                                                    )}
                                                    <div
                                                        role="presentation"
                                                        className="px-3 py-1 text-xs font-medium text-danger"
                                                    >
                                                        Break-glass
                                                    </div>
                                                    {breakGlassItems.map(
                                                        (item) => (
                                                            <button
                                                                key={item.id}
                                                                type="button"
                                                                role="menuitem"
                                                                disabled={
                                                                    item.disabled
                                                                }
                                                                onClick={() => {
                                                                    setMenuOpen(
                                                                        false,
                                                                    );
                                                                    item.onClick();
                                                                }}
                                                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger-strong transition-colors hover:bg-danger-soft/60 focus-visible:bg-danger-soft/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                                            >
                                                                {item.icon}
                                                                <span>
                                                                    {item.label}
                                                                </span>
                                                            </button>
                                                        ),
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
            {/* v3: why a control is locked reads as one muted line under the bar. */}
            {showActionBar &&
                (actionNote ||
                    secondaryActions.some(
                        (action) => action.locked && action.lockedReason,
                    )) && (
                    <div className="pt-1.5 pb-1 text-xs text-muted">
                        {actionNote ??
                            secondaryActions
                                .filter(
                                    (action) =>
                                        action.locked && action.lockedReason,
                                )
                                .map((action) => (
                                    <span
                                        key={action.id}
                                        id={`${primaryLockedReasonId}-${action.id}`}
                                        className="block"
                                    >
                                        {action.lockedReason}
                                    </span>
                                ))}
                    </div>
                )}
        </>
    );
}
