import { useEffect, useRef, useState } from 'react';
import {
    discardDrafts,
    useHasKeptDraft,
    useKeptDraft,
} from '@/hooks/use-kept-draft';
import type {
    FuelConfigViewModel,
    FuelRequestViewModel,
    FuelSourceValue,
} from '@/types/workspace';
import {
    CUSTOM_STATION_VALUE,
    presetsForSource,
    resolveInitialStation,
} from './fuel-dialog-shared';
import { smartDefaultFuelSource } from './fuel-helpers';

const UNDECIDED = ['submitted', 'forwarded'];
const DEFAULT_VALIDITY_HOURS = 48;

interface FuelApproveDraft {
    fuelSource: FuelSourceValue;
    stationCode: string;
    customStationName: string;
    validityHours: number;
    externalPo: string;
    reason: string;
}

const draftKey = (requestId: number) => `fuel-approve:${requestId}:`;

function startingValues(
    request: FuelRequestViewModel,
    fuelConfig: FuelConfigViewModel,
): FuelApproveDraft {
    const fuelSource = smartDefaultFuelSource(request);
    const station = resolveInitialStation(
        fuelSource,
        presetsForSource(fuelConfig, fuelSource),
    );

    return {
        fuelSource,
        stationCode: station.selectedCode,
        customStationName: station.customName,
        validityHours:
            fuelConfig.po_validity.default_hours || DEFAULT_VALIDITY_HOURS,
        externalPo: '',
        reason: '',
    };
}

/** A station taken off the list since then cannot be chosen again. */
function withKnownStation(
    draft: FuelApproveDraft,
    fuelConfig: FuelConfigViewModel,
): FuelApproveDraft {
    const presets = presetsForSource(fuelConfig, draft.fuelSource);

    if (
        draft.fuelSource === 'other_retail' ||
        draft.stationCode === CUSTOM_STATION_VALUE ||
        presets.some((preset) => preset.code === draft.stationCode)
    ) {
        return draft;
    }

    const station = resolveInitialStation(draft.fuelSource, presets);

    return {
        ...draft,
        stationCode: station.selectedCode,
        customStationName: station.customName,
    };
}

/** The approval as typed so far. It outlives the screen when an SOS opens. */
export function useFuelApproveDraft(
    request: FuelRequestViewModel,
    fuelConfig: FuelConfigViewModel,
) {
    const [draft, keep] = useKeptDraft<FuelApproveDraft | null>(
        draftKey(request.id),
        null,
    );
    const [isRestored] = useState(draft !== null);
    const values = draft
        ? withKnownStation(draft, fuelConfig)
        : startingValues(request, fuelConfig);

    return {
        values,
        isRestored,
        change: (next: Partial<FuelApproveDraft>) =>
            keep({ ...values, ...next }),
    };
}

/**
 * Forgets the draft when the dialog closes, saved or cancelled, and when the
 * request has been decided. Only leaving the screen keeps it.
 */
export function useForgetFuelApproveDraft(
    request: FuelRequestViewModel,
    open: boolean,
): void {
    const wasOpenRef = useRef(open);
    const isUndecided = UNDECIDED.includes(request.status.value);

    useEffect(() => {
        if ((wasOpenRef.current && !open) || !isUndecided) {
            discardDrafts(draftKey(request.id));
        }

        wasOpenRef.current = open;
    }, [isUndecided, open, request.id]);
}

/** Says on the request itself that an approval was left half done. */
export function FuelApproveDraftNote({
    requestId,
    dialogOpen,
}: {
    requestId: number;
    /** While the dialog is open nothing is unfinished yet. */
    dialogOpen: boolean;
}) {
    const hasDraft = useHasKeptDraft(draftKey(requestId));

    if (!hasDraft || dialogOpen) {
        return null;
    }

    return (
        <p
            role="status"
            className="rounded-md bg-info-soft px-3 py-2 text-xs text-info"
        >
            Your unfinished approval is kept. Open it again to go on.
        </p>
    );
}
