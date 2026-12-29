import { useEffect, useRef, useState } from 'react';
import { discardDrafts, useKeptDraft } from '@/hooks/use-kept-draft';
import type { DirectDispatchFormData } from './types';

const BOOKING_DRAFT_KEY = 'direct-dispatch:booking';

export interface BookingDraft {
    data: DirectDispatchFormData;
    customRequirements: string[];
    customRequirement: string;
}

/** Forget the unfinished booking; returns a way to put it back. */
export function discardBookingDraft(): () => void {
    return discardDrafts(BOOKING_DRAFT_KEY);
}

/** The booking that was left unfinished on this visit to the app, if any. */
export function useBookingDraft() {
    const [kept, keep] = useKeptDraft<BookingDraft | null>(
        BOOKING_DRAFT_KEY,
        null,
    );
    const [restoredDraft] = useState(kept);

    return { restoredDraft, keep };
}

/** Keeps the typed booking up to date, and keeps nothing for an empty form. */
export function useKeepBookingDraft(
    keep: (draft: BookingDraft) => void,
    { data, customRequirements, customRequirement }: BookingDraft,
    isDirty: boolean,
): void {
    const keepRef = useRef(keep);

    useEffect(() => {
        keepRef.current = keep;
    });

    useEffect(() => {
        if (isDirty) {
            keepRef.current({ data, customRequirements, customRequirement });

            return;
        }

        discardBookingDraft();
    }, [customRequirement, customRequirements, data, isDirty]);
}
