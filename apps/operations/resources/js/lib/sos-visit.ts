import { isSosNavigationUrl } from './workspace-navigation';

/**
 * Opening an SOS is never held back or covered. The moment a visit to the SOS
 * page starts, every open dialog and drawer steps aside; if that visit fails,
 * they come back with what was typed in them.
 */
interface Layers {
    /** How many SOS visits have started; a layer remembers it when it opens. */
    visits: number;
    /** Layers opened before this visit are out of the way. */
    asideBefore: number;
}

interface VisitDetail {
    id?: string;
    url: URL;
    async?: boolean;
    prefetch?: boolean;
}

let layers: Layers = { visits: 0, asideBefore: 0 };
let current: { id?: string; restoreTo: number; arrived: boolean } | null = null;
let isFocusOwed = false;
const listeners = new Set<() => void>();
type StartListener = (isAlreadyThere: boolean) => void;

const startListeners = new Set<StartListener>();

function setLayers(next: Layers): void {
    layers = next;
    listeners.forEach((listener) => listener());
}

export function subscribeToLayers(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export const currentLayers = (): Layers => layers;

/** Runs when the user opens an SOS, for popups that simply close. */
export function onSosVisitStart(listener: StartListener): () => void {
    startListeners.add(listener);

    return () => startListeners.delete(listener);
}

export const isSosVisitUnderWay = (): boolean => current !== null;

/** True once per SOS visit: the SOS page then takes the focus. */
export function takeSosFocus(): boolean {
    const wasOwed = isFocusOwed;
    isFocusOwed = false;

    return wasOwed;
}

function start(visit: VisitDetail): void {
    if (visit.async || visit.prefetch || !isSosNavigationUrl(visit.url)) {
        return;
    }

    // The SOS page's own dialogs belong to the incident on screen.
    if (isSosNavigationUrl(new URL(window.location.href))) {
        startListeners.forEach((listener) => listener(true));

        return;
    }

    const visits = layers.visits + 1;
    current = {
        id: visit.id,
        restoreTo: current?.restoreTo ?? layers.asideBefore,
        arrived: false,
    };
    isFocusOwed = true;
    setLayers({ visits, asideBefore: visits });
    startListeners.forEach((listener) => listener(false));
}

function finish(visit: VisitDetail): void {
    if (current === null || visit.id !== current.id) {
        return;
    }

    const { arrived, restoreTo } = current;
    current = null;

    if (!arrived) {
        isFocusOwed = false;
        setLayers({ ...layers, asideBefore: restoreTo });
    }
}

/** Follows every way to the SOS page: the strip, Alt+S, links and rows. */
export function installSosVisits(): () => void {
    const controller = new AbortController();
    const on = <T>(name: string, handle: (detail: T) => void) =>
        document.addEventListener(
            `inertia:${name}`,
            (event) => handle((event as CustomEvent<T>).detail),
            { signal: controller.signal },
        );

    on<{ visit: VisitDetail }>('start', ({ visit }) => start(visit));
    on<{ visitId?: string }>('success', ({ visitId }) => {
        if (current !== null && visitId === current.id) {
            current.arrived = true;
        }
    });
    on<{ visit: VisitDetail }>('finish', ({ visit }) => finish(visit));

    return () => controller.abort();
}
