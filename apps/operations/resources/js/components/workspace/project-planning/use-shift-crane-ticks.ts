import { useCraneTicks } from '@/components/personnel/use-crane-ticks';
import {
    craneAsks,
    craneTypeKey,
    craneTypesOnJob,
    withServerAsks,
} from '@/lib/crane-type';
import type { CraneError, CranePerson } from '@/lib/crane-type';
import type {
    ProjectPhaseViewModel,
    ProjectShiftViewModel,
} from '@/types/workspace';
import type {
    CraneCertificateViewModel,
    CraneType,
} from '@/types/workspace-planning';

/** The crane checks of a shift's roster: the operators this save adds. */
export function useRosterCraneTicks({
    shift,
    roster,
    refusal,
}: {
    shift: ProjectShiftViewModel;
    roster: Array<{
        user_id: number;
        name: string;
        assignment_type: string;
        crane_certificate?: CraneCertificateViewModel | null;
    }>;
    refusal: CraneError[];
}) {
    const people = roster.map((person) => ({
        userId: person.user_id,
        name: person.name,
        role: person.assignment_type,
        certificate: person.crane_certificate,
        added: !shift.personnel.some(
            (old) =>
                old.user_id === person.user_id &&
                old.assignment_type === person.assignment_type,
        ),
    }));
    const asks = withServerAsks(
        craneAsks({
            people: people.filter(({ role }) => role === 'crane_operator'),
            jobTypes: shift.crane_types ?? [],
        }),
        refusal,
        people,
    );

    return useCraneTicks(asks, {
        unitIds: (shift.assets ?? []).map(({ id }) => id),
        action: 'saving',
        refusal: refusal.map(({ message }) => message).join(' '),
    });
}

/**
 * The crane checks of a unit swap. The saved operators are asked here when the
 * swap changes the shift's crane types; the server asks for any other case.
 */
export function useSwapCraneTicks({
    shift,
    allocations,
    oldAssetId,
    newAssetId,
    refusal,
}: {
    shift: ProjectShiftViewModel;
    allocations: ProjectPhaseViewModel['allocations'];
    oldAssetId: number;
    newAssetId: number;
    refusal: CraneError[];
}) {
    const assets = shift.assets ?? [];
    const current = shift.crane_types ?? [];
    const newType = allocations.find(
        (allocation) => allocation.operational_asset_id === newAssetId,
    )?.crane_type;
    const typesOf = (units: Array<{ crane_type?: CraneType | null }>) =>
        craneTypesOnJob(
            units.map((unit) => ({
                assignment_type: '',
                crane_type: unit.crane_type,
            })),
        );
    // What the shift has beyond its units is planned and still unfilled.
    const planned = current.filter((type) => !typesOf(assets).includes(type));
    const jobTypes = [
        ...new Set([
            ...planned,
            ...typesOf([
                ...assets.filter(({ id }) => id !== oldAssetId),
                { crane_type: newType },
            ]),
        ]),
    ].sort();
    const crew: CranePerson[] = shift.personnel
        .filter(({ response }) => response !== 'rejected')
        .map((person) => ({
            userId: person.user_id,
            name: person.name,
            certificate:
                person.assignment_type === 'crane_operator'
                    ? person.crane_certificate
                    : null,
            added: false,
        }));
    const asks = newAssetId
        ? withServerAsks(
              craneAsks({
                  people: crew,
                  jobTypes,
                  craneAdded:
                      Boolean(newType) &&
                      craneTypeKey(jobTypes) !== craneTypeKey(current),
              }),
              refusal,
              crew,
          )
        : [];

    return useCraneTicks(asks, {
        unitIds: [oldAssetId, newAssetId],
        action: 'saving',
        refusal: refusal.map(({ message }) => message).join(' '),
    });
}
