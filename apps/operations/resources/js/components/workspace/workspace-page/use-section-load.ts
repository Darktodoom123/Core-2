import type { ActiveVisit, VisitOptions } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { useCallback, useEffect, useRef } from 'react';
import type { WorkspacePageLocalState } from './use-workspace-page-state';
import type { WorkspaceRefreshControls } from './use-workspace-refresh';
import { SECTION_PROPS } from './workspace-coordinator';

const LOAD_ERRORS = {
    refused:
        'This section could not be loaded. Try again or return to the previous section.',
    server: 'The server could not load this section right now. Try again or return to the previous section.',
    network:
        'Network connection lost while loading this section. Check your connection and try again.',
    interrupted:
        'Navigation was interrupted before this section finished loading.',
} as const;

type PendingVisit = NonNullable<WorkspacePageLocalState['pendingVisit']>;
export type SectionVisit = Omit<PendingVisit, 'error'>;
type SendSectionVisit = (options: VisitOptions) => void;

/**
 * Waits for the request that interrupted a section. A save that stays on this
 * address lets the section load again; a page opened since then wins over it.
 */
function afterInterruptingRequest(
    loadAgain: () => void,
    giveWay: () => void,
): () => void {
    const address = window.location.href;
    const stop = () => document.removeEventListener('inertia:finish', listen);
    const listen = (event: Event) => {
        const { visit } = (event as CustomEvent<{ visit: ActiveVisit }>).detail;

        // Background reloads interrupt nothing, and an interrupted visit has a successor.
        if (visit.async || visit.interrupted) {
            return;
        }

        stop();

        if (visit.method !== 'get' && window.location.href === address) {
            loadAgain();
        } else {
            giveWay();
        }
    };
    document.addEventListener('inertia:finish', listen);

    return stop;
}

/**
 * Loads the data of a section. Saving something while it loads cancels the load:
 * the section then loads again by itself when that save has ended, once, or each
 * time while an open emergency stays on screen. Only a real failure shows an error.
 */
export function useSectionLoad({
    hasOpenSos,
    navigationPendingRef,
    navigationSequenceRef,
    setPendingVisit,
    wsStateRef,
    fallbackPollControlsRef,
}: { hasOpenSos: boolean } & Pick<
    WorkspacePageLocalState,
    | 'navigationPendingRef'
    | 'navigationSequenceRef'
    | 'setPendingVisit'
    | 'wsStateRef'
> &
    Pick<WorkspaceRefreshControls, 'fallbackPollControlsRef'>) {
    const hasOpenSosRef = useRef(hasOpenSos);
    const unmountedRef = useRef(false);
    const stopWaitingRef = useRef<() => void>(() => {});

    useEffect(() => {
        hasOpenSosRef.current = hasOpenSos;
    }, [hasOpenSos]);

    useEffect(() => {
        unmountedRef.current = false;

        return () => {
            unmountedRef.current = true;
            stopWaitingRef.current();
        };
    }, []);

    return useCallback(
        (sectionVisit: SectionVisit, sendFirst: SendSectionVisit) => {
            const load = (send: SendSectionVisit, isRetry: boolean) => {
                const navigationId = ++navigationSequenceRef.current;
                let interrupted = false;
                const isCurrent = () =>
                    navigationId === navigationSequenceRef.current;
                const fail = (error: string) => {
                    if (isCurrent()) {
                        setPendingVisit((current) =>
                            current ? { ...current, error } : null,
                        );
                    }
                };
                const settle = () => {
                    navigationPendingRef.current = false;

                    if (wsStateRef.current !== 'connected') {
                        fallbackPollControlsRef.current.start();
                    }
                };
                const giveWay = () => {
                    if (isCurrent()) {
                        setPendingVisit(null);
                        settle();
                    }
                };
                const loadAgain = () =>
                    load(
                        (options) => router.visit(sectionVisit.url, options),
                        true,
                    );

                stopWaitingRef.current();
                navigationPendingRef.current = true;
                fallbackPollControlsRef.current.stop();
                router.cancelAll?.({
                    async: true,
                    prefetch: false,
                    sync: false,
                });
                setPendingVisit({ ...sectionVisit, error: null });
                send({
                    only: [
                        'workspace',
                        'badges',
                        'activeSosIncidents',
                        ...SECTION_PROPS[sectionVisit.section],
                    ],
                    preserveState: true,
                    preserveScroll: true,
                    preserveErrors: true,
                    onSuccess: () => {
                        if (isCurrent()) {
                            setPendingVisit(null);
                        }
                    },
                    onError: () => fail(LOAD_ERRORS.refused),
                    onHttpException: () => fail(LOAD_ERRORS.server),
                    onNetworkError: () => fail(LOAD_ERRORS.network),
                    onCancel: () => {
                        interrupted = true;
                    },
                    onFinish: () => {
                        if (!isCurrent()) {
                            return;
                        }

                        if (interrupted && !unmountedRef.current) {
                            const isOnScreen =
                                sectionVisit.section === 'sos' &&
                                hasOpenSosRef.current;

                            if (!isRetry || isOnScreen) {
                                stopWaitingRef.current =
                                    afterInterruptingRequest(
                                        loadAgain,
                                        giveWay,
                                    );

                                return;
                            }

                            fail(LOAD_ERRORS.interrupted);
                        }

                        settle();
                    },
                });
            };

            load(sendFirst, false);
        },
        [
            fallbackPollControlsRef,
            navigationPendingRef,
            navigationSequenceRef,
            setPendingVisit,
            wsStateRef,
        ],
    );
}
