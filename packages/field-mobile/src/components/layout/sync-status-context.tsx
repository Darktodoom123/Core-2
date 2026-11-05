import React, { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { SyncTone } from './sync-chip';

export interface SyncStatusValue {
    label: string;
    message: string;
    tone: SyncTone;
    /** Opens Saved actions. */
    onOpen?: () => void;
}

const SyncStatusContext = createContext<SyncStatusValue | null>(null);

/**
 * Shares the outbox sync state with every tool screen's header, so each one
 * shows the same chip without threading props through every screen.
 */
export const SyncStatusProvider: React.FC<{
    value: SyncStatusValue;
    children: ReactNode;
}> = ({ value, children }) => (
    <SyncStatusContext.Provider value={value}>
        {children}
    </SyncStatusContext.Provider>
);

/** The shared sync state, or null outside the app shell (tests, previews). */
export const useSyncStatus = (): SyncStatusValue | null =>
    useContext(SyncStatusContext);
