import type { DispatchNeedsActionBadge } from '@/types/workspace';

/** What the Dispatch number is made of, in the same words and order everywhere. */
export function dispatchNeedParts(
    needs: DispatchNeedsActionBadge | undefined,
): string[] {
    if (!needs) {
        return [];
    }

    const { incoming, declined, delayed, ready_to_send: unsent = 0 } = needs;
    const unplanned = needs.plan_missing ?? 0;

    return [
        incoming > 0 &&
            `${incoming} new ${incoming === 1 ? 'request' : 'requests'}`,
        declined > 0 && `${declined} crew declined`,
        delayed > 0 && `${delayed} late or delayed`,
        unsent > 0 && `${unsent} ready but not sent`,
        unplanned > 0 && `${unplanned} missing a resource plan`,
    ].filter((part): part is string => part !== false);
}

/** The header line on Dispatch; undefined while nothing is known. */
export function dispatchSubtitle(
    needs: DispatchNeedsActionBadge | undefined,
    needsAssignment: number | undefined,
): string | undefined {
    if (!needs && needsAssignment === undefined) {
        return undefined;
    }

    const parts = dispatchNeedParts(needs);

    if (needsAssignment) {
        parts.push(
            `${needsAssignment} ${needsAssignment === 1 ? 'needs' : 'need'} crew or equipment`,
        );
    }

    return parts.join(' · ') || 'Nothing needs you right now';
}
