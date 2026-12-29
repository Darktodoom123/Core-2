import { router } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import type { ResourceTab } from './resource-picker.helpers';

/** While the picker is open over the assign view, the list is its to filter. */
const openPickers: Record<ResourceTab, number> = { personnel: 0, assets: 0 };

interface FinishedVisit {
    completed: boolean;
    method: string;
    only: string[];
    url: URL;
    data?: unknown;
}

/** A finished visit that put another page of the list on screen. */
function replacedList(visit: FinishedVisit, prop: string, path: string) {
    const asksForOwnFilters =
        visit.url.searchParams.has('eligible_only') ||
        (typeof visit.data === 'object' &&
            visit.data !== null &&
            'eligible_only' in visit.data);

    return (
        visit.completed &&
        !asksForOwnFilters &&
        (visit.only.length === 0 || visit.only.includes(prop)) &&
        (visit.method !== 'get' || visit.url.pathname === path)
    );
}

/** Asks again after a refresh, a background refresh or a save. */
export function useReapplyAfterRefresh(
    resource: ResourceTab,
    reapply: () => void,
    pickerOpen?: boolean,
) {
    const latest = useRef(reapply);

    useEffect(() => {
        latest.current = reapply;
    });

    useEffect(() => {
        if (pickerOpen === false) {
            return;
        }

        const isPicker = pickerOpen === true;
        const prop =
            resource === 'personnel'
                ? 'personnel_candidates'
                : 'asset_candidates';
        const path = window.location.pathname;
        openPickers[resource] += isPicker ? 1 : 0;
        const stop = router.on?.('finish', (event) => {
            if (
                (isPicker || openPickers[resource] === 0) &&
                replacedList(event.detail.visit, prop, path)
            ) {
                latest.current();
            }
        });

        return () => {
            openPickers[resource] -= isPicker ? 1 : 0;
            stop?.();
        };
    }, [pickerOpen, resource]);
}
