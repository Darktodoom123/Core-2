import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { assetOpenHref, isAssetOpen } from '../fleet-helpers';
import type { FleetViewMode } from '../fleet-helpers';
import type { useFleetQuery } from '../use-fleet-query';

/** Below this width the unit panel takes the list's place. */
const ONE_COLUMN = '(width < 64rem)';

/** Kept with the history entry: the step before this one is the list. */
const OPENED_FROM_LIST = 'fleet-opened-from-list';

function currentHref(): string {
    return typeof window === 'undefined'
        ? 'http://localhost/'
        : window.location.href;
}

/**
 * On a phone an opened unit is a step of its own: Back, the browser's or the
 * panel's, returns to the list. The address says whether the panel is open.
 */
export function useFleetDetailStep(
    fleetQuery: ReturnType<typeof useFleetQuery>,
) {
    const pageUrl = usePage().url;
    const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(() =>
        isAssetOpen(currentHref()),
    );
    const [seenUrl, setSeenUrl] = useState(pageUrl);

    if (pageUrl !== seenUrl) {
        setSeenUrl(pageUrl);

        if (isAssetOpen(pageUrl) !== isAssetOpen(seenUrl)) {
            setIsMobileDetailOpen(isAssetOpen(pageUrl));
        }
    }

    const openDetail = (assetId: number, view?: FleetViewMode) => {
        const isOneColumn = window.matchMedia?.(ONE_COLUMN)?.matches ?? false;

        if (isOneColumn && !isAssetOpen(window.location.href)) {
            // Inertia builds the page again on Back, so a ref would not last.
            fleetQuery.openAsset(assetId, view, () =>
                router.remember(true, OPENED_FROM_LIST),
            );
        } else {
            fleetQuery.selectAsset(assetId, view);
        }

        setIsMobileDetailOpen(true);
    };

    const closeDetail = () => {
        setIsMobileDetailOpen(false);

        if (!isAssetOpen(window.location.href)) {
            return;
        }

        if (router.restore(OPENED_FROM_LIST) === true) {
            window.history.back();

            return;
        }

        // Opened by a link or a reload, so there is no list entry to go back to.
        router.replace({
            url: assetOpenHref(window.location.href, false),
            preserveScroll: true,
            preserveState: true,
        });
    };

    return {
        isMobileDetailOpen,
        setIsMobileDetailOpen,
        openDetail,
        closeDetail,
    };
}
