import { router, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { fuelWeekUrl, readFuelWeek } from './fuel-week';

/** The chosen week, kept in the URL as `fuel_week`; '' is the current week. */
export function useFuelWeek(): [string, (week: string) => void] {
    const urlWeek = readFuelWeek(usePage().url ?? '/');
    const [week, setWeek] = useState(urlWeek);
    const [previousUrlWeek, setPreviousUrlWeek] = useState(urlWeek);

    if (urlWeek !== previousUrlWeek) {
        setPreviousUrlWeek(urlWeek);
        setWeek(urlWeek);
    }

    useEffect(() => {
        const handlePopState = () =>
            setWeek(readFuelWeek(window.location.href));

        window.addEventListener('popstate', handlePopState);

        return () => window.removeEventListener('popstate', handlePopState);
    }, []);

    const changeWeek = (next: string) => {
        setWeek(next);
        router.replace({
            url: fuelWeekUrl(next, window.location.href),
            preserveScroll: true,
            preserveState: true,
        });
    };

    return [week, changeWeek];
}
