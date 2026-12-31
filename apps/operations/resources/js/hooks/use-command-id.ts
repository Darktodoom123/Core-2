import { discardDrafts, useKeptDraft } from '@/hooks/use-kept-draft';
import { newCommandId } from '@/lib/command-id';

/**
 * One id for one save, so a save that was interrupted and is sent again gives
 * the record it already made. Pick a `key` that starts with the key of the
 * draft: the id is then dropped and put back together with it.
 */
export function useCommandId(key: string) {
    const [commandId, keep] = useKeptDraft<string>(key, newCommandId);

    return {
        commandId,
        /** Call right before the draft is dropped and the save is sent. */
        hold: () => keep(commandId),
        /** Saved, or started over: what comes next is something new. */
        renew: () => {
            keep(newCommandId());
            discardDrafts(key);
        },
    };
}
