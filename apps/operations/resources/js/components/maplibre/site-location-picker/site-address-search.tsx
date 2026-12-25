import { Loader2, MapPin, Navigation, Search } from 'lucide-react';
import { Button } from '@/components/ui';
import type { SiteLocationPickerState } from './use-site-location-picker';

export function SiteAddressSearch({
    state,
}: {
    state: SiteLocationPickerState;
}) {
    // Split out of SiteLocationPicker, which React Compiler cannot compile (its try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        siteName,
        searchInput,
        setSearchInput,
        isSearching,
        handleCenterOnSite,
    } = state;

    return (
        <>
            {/* Site Address Search & Auto-Center */}
            <div className="rounded-lg border border-line bg-surface-subtle p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-1 items-center gap-2">
                        <div className="relative flex-1">
                            <input
                                data-testid="site-address-input"
                                type="text"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleCenterOnSite();
                                    }
                                }}
                                placeholder="Search project site, client lot, or address…"
                                className="text-content placeholder:text-content-muted w-full rounded-md border border-line bg-surface py-1.5 pr-3 pl-8 text-xs focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <Search className="text-content-muted pointer-events-none absolute top-2 left-2.5 size-3.5" />
                        </div>
                        <Button
                            data-testid="locate-site-button"
                            type="button"
                            size="sm"
                            disabled={isSearching}
                            onClick={() => void handleCenterOnSite()}
                            className="shrink-0"
                        >
                            {isSearching ? (
                                <>
                                    <Loader2 className="mr-1 size-3.5 animate-spin" />{' '}
                                    Locating…
                                </>
                            ) : (
                                <>
                                    <MapPin className="mr-1 size-3.5" /> Locate
                                    Site
                                </>
                            )}
                        </Button>
                    </div>

                    {siteName && (
                        <Button
                            data-testid="fly-to-job-site-button"
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleCenterOnSite(siteName)}
                            className="shrink-0 text-xs"
                        >
                            <Navigation className="mr-1 size-3 text-brand-strong" />
                            Fly to Job Site ({siteName})
                        </Button>
                    )}
                </div>
            </div>
        </>
    );
}
