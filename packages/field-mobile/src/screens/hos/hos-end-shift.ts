/**
 * What ending the shift needs next (lifecycle steps 7 and 8):
 * - post_trip: linked to a machine with a cleared pre-trip and no post-trip DVIR yet;
 * - release: post-trip done (or no pre-trip recorded), so ending the shift releases the machine;
 * - end: no machine linked, just end the shift.
 */
export type EndShiftStep = 'post_trip' | 'release' | 'end';

export function endShiftStepFor(
    linkedAssetCode: string | null | undefined,
    postTripDone: boolean,
    preTripCleared = true,
): EndShiftStep {
    if (!linkedAssetCode) {
        return 'end';
    }

    if (!preTripCleared) {
        return 'release';
    }

    return postTripDone ? 'release' : 'post_trip';
}
