import { useCraneTicks } from '@/components/personnel/use-crane-ticks';
import {
    craneAsks,
    craneErrors,
    craneTypesOnJob,
    needsCraneCertificate,
    withServerAsks,
} from '@/lib/crane-type';
import type {
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

/**
 * The crane checks of the assign view: what is saved plus what is picked,
 * compared as sets. The server recomputes all of it on save.
 */
export function useAssignCraneTicks({
    job,
    people,
    units,
    cautions,
    errors,
}: {
    job: DispatchDetailPageProps['job'];
    people: PersonnelCandidateViewModel[];
    units: AssetCandidateViewModel[];
    cautions?: DispatchDetailPageProps['activation']['warnings'];
    errors: object;
}) {
    const jobTypes = craneTypesOnJob(
        [
            ...job.asset_assignments.map(({ type, crane_type }) => ({
                assignment_type: type,
                crane_type,
            })),
            ...units,
        ],
        job.resource_requirements?.assets,
    );
    const crew = [
        ...people.map((person) => ({
            userId: person.id,
            name: person.name,
            role: person.assignment_type as string,
            certificate: person.crane_certificate,
            added: true,
        })),
        ...job.personnel_assignments.map((assignment) => ({
            userId: assignment.user_id,
            name: assignment.name,
            role: assignment.type,
            certificate: assignment.crane_certificate,
            added: false,
        })),
    ];
    const isSaving = people.length + units.length > 0;
    const refused = isSaving ? craneErrors(errors) : [];
    const asks = isSaving
        ? withServerAsks(
              craneAsks({
                  people: crew.filter(needsCraneCertificate),
                  jobTypes,
                  craneAdded: units.some(({ crane_type }) => crane_type),
                  cautions,
              }),
              refused,
              crew,
          )
        : [];

    return useCraneTicks(asks, {
        unitIds: [
            ...job.asset_assignments.map(
                ({ operational_asset_id }) => operational_asset_id,
            ),
            ...units.map(({ id }) => id),
        ],
        action: 'saving',
        refusal: refused.map(({ message }) => message).join(' '),
    });
}
