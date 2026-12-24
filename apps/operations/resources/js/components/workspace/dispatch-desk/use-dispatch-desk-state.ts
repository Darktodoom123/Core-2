import { router } from '@inertiajs/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isValidLocalDateKey, localDateKey } from '@/lib/date-utils';
import type {
    DispatchDeskMode,
    DispatchDeskPeriod,
    DispatchDeskUrlState,
    DispatchDeskView,
    DispatchHistoryOutcome,
    DispatchProgressStage,
    DispatchSourceFilter,
} from './types';

function firstString(value: string | null): string {
    return value?.trim() ?? '';
}

function parseView(value: string | null): DispatchDeskView {
    if (
        value === 'incoming' ||
        value === 'in-progress' ||
        value === 'history'
    ) {
        return value;
    }

    return 'schedule';
}

function parseMode(value: string | null): DispatchDeskMode {
    if (value === 'calendar' || value === 'resources') {
        return value;
    }

    return 'list';
}

function parsePeriod(value: string | null): DispatchDeskPeriod {
    if (value === 'week' || value === 'month') {
        return value;
    }

    return 'day';
}

function parseSource(value: string | null): DispatchSourceFilter {
    if (
        value === 'service_request' ||
        value === 'rental_reservation' ||
        value === 'manual'
    ) {
        return value;
    }

    return 'all';
}

function parseIntakeMode(
    value: string | null,
): DispatchDeskUrlState['intakeMode'] {
    if (value === 'service' || value === 'rental' || value === 'manual') {
        return value;
    }

    return null;
}

function parseStage(value: string | null): DispatchProgressStage | null {
    if (
        value === 'dispatched' ||
        value === 'en_route' ||
        value === 'arrived' ||
        value === 'working'
    ) {
        return value;
    }

    return null;
}

function parseOutcome(value: string | null): DispatchHistoryOutcome {
    if (value === 'completed' || value === 'cancelled') {
        return value;
    }

    return 'all';
}

function normalizeDispatchDeskState(
    state: DispatchDeskUrlState,
): DispatchDeskUrlState {
    if (state.view !== 'incoming') {
        return state.showIntake || state.intakeMode !== null
            ? { ...state, showIntake: false, intakeMode: null }
            : state;
    }

    if (state.intakeMode !== null && !state.showIntake) {
        return { ...state, showIntake: true };
    }

    return state;
}

export function readDispatchDeskState(
    search: string,
    initialServiceRequestId?: number | null,
): DispatchDeskUrlState {
    const params = new URLSearchParams(search);
    const legacyTab = params.get('dispatch_tab');
    const legacyProjectPlans = legacyTab === 'project-plans';
    const date = firstString(params.get('dispatch_date'));
    const selected = Number.parseInt(
        firstString(params.get('dispatch_job')),
        10,
    );
    const serviceRequest = Number.parseInt(
        firstString(params.get('serviceRequestId')),
        10,
    );
    const hasServiceRequest =
        Boolean(initialServiceRequestId) ||
        (Number.isFinite(serviceRequest) && serviceRequest > 0);
    const hasExplicitView =
        params.has('dispatch_view') || params.has('dispatch_tab');
    const hasExplicitIntake = params.has('dispatch_intake');

    return normalizeDispatchDeskState({
        page: Math.max(
            1,
            Math.min(
                1000000,
                Number.parseInt(params.get('dispatch_page') ?? '1', 10) || 1,
            ),
        ),
        view: hasExplicitView
            ? parseView(
                  params.get('dispatch_view') ?? params.get('dispatch_tab'),
              )
            : hasServiceRequest
              ? 'incoming'
              : 'schedule',
        mode: legacyProjectPlans
            ? 'resources'
            : parseMode(params.get('dispatch_mode')),
        period: parsePeriod(params.get('dispatch_period')),
        date: isValidLocalDateKey(date) ? date : localDateKey(new Date()),
        query: firstString(params.get('dispatch_q') ?? params.get('search')),
        source: parseSource(params.get('dispatch_source')),
        attentionOnly: params.get('dispatch_attention') === '1',
        delayedOnly: params.get('dispatch_delayed') === '1',
        stage: parseStage(params.get('dispatch_stage')),
        outcome: parseOutcome(params.get('dispatch_outcome')),
        needsAssignmentOnly: params.get('dispatch_needs_assignment') === '1',
        selectedJobId:
            Number.isFinite(selected) && selected > 0 ? selected : null,
        showIntake: hasExplicitIntake
            ? params.get('dispatch_intake') === '1'
            : hasServiceRequest && !hasExplicitView,
        intakeMode: parseIntakeMode(params.get('dispatch_intake_mode')),
    });
}

function writeStateToUrl(state: DispatchDeskUrlState) {
    if (typeof window === 'undefined') {
        return;
    }

    const url = new URL(window.location.href);
    const params = url.searchParams;

    params.set('dispatch_view', state.view);
    params.set('dispatch_page', String(state.page));
    params.set('dispatch_mode', state.mode);
    params.set('dispatch_period', state.period);
    params.set('dispatch_date', state.date);

    const values: Array<[string, string, boolean]> = [
        ['dispatch_q', state.query, state.query.length > 0],
        ['dispatch_source', state.source, state.source !== 'all'],
        ['dispatch_attention', '1', state.attentionOnly],
        ['dispatch_delayed', '1', state.delayedOnly],
        ['dispatch_stage', state.stage ?? '', state.stage !== null],
        ['dispatch_outcome', state.outcome, state.outcome !== 'all'],
        ['dispatch_needs_assignment', '1', state.needsAssignmentOnly],
        [
            'dispatch_job',
            state.selectedJobId ? String(state.selectedJobId) : '',
            state.selectedJobId !== null,
        ],
        ['dispatch_intake', '1', state.showIntake],
        [
            'dispatch_intake_mode',
            state.intakeMode ?? '',
            state.intakeMode !== null,
        ],
    ];

    values.forEach(([key, value, shouldSet]) => {
        if (shouldSet) {
            params.set(key, value);
        } else {
            params.delete(key);
        }
    });

    // Keep the legacy project-plans URL readable while normalizing the active desk state.
    params.delete('dispatch_tab');
    const nextUrl = `${url.pathname}${params.toString() ? `?${params.toString()}` : ''}${url.hash}`;

    router.replace({
        url: nextUrl,
        preserveScroll: true,
        preserveState: true,
    });

    return nextUrl;
}

