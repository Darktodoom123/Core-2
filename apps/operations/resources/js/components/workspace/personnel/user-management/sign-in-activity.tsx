import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { requestJson, signInActivityReducer } from './account-helpers';
import type { SignInActivityResponse } from './account-types';

function useSignInActivity(accountId: number, enabled: boolean) {
    const [pageState, setPageState] = useState({ accountId, page: 1 });
    const page = pageState.accountId === accountId ? pageState.page : 1;
    const [state, dispatch] = useReducer(signInActivityReducer, {
        result: null,
        loading: enabled,
        error: null,
        reloadKey: 0,
    });
    const { result, loading, error, reloadKey } = state;

    const refresh = useCallback(() => {
        if (!enabled) {
            return;
        }

        dispatch({ type: 'RELOAD' });
    }, [enabled]);

    const setPage = useCallback(
        (nextPage: number) => {
            if (enabled) {
                dispatch({ type: 'FETCH_START' });
            }

            setPageState({ accountId, page: nextPage });
        },
        [accountId, enabled],
    );

    useEffect(() => {
        if (!enabled) {
            dispatch({ type: 'RESET_LOADING' });

            return;
        }

        const controller = new AbortController();
        let active = true;

        void requestJson<SignInActivityResponse>(
            `/operations/users/${accountId}/sign-in-activity?page=${page}&per_page=10`,
            'GET',
            undefined,
            controller.signal,
        )
            .then((response) => {
                if (active) {
                    dispatch({
                        type: 'FETCH_SUCCESS',
                        accountId,
                        data: response,
                    });
                }
            })
            .catch((requestError: unknown) => {
                if (!active || controller.signal.aborted) {
                    return;
                }

                dispatch({
                    type: 'FETCH_ERROR',
                    message:
                        requestError instanceof Error
                            ? requestError.message
                            : 'Sign-in activity could not be loaded.',
                });
            })
            .finally(() => {
                if (active) {
                    dispatch({ type: 'RESET_LOADING' });
                }
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [accountId, enabled, page, reloadKey]);

    return {
        activity: result?.accountId === accountId ? result.data : null,
        loading,
        error,
        page,
        setPage,
        refresh,
    };
}

export function SignInActivitySection({
    accountId,
    accountName,
    canViewAudit,
}: {
    accountId: number;
    accountName: string;
    canViewAudit: boolean;
}) {
    const { activity, loading, error, page, setPage, refresh } =
        useSignInActivity(accountId, canViewAudit);
    const firstEvent = activity?.total
        ? (activity.current_page - 1) * activity.per_page + 1
        : 0;
    const lastEvent = activity
        ? Math.min(activity.current_page * activity.per_page, activity.total)
        : 0;

    return (
        <section
            className="border-t border-line pt-4"
            aria-labelledby="account-sign-in-activity-heading"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3
                        id="account-sign-in-activity-heading"
                        className="font-semibold text-ink"
                    >
                        Sign-in activity
                    </h3>
                    <p className="mt-1 text-sm text-ink-soft">
                        Location is approximate from the sign-in IP. Browser
                        data may not identify an exact device model.
                    </p>
                </div>
                {canViewAudit && (
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={loading}
                        onClick={refresh}
                    >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Refresh
                    </Button>
                )}
            </div>

            {!canViewAudit ? (
                <p className="mt-3 text-sm text-ink-soft" role="note">
                    Audit permission is required to view account sign-in
                    activity.
                </p>
            ) : (
                <div className="mt-3">
                    {loading && !activity && (
                        <p
                            className="py-3 text-sm text-ink-soft"
                            role="status"
                            aria-live="polite"
                            aria-busy="true"
                        >
                            Loading sign-in activity…
                        </p>
                    )}

                    {error && (
                        <InlineNotice
                            tone="warning"
                            title="Sign-in activity could not be loaded"
                            role="alert"
                        >
                            <p>{error}</p>
                            <Button
                                className="mt-2"
                                size="sm"
                                variant="secondary"
                                onClick={refresh}
                            >
                                Try again
                            </Button>
                        </InlineNotice>
                    )}

                    {!loading && !error && activity?.data.length === 0 && (
                        <p className="py-3 text-sm text-ink-soft">
                            No sign-in activity has been recorded.
                        </p>
                    )}

                    {activity && activity.data.length > 0 && (
                        <>
                            <ol
                                className="divide-y divide-line border-y border-line"
                                aria-label={`${accountName} sign-in activity`}
                                aria-busy={loading}
                            >
                                {activity.data.map((event) => (
                                    <li
                                        key={event.id}
                                        className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                                    >
                                        <div className="min-w-0">
                                            <p className="font-medium text-ink">
                                                {event.event_label}
                                            </p>
                                            <p className="mt-0.5 text-xs break-words text-ink-soft">
                                                <span className="font-medium text-ink">
                                                    Device:
                                                </span>{' '}
                                                {event.device_label}
                                                {event.device_type &&
                                                    event.device_type !==
                                                        'unknown' && (
                                                        <>
                                                            {' · '}
                                                            {event.device_type
                                                                .charAt(0)
                                                                .toUpperCase() +
                                                                event.device_type.slice(
                                                                    1,
                                                                )}
                                                        </>
                                                    )}
                                            </p>
                                            <p className="mt-0.5 text-xs break-words text-ink-soft">
                                                <span className="font-medium text-ink">
                                                    Location:
                                                </span>{' '}
                                                <span>{event.location}</span>
                                                <span>
                                                    {' · IP: '}
                                                    {event.ip_address}
                                                </span>
                                            </p>
                                        </div>
                                        <time
                                            className="shrink-0 text-xs text-ink-soft"
                                            dateTime={
                                                event.occurred_at ?? undefined
                                            }
                                        >
                                            {event.occurred_at_human ??
                                                event.occurred_at ??
                                                'Time unavailable'}
                                        </time>
                                    </li>
                                ))}
                            </ol>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                <p className="text-xs text-ink-soft">
                                    Showing {firstEvent}–{lastEvent} of{' '}
                                    {activity.total} sign-in events
                                </p>
                                <div className="flex items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        aria-label="Previous sign-in activity page"
                                        disabled={page <= 1 || loading}
                                        onClick={() => setPage(page - 1)}
                                    >
                                        <ChevronLeft
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                        Previous
                                    </Button>
                                    <span className="min-w-16 text-center text-xs text-ink-soft">
                                        Page {activity.current_page} of{' '}
                                        {activity.last_page}
                                    </span>
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        aria-label="Next sign-in activity page"
                                        disabled={
                                            page >= activity.last_page ||
                                            loading
                                        }
                                        onClick={() => setPage(page + 1)}
                                    >
                                        Next
                                        <ChevronRight
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            )}
        </section>
    );
}
