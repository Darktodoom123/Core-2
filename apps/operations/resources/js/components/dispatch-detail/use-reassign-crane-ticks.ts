import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import { useCraneTicks } from '@/components/personnel/use-crane-ticks';
import {
    craneAsks,
    craneErrors,
    craneTypesOnJob,
    needsCraneCertificate,
    withServerAsks,
} from '@/lib/crane-type';
import type { CraneError } from '@/lib/crane-type';
import type {
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import type { ReassignmentTarget } from './resource-picker.helpers';

/**
 * The crane checks of one replacement: the person coming in, or the saved
 * operators when the unit changes. The server recomputes all of it on save.
 */
export function useReassignCraneTicks({
    job,
    target,
    candidate,
}: {
    job: DispatchDetailPageProps['job'];
    target: ReassignmentTarget;
    candidate: PersonnelCandidateViewModel | AssetCandidateViewModel | null;
}) {
    const { activation } = usePage().props as {
        activation?: DispatchDetailPageProps['activation'];
    };
    const [refusal, setRefusal] = useState<CraneError[]>([]);
    const unit = candidate && 'code' in candidate ? candidate : null;
    const person = candidate && !('code' in candidate) ? candidate : null;
    const isPersonnel = target.kind === 'personnel';
    const units = [
        ...job.asset_assignments
            .filter(({ id }) => isPersonnel || id !== target.id)
            .map(({ operational_asset_id, type, crane_type }) => ({
                id: operational_asset_id,
                assignment_type: type,
                crane_type,
            })),
        ...(unit ? [unit] : []),
    ];
    const crew = [
        ...(person
            ? [
                  {
                      userId: person.id,
                      name: person.name,
                      role: person.assignment_type as string,
                      certificate: person.crane_certificate,
                      added: true,
                  },
              ]
            : []),
        ...job.personnel_assignments
            .filter(({ id }) => !isPersonnel || id !== target.id)
            .map((assignment) => ({
                userId: assignment.user_id,
                name: assignment.name,
                role: assignment.type,
                certificate: assignment.crane_certificate,
                added: false,
            })),
    ];
    const asks = candidate
        ? withServerAsks(
              craneAsks({
                  people: crew.filter(needsCraneCertificate),
                  jobTypes: craneTypesOnJob(
                      units,
                      job.resource_requirements?.assets,
                  ),
                  craneAdded: Boolean(unit?.crane_type),
                  cautions: activation?.warnings,
              }),
              refusal,
              crew,
          )
        : [];
    const ticks = useCraneTicks(asks, {
        unitIds: units.map(({ id }) => id),
        action: 'saving',
        refusal: refusal.map(({ message }) => message).join(' '),
    });

    return {
        ticks,
        /** Keeps the server's asks; true when it refused for one of them. */
        readRefusal: (errors: Record<string, string>): boolean => {
            const asked = craneErrors(errors);
            setRefusal(asked);

            if (errors.version) {
                ticks.clear();
            }

            return asked.length > 0;
        },
        forgetRefusal: () => setRefusal([]),
    };
}
