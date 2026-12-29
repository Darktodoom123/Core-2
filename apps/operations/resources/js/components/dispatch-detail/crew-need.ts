import type {
    AssetCandidateViewModel,
    DispatchDetailPageProps,
} from '@/types/workspace';

type Job = DispatchDetailPageProps['job'];
export type CrewRole = 'driver' | 'crane_operator';

export const CREW_ROLES: readonly CrewRole[] = ['driver', 'crane_operator'];

const WRITTEN_ROLE: Record<CrewRole, RegExp> = {
    driver: /\bdrivers?\b/i,
    crane_operator: /\bcrane operators?\b/i,
};

/**
 * How many of each role the job still needs: the recorded plan, or without
 * one, the roles of the people who declined and were not replaced.
 */
export function openCrewRoles(job: Job): Partial<Record<CrewRole, number>> {
    const planned = job.resource_requirements?.personnel;
    const hasPlan = CREW_ROLES.some((role) => (planned?.[role] ?? 0) > 0);
    const open: Partial<Record<CrewRole, number>> = {};

    CREW_ROLES.forEach((role) => {
        const count = hasPlan
            ? (planned?.[role] ?? 0) -
              job.personnel_assignments.filter(({ type }) => type === role)
                  .length
            : (job.declined_assignments ?? []).filter(
                  ({ type }) => type === role,
              ).length;

        if (count > 0) {
            open[role] = count;
        }
    });

    return open;
}

/** Which role the People list shows first, and the one it opens filtered to. */
export function crewRoleFocus(job: Job): {
    order: CrewRole[];
    only: CrewRole | null;
} {
    const open = openCrewRoles(job);
    const needed = CREW_ROLES.filter((role) => open[role] !== undefined);
    const written = CREW_ROLES.filter((role) =>
        job.requirements.some((line) => WRITTEN_ROLE[role].test(line)),
    );

    return {
        order: [...new Set([...needed, ...written, ...CREW_ROLES])],
        only: needed.length === 1 ? needed[0] : null,
    };
}

export type AssetKind = AssetCandidateViewModel['assignment_type'];

export const ASSET_KINDS: readonly AssetKind[] = [
    'truck',
    'vehicle',
    'crane',
    'mobile_crane',
    'tower_crane',
    'equipment',
];

/** The recorded equipment plan, or null when the job records none. */
function assetPlan(job: Job): Partial<Record<AssetKind, number>> | null {
    const planned = job.resource_requirements?.assets;

    return ASSET_KINDS.some((kind) => (planned?.[kind] ?? 0) > 0)
        ? (planned ?? null)
        : null;
}

/**
 * How many units of each kind the plan still needs after the saved ones; null
 * without a plan. Kinds count exactly, as the server's activation check does.
 */
export function openAssetKinds(
    job: Job,
): Partial<Record<AssetKind, number>> | null {
    const planned = assetPlan(job);

    if (planned === null) {
        return null;
    }

    const open: Partial<Record<AssetKind, number>> = {};

    ASSET_KINDS.forEach((kind) => {
        const count =
            (planned[kind] ?? 0) -
            job.asset_assignments.filter(({ type }) => type === kind).length;

        if (count > 0) {
            open[kind] = count;
        }
    });

    return open;
}

export function plural(name: string, count: number): string {
    if (name === 'equipment') {
        return count === 1 ? 'equipment item' : 'equipment items';
    }

    return count === 1 ? name : `${name}s`;
}

/**
 * For each role or kind, says when saved and ticked together are more than the
 * job asks for. The plan is a minimum, so saving stays allowed.
 */
function overAskedNotes(
    asked: Record<string, number | undefined>,
    saved: Array<{ type: string }>,
    picked: Array<{ type: string }>,
): string[] {
    return [...new Set(picked.map(({ type }) => type))].flatMap((type) => {
        const isType = (row: { type: string }) => row.type === type;
        const ticked = picked.filter(isType).length;
        const chosen = saved.filter(isType).length + ticked;
        const wanted = asked[type] ?? 0;

        if (chosen <= wanted) {
            return [];
        }

        const name = plural(type.replaceAll('_', ' '), wanted);
        const spare = Math.min(chosen - wanted, ticked);

        return chosen === 1
            ? `This job asks for no ${name}; 1 is chosen. Untick them, or save to send them too.`
            : `This job asks for ${wanted || 'no'} ${name}; ${chosen} are chosen. Untick ${spare === 1 ? 'one' : spare}, or save to send ${chosen === 2 ? 'both' : `all ${chosen}`}.`;
    });
}

export function overAskedCrewNotes(
    job: Job,
    people: Array<{ type: string }>,
): string[] {
    const planned = job.resource_requirements?.personnel;

    return CREW_ROLES.some((role) => (planned?.[role] ?? 0) > 0)
        ? overAskedNotes({ ...planned }, job.personnel_assignments, people)
        : [];
}

/** Only the kinds the job asks for; another kind fills no need at all. */
export function overAskedUnitNotes(
    job: Job,
    units: Array<{ type: string }>,
): string[] {
    const planned: Record<string, number | undefined> = {
        ...assetPlan(job),
    };

    return overAskedNotes(
        planned,
        job.asset_assignments,
        units.filter(({ type }) => (planned[type] ?? 0) > 0),
    );
}

/** Which kinds the equipment list shows first, and the one it opens on. */
export function assetKindFocus(job: Job): {
    order: AssetKind[];
    only: AssetKind | null;
} {
    const open = openAssetKinds(job) ?? {};
    const needed = ASSET_KINDS.filter((kind) => open[kind] !== undefined);

    return {
        order: [...new Set([...needed, ...ASSET_KINDS])],
        only: needed.length === 1 ? needed[0] : null,
    };
}
