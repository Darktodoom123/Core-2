import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DetailPanelHookState } from './use-detail-panel';

export function DetailPanelBody({ detail }: { detail: DetailPanelHookState }) {
    const {
        state,
        readiness,
        tabs,
        tabsLabel,
        auditFooter,
        emptyTitle,
        emptyMessage,
        emptyAction,
        errorTitle,
        errorMessage,
        onRetry,
        children,
        tablistId,
        tabButtonRefs,
        selectedTabId,
        selectedTab,
        selectTab,
        handleTabKeyDown,
        isDocked,
    } = detail;

    return (
        <>
            {/* Body */}
            <div
                className={cn(
                    'min-h-0 flex-1 overflow-y-auto overscroll-contain',
                    isDocked && !auditFooter && 'rounded-b-xl',
                )}
            >
                {state === 'loading' && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="space-y-3 p-4"
                    >
                        <p className="sr-only">Loading details…</p>
                        <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                        <div className="h-20 w-full animate-pulse rounded-lg bg-surface-subtle" />
                        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
                        <div className="h-16 w-full animate-pulse rounded-lg bg-surface-subtle" />
                    </div>
                )}

                {state === 'empty' && (
                    <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                        <p className="text-sm font-semibold text-ink">
                            {emptyTitle}
                        </p>
                        <p className="mt-1 max-w-xs text-xs leading-5 text-ink-soft">
                            {emptyMessage}
                        </p>
                        {emptyAction && (
                            <div className="mt-4">{emptyAction}</div>
                        )}
                    </div>
                )}

                {state === 'error' && (
                    <div className="p-4">
                        <div
                            role="alert"
                            className="space-y-3 rounded-lg border border-danger/30 bg-danger-soft p-3.5 text-sm text-danger-strong"
                        >
                            <div>
                                <p className="font-semibold">{errorTitle}</p>
                                <p className="mt-0.5 text-xs opacity-90">
                                    {errorMessage}
                                </p>
                            </div>
                            {onRetry && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={onRetry}
                                >
                                    <RefreshCw
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    <span>Try again</span>
                                </Button>
                            )}
                        </div>
                    </div>
                )}

                {(state === 'ready' || state === 'dirty') && (
                    <>
                        {readiness && (
                            <div className="border-b border-line bg-surface-subtle px-4 py-3 text-sm text-ink-soft">
                                {readiness}
                            </div>
                        )}

                        {tabs && tabs.length > 0 && (
                            <div>
                                <div
                                    id={tablistId}
                                    role="tablist"
                                    aria-label={tabsLabel}
                                    className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-line px-4"
                                >
                                    {tabs.map((tab, index) => {
                                        const isSelected =
                                            tab.id === selectedTabId;
                                        const tabDomId = `${tablistId}-tab-${tab.id}`;

                                        return (
                                            <button
                                                key={tab.id}
                                                ref={(el) => {
                                                    tabButtonRefs.current[
                                                        index
                                                    ] = el;
                                                }}
                                                id={tabDomId}
                                                type="button"
                                                role="tab"
                                                aria-selected={isSelected}
                                                aria-controls={
                                                    isSelected
                                                        ? `${tablistId}-panel`
                                                        : undefined
                                                }
                                                tabIndex={isSelected ? 0 : -1}
                                                onClick={() =>
                                                    selectTab(tab.id)
                                                }
                                                onKeyDown={(event) =>
                                                    handleTabKeyDown(
                                                        event,
                                                        index,
                                                    )
                                                }
                                                className={cn(
                                                    'relative inline-flex min-h-10 shrink-0 items-center gap-1.5 px-2.5 py-2 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring [@media(pointer:coarse)]:min-h-11',
                                                    isSelected
                                                        ? "font-semibold text-ink after:pointer-events-none after:absolute after:inset-x-1 after:bottom-0 after:border-b-2 after:border-brand after:content-['']"
                                                        : 'font-medium text-ink-soft hover:text-ink',
                                                )}
                                            >
                                                <span>{tab.label}</span>
                                                {typeof tab.count ===
                                                    'number' &&
                                                    tab.count > 0 && (
                                                        <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-pill-neutral px-1.5 text-xs font-medium text-ink-soft tabular-nums">
                                                            {tab.count}
                                                        </span>
                                                    )}
                                            </button>
                                        );
                                    })}
                                </div>

                                {selectedTab && (
                                    <div
                                        id={`${tablistId}-panel`}
                                        role="tabpanel"
                                        aria-labelledby={`${tablistId}-tab-${selectedTab.id}`}
                                        className="p-4"
                                    >
                                        {selectedTab.content}
                                    </div>
                                )}
                            </div>
                        )}

                        {children && (
                            <div className="px-5 pt-4 pb-5">{children}</div>
                        )}
                    </>
                )}
            </div>
        </>
    );
}
