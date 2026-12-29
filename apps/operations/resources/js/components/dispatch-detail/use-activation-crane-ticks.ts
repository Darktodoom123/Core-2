import { useState } from 'react';
import { useCraneTicks } from '@/components/personnel/use-crane-ticks';
import { withServerAsks } from '@/lib/crane-type';
import type { CraneAsk, CraneError } from '@/lib/crane-type';
import type {
    DispatchCrewCaution,
    DispatchDetailPageProps,
} from '@/types/workspace';

export function isCraneCaution({ code }: DispatchCrewCaution): boolean {
    return code === 'crane_type_mismatch' || code === 'crane_type_not_covered';
}

function toAsk(
    caution: DispatchCrewCaution,
    chosen: number | undefined,
): CraneAsk[] {
    if (!isCraneCaution(caution) || !caution.crane_type) {
        return [];
    }

    const person = caution.people?.find(({ user_id }) => user_id === chosen);
    const names = caution.certificate_names?.join(', ');
    const userId = person?.user_id ?? caution.user_id;
    const name = person?.name ?? caution.name;

    if (userId === null) {
        return [];
    }

    return [
        {
            userId,
            name,
            craneType: caution.crane_type,
            warning: names
                ? `${caution.summary}. Certificate: ${names}.`
                : `${caution.summary}. Check ${name}.`,
            checkedBy: caution.confirmed_by?.name,
            people: caution.people,
        },
    ];
}

/**
 * The crane checks of an activation: the recorded and open ones the server
 * listed, and any it asked for when it refused.
 */
export function useActivationCraneTicks({
    open,
    job,
    cautions,
    refusal,
}: {
    open: boolean;
    job: DispatchDetailPageProps['job'];
    cautions: DispatchCrewCaution[];
    refusal: CraneError[];
}) {
    /** Whom the manager checked, where one tick for any of them is enough. */
    const [chosen, setChosen] = useState<Record<string, number>>({});
    const asks = open
        ? withServerAsks(
              cautions.flatMap((caution) =>
                  toAsk(caution, chosen[caution.crane_type ?? '']),
              ),
              refusal,
              job.personnel_assignments.map(({ user_id, name }) => ({
                  userId: user_id,
                  name,
              })),
          )
        : [];
    const ticks = useCraneTicks(asks, {
        unitIds: job.asset_assignments.map(
            ({ operational_asset_id }) => operational_asset_id,
        ),
        action: 'activating',
        refusal: open ? refusal.map(({ message }) => message).join(' ') : '',
    });

    return {
        ticks,
        choosePerson: (ask: CraneAsk, userId: number) =>
            setChosen((current) => ({ ...current, [ask.craneType]: userId })),
    };
}
