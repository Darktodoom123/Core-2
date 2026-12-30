import { cn } from '@/lib/utils';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetDetailTabs({ state }: { state: FleetDetailPaneState }) {
    const {
        asset,
        activeTab,
        setActiveTab,
        tabRefs,
        tabListRef,
        detailTabs,
        handleTabKeyDown,
    } = state;

    return (
        <div className="relative -mx-4 scroll-mt-20 border-b border-line bg-surface md:-mx-5 lg:sticky lg:top-0 lg:z-10 lg:scroll-mt-0">
            <div
                ref={tabListRef}
                className="flex min-w-0 scrollbar-none flex-nowrap gap-1 overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)] px-4 md:px-5"
                role="tablist"
                aria-label="Asset detail sections"
                aria-orientation="horizontal"
            >
                {detailTabs.map((tab) => {
                    const selected = activeTab === tab.id;
                    const Icon = tab.icon;

                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            id={`asset-tab-${tab.id}-${asset.id}`}
                            aria-selected={selected}
                            tabIndex={selected ? 0 : -1}
                            ref={(element) => {
                                tabRefs.current[tab.id] = element;
                            }}
                            onClick={() => setActiveTab(tab.id)}
                            onKeyDown={(event) =>
                                handleTabKeyDown(event, tab.id)
                            }
                            className="relative flex min-h-11 shrink-0 items-center gap-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap text-ink-soft transition-colors after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-transparent after:content-[''] hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden focus-visible:ring-inset aria-selected:font-semibold aria-selected:text-ink aria-selected:after:border-brand"
                        >
                            <Icon
                                className={cn(
                                    'h-4 w-4 shrink-0',
                                    selected ? 'text-ink' : 'text-ink-soft',
                                )}
                                aria-hidden="true"
                            />
                            {tab.fullLabel ? (
                                <>
                                    <span className="@5xl:hidden">
                                        {tab.label}
                                    </span>
                                    <span className="hidden @5xl:inline">
                                        {tab.fullLabel}
                                    </span>
                                </>
                            ) : (
                                tab.label
                            )}
                            {tab.count !== null && (
                                <span
                                    className={cn(
                                        'min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs leading-none font-semibold tabular-nums',
                                        tab.countTone === 'danger'
                                            ? 'bg-danger-soft text-danger-strong'
                                            : tab.count > 0
                                              ? 'bg-surface-subtle text-ink'
                                              : 'bg-surface-subtle text-ink-soft',
                                    )}
                                >
                                    {tab.count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
