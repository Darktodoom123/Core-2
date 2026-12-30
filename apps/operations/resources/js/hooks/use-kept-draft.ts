import { usePage } from '@inertiajs/react';
import { useCallback, useState, useSyncExternalStore } from 'react';

/**
 * Typed work that must survive the screen being replaced. Opening an SOS is
 * never held back by a "leave this form?" prompt, so what was typed is kept in
 * memory (never in browser storage) and is there again on return.
 */
const drafts = new Map<string, unknown>();
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** Whose unfinished work this is: the signed-in person. */
export function useOwner(): string {
    const props = usePage().props as { auth?: { user?: { id?: number } } };

    return String(props.auth?.user?.id ?? 'unknown');
}

/** Like `useState`, but the value is still there after leaving and coming back. */
export function useKeptDraft<T>(
    key: string,
    initial: T | (() => T),
): [T, (next: T) => void] {
    const ownKey = `${useOwner()}:${key}`;
    const [value, setValue] = useState<T>(() => {
        if (drafts.has(ownKey)) {
            return drafts.get(ownKey) as T;
        }

        return initial instanceof Function ? initial() : initial;
    });

    return [
        value,
        (next: T) => {
            drafts.set(ownKey, next);
            setValue(next);
            announce();
        },
    ];
}

/** Whether something typed under this key is still waiting for its form. */
export function useHasKeptDraft(key: string): boolean {
    const ownKey = `${useOwner()}:${key}`;
    const hasDraft = useCallback(() => drafts.has(ownKey), [ownKey]);

    return useSyncExternalStore(subscribe, hasDraft, hasDraft);
}

/**
 * Forget every draft whose key starts with `prefix`: saved or cancelled.
 * Returns a way to put them back, for when the save is refused.
 */
export function discardDrafts(prefix: string): () => void {
    const dropped = [...drafts].filter(([key]) =>
        key.slice(key.indexOf(':') + 1).startsWith(prefix),
    );
    dropped.forEach(([key]) => drafts.delete(key));
    announce();

    return () => {
        dropped
            .filter(([key]) => !drafts.has(key))
            .forEach(([key, value]) => drafts.set(key, value));
        announce();
    };
}
