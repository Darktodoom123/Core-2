import { useCallback, useState } from 'react';
import { discardDrafts, useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    AssetCandidateViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

interface KeptChoices<T> {
    /** The suggestion the choices started from; null when picked by hand. */
    source: string | null;
    candidates: T[];
}

/**
 * `listed` is a fresh answer; `completeFor` is the type of which it holds
 * everyone ('all', one type), or null when it is only a part of the list.
 */
export type ReviewCandidates<T> = (
    listed: T[],
    completeFor: string | null,
) => void;

export function splitRestored<
    T extends {
        id: number;
        assignment_type: string;
        eligible: boolean;
        already_assigned: boolean;
    },
>(chosen: T[], listed: T[], completeFor: string | null) {
    const canStay = (candidate: T) => {
        const fresh = listed.find(({ id }) => id === candidate.id);

        return fresh
            ? fresh.eligible && !fresh.already_assigned
            : completeFor !== 'all' &&
                  completeFor !== candidate.assignment_type;
    };

    return {
        kept: chosen.filter(canStay),
        gone: chosen.filter((candidate) => !canStay(candidate)),
    };
}

/**
 * Ticked people and units of one job, kept in memory while the screen is
 * replaced (an SOS never waits for a "leave this page?" question).
 */
export function useAssignmentDraft(
    jobId: number,
    source: string | null,
    canAssign: boolean,
) {
    const draftKey = `dispatch-assign:${jobId}/`;
    const [people, keepPeople] =
        useKeptDraft<KeptChoices<PersonnelCandidateViewModel> | null>(
            `${draftKey}people`,
            null,
        );
    const [units, keepUnits] =
        useKeptDraft<KeptChoices<AssetCandidateViewModel> | null>(
            `${draftKey}units`,
            null,
        );
    const usable = <T>(kept: KeptChoices<T> | null): T[] | null =>
        kept !== null &&
        canAssign &&
        (source === null || kept.source === source)
            ? kept.candidates
            : null;
    const [restored] = useState(() => ({
        personnel: usable(people),
        assets: usable(units),
    }));
    const [isRestored, setIsRestored] = useState(
        (restored.personnel?.length ?? 0) + (restored.assets?.length ?? 0) > 0,
    );
    const [dropped, setDropped] = useState<string[]>([]);

    /** Saved, cleared or left on purpose. */
    const forget = useCallback(() => {
        discardDrafts(draftKey);
        setIsRestored(false);
        setDropped([]);
    }, [draftKey]);

    return {
        /** What was ticked before; null for a side that was never touched. */
        restored,
        isRestored,
        /** Names of restored choices that can no longer be assigned. */
        dropped,
        addDropped: (names: string[]) =>
            setDropped((current) => [...current, ...names]),
        keepPersonnel: (candidates: PersonnelCandidateViewModel[]) =>
            keepPeople({ source, candidates }),
        keepAssets: (candidates: AssetCandidateViewModel[]) =>
            keepUnits({ source, candidates }),
        forget,
    };
}