function searchFromUrl(url: string | undefined): string {
    if (url) {
        try {
            return new URL(url, window.location.origin).search;
        } catch {
            return url.includes('?') ? `?${url.split('?')[1]}` : '';
        }
    }

    return typeof window === 'undefined' ? '' : window.location.search;
}

export function useDispatchDeskState(
    initialServiceRequestId?: number | null,
    currentUrl?: string,
) {
    const resolvedUrl = currentUrl ?? '';
    const [state, setState] = useState<DispatchDeskUrlState>(() =>
        readDispatchDeskState(
            searchFromUrl(resolvedUrl || undefined),
            initialServiceRequestId,
        ),
    );
    const stateRef = useRef(state);
    const urlRef = useRef(resolvedUrl);
    const supersededUrls = useRef(new Set<string>());
    const latestLocalUrl = useRef<string | undefined>(undefined);

    useEffect(() => {
        stateRef.current = state;
    }, [state]);

    useEffect(() => {
        if (resolvedUrl === urlRef.current) {
            return;
        }

        urlRef.current = resolvedUrl;

        // Deferred responses can finish after a local filter/view change. Restore
        // the newer URL instead of letting an older response close a live draft.
        if (
            supersededUrls.current.has(resolvedUrl) &&
            latestLocalUrl.current !== resolvedUrl
        ) {
            latestLocalUrl.current = writeStateToUrl(stateRef.current);

            return;
        }

        if (latestLocalUrl.current === resolvedUrl) {
            return;
        }

        supersededUrls.current.clear();
        latestLocalUrl.current = undefined;

        const next = readDispatchDeskState(
            searchFromUrl(resolvedUrl || undefined),
            initialServiceRequestId,
        );
        stateRef.current = next;
        setState(next);
    }, [initialServiceRequestId, resolvedUrl]);

    useEffect(() => {
        const onPopState = () => {
            supersededUrls.current.clear();
            latestLocalUrl.current = undefined;
            const next = readDispatchDeskState(
                typeof window === 'undefined' ? '' : window.location.search,
                initialServiceRequestId,
            );
            stateRef.current = next;
            setState(next);
        };

        window.addEventListener('popstate', onPopState);

        return () => window.removeEventListener('popstate', onPopState);
    }, [initialServiceRequestId]);

    const update = useCallback((patch: Partial<DispatchDeskUrlState>) => {
        const filtersChanged = [
            'view',
            'mode',
            'period',
            'date',
            'query',
            'source',
            'attentionOnly',
            'delayedOnly',
            'stage',
            'outcome',
            'needsAssignmentOnly',
        ].some((key) => key in patch);
        const next = normalizeDispatchDeskState({
            ...stateRef.current,
            ...(filtersChanged ? { page: 1 } : {}),
            ...patch,
        });
        stateRef.current = next;
        setState(next);

        const nextUrl = writeStateToUrl(next);

        if (nextUrl) {
            supersededUrls.current.delete(nextUrl);
        }

        if (nextUrl && urlRef.current && urlRef.current !== nextUrl) {
            supersededUrls.current.add(urlRef.current);
        }

        if (
            nextUrl &&
            latestLocalUrl.current &&
            latestLocalUrl.current !== nextUrl
        ) {
            supersededUrls.current.add(latestLocalUrl.current);
        }

        latestLocalUrl.current = nextUrl;
    }, []);

    return useMemo(
        () => ({
            state,
            updateState: update,
            setPage: (page: number) => update({ page, selectedJobId: null }),
            setView: (view: DispatchDeskView) => update({ view }),
            setMode: (mode: DispatchDeskMode) => update({ mode }),
            setPeriod: (period: DispatchDeskPeriod) => update({ period }),
            setDate: (date: string) => {
                if (isValidLocalDateKey(date)) {
                    update({ date });
                }
            },
            setQuery: (query: string) => update({ query }),
            setSource: (source: DispatchSourceFilter) => update({ source }),
            setAttentionOnly: (attentionOnly: boolean) =>
                update({ attentionOnly }),
            setDelayedOnly: (delayedOnly: boolean) => update({ delayedOnly }),
            setStage: (stage: DispatchProgressStage | null) =>
                update({ stage }),
            setOutcome: (outcome: DispatchHistoryOutcome) =>
                update({ outcome }),
            setNeedsAssignmentOnly: (needsAssignmentOnly: boolean) =>
                update({ needsAssignmentOnly }),
            setSelectedJobId: (selectedJobId: number | null) =>
                update({ selectedJobId }),
            setShowIntake: (showIntake: boolean) => update({ showIntake }),
            setIntakeMode: (intakeMode: DispatchDeskUrlState['intakeMode']) =>
                update({ intakeMode }),
        }),
        [state, update],
    );
}
