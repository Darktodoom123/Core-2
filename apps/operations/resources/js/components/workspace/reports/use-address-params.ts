import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';

/** A report's own filters, kept in the address so they survive Back and can be shared. */
export function useAddressParams() {
    const pageUrl = usePage().url;
    const [href, setHref] = useState(pageUrl);
    const [seenUrl, setSeenUrl] = useState(pageUrl);

    if (pageUrl !== seenUrl) {
        setSeenUrl(pageUrl);
        setHref(pageUrl);
    }

    const params = new URL(href, 'http://localhost').searchParams;

    const update = (changes: Record<string, string | null>) => {
        const url = new URL(window.location.href);

        Object.entries(changes).forEach(([key, value]) => {
            if (value === null) {
                url.searchParams.delete(key);
            } else {
                url.searchParams.set(key, value);
            }
        });

        const next = `${url.pathname}${url.search}${url.hash}`;
        setHref(next);
        router.replace({
            url: next,
            preserveScroll: true,
            preserveState: true,
        });
    };

    const page = Number(params.get('list_page'));

    return {
        params,
        page: Number.isInteger(page) && page > 1 ? page : 1,
        update,
    };
}
