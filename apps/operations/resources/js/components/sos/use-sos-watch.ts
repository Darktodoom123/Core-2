import { router } from '@inertiajs/react';
import { useEffect } from 'react';
import { getEcho } from '@/echo';

export const SOS_WATCH_INTERVAL_MS = 15_000;
/** A stuck request must not hold back the next check. */
export const SOS_WATCH_TIMEOUT_MS = 10_000;

const UNAUTHENTICATED = 401;

/**
 * Keeps the SOS strip current on pages that load nothing by themselves, such as
 * a job. Asks for the strip only, so nothing else on the page moves.
 */
export function useSosWatch(enabled: boolean) {
    useEffect(() => {
        if (!enabled) {
            return;
        }

        let asking = false;
        let askAgain = false;
        let giveUp: number | undefined;
        const ask = () => {
            if (asking) {
                askAgain = true;

                return;
            }

            asking = true;
            router.reload({
                only: ['sos_strip'],
                preserveUrl: true,
                // A check every few seconds must not wipe a form's messages.
                preserveErrors: true,
                onCancelToken: ({ cancel }) => {
                    giveUp = window.setTimeout(() => {
                        askAgain = true;
                        cancel();
                    }, SOS_WATCH_TIMEOUT_MS);
                },
                // A failed check leaves the page, and unsaved work on it, alone.
                // Only a lost session goes on, to the sign-in page.
                onHttpException: ({ status }) =>
                    status === UNAUTHENTICATED ? undefined : false,
                onNetworkError: () => false,
                onFinish: () => {
                    window.clearTimeout(giveUp);
                    asking = false;

                    if (askAgain) {
                        askAgain = false;
                        ask();
                    }
                },
            });
        };
        // Keeps running beside realtime: a lost connection must not hide an SOS.
        const timer = window.setInterval(() => {
            if (!asking) {
                ask();
            }
        }, SOS_WATCH_INTERVAL_MS);
        // A hidden tab's timer runs slowly, so ask the moment it is shown again.
        const shown = () => {
            if (document.visibilityState === 'visible' && !asking) {
                ask();
            }
        };
        document.addEventListener('visibilitychange', shown);
        const echo = getEcho();
        echo?.private('operations.sos').listen('.SosIncidentChanged', ask);

        return () => {
            askAgain = false;
            document.removeEventListener('visibilitychange', shown);
            window.clearInterval(timer);
            window.clearTimeout(giveUp);
            echo?.leave('operations.sos');
        };
    }, [enabled]);
}
