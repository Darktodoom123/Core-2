import type { ResolvedDetailPanelMode } from './detail-panel-types';


export function subscribeViewportMode(callback: () => void): () => void {
    if (typeof window === 'undefined') {
        return () => undefined;
    }

    window.addEventListener('resize', callback);

    return () => window.removeEventListener('resize', callback);
}

export function getViewportModeSnapshot(): ResolvedDetailPanelMode {
    if (typeof window === 'undefined') {
        return 'docked';
    }

    const width = window.innerWidth;
    if (width >= 1024) {
        return 'docked';
    }
    if (width >= 768) {
        return 'overlay';
    }

    return 'sheet';
}

export function getServerModeSnapshot(): ResolvedDetailPanelMode {
    return 'docked';
}
