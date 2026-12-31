import type {
    CraneCertificateViewModel,
    CraneType,
    CraneTypeConfirmation,
    CraneTypeKey,
} from '@/types/workspace-planning';

/*
 * Crane types as sets (BR-ASG-009). The server says what each certificate and
 * unit is; certificate names are shown, never read.
 */

export interface CraneUnit {
    assignment_type: string;
    crane_type?: CraneType | null;
}

export interface CranePerson {
    userId: number;
    name: string;
    certificate?: CraneCertificateViewModel | null;
    /** Picked now; false for someone already saved on the job. */
    added: boolean;
}

/** What the server recorded about a saved person. */
export interface RecordedCraneCheck {
    user_id: number | null;
    code: string;
    crane_type?: CraneTypeKey;
    confirmed_by?: { name: string } | null;
}

/** One tick the save or activation needs. */
export interface CraneAsk {
    userId: number;
    name: string;
    craneType: CraneTypeKey;
    warning: string;
    /** Already recorded by this manager: shown, not asked again. */
    checkedBy?: string;
    /** When one tick for any of them is enough. */
    people?: { user_id: number; name: string }[];
}

export interface CraneError {
    userId: number;
    craneType: CraneTypeKey;
    message: string;
}

/** Assignment types whose crane certificate the server compares; never drivers. */
const CERTIFIED_ROLES = new Set([
    'crane_operator',
    'operator',
    'lead',
    'foreman',
    'field_foreman',
]);

export const needsCraneCertificate = ({ role }: { role: string }) =>
    CERTIFIED_ROLES.has(role);

/** "a mobile crane", or any type of a job that has several. */
export const craneTypeWords = (key: CraneTypeKey) =>
    (key.split('+') as CraneType[]).map((type) => WORDS[type]).join(' or ');

const PLANNED = [
    ['tower_crane', 'tower_cranes'],
    ['mobile_crane', 'mobile_cranes'],
] as const;

const WORDS = {
    tower_cranes: 'a tower crane',
    mobile_cranes: 'a mobile crane',
    truck_cranes: 'a truck-mounted crane',
    rough_terrain_cranes: 'a rough terrain crane',
    crawler_cranes: 'a crawler crane',
    other_cranes: 'a gantry, overhead or bridge crane',
} as const;

const MOBILE_KINDS: ReadonlySet<string> = new Set([
    'crawler_cranes',
    'rough_terrain_cranes',
    'truck_cranes',
]);

const JOB_TYPE = '(?:crawler|mobile|rough_terrain|tower|truck)_cranes';

const ERROR_KEY = new RegExp(
    `^crane_type_confirmations\\.(\\d+)\\.(${JOB_TYPE}(?:\\+${JOB_TYPE})*)$`,
);

/** Kinds of mobile crane differ, but a plain "mobile crane" does not say which it is. */
const fits = (named: string, jobType: string) =>
    named === jobType ||
    (named === 'mobile_cranes' && MOBILE_KINDS.has(jobType)) ||
    (jobType === 'mobile_cranes' && MOBILE_KINDS.has(named));

/** The job's units after the save, with planned cranes no unit fills yet. */
export function craneTypesOnJob(
    units: CraneUnit[],
    planned?: Partial<Record<string, number>> | null,
): CraneType[] {
    const types = new Set<CraneType>(
        units.flatMap(({ crane_type }) => (crane_type ? [crane_type] : [])),
    );

    for (const [assetType, craneType] of PLANNED) {
        const filled = units.filter(
            ({ assignment_type }) => assignment_type === assetType,
        ).length;

        if ((planned?.[assetType] ?? 0) > filled) {
            types.add(craneType);
        }
    }

    return [...types].sort();
}

export function craneTypeKey(types: CraneType[]): CraneTypeKey | null {
    return types.length === 0
        ? null
        : ([...new Set(types)].sort().join('+') as CraneTypeKey);
}

/** Null for a driver, or where the page has no certificate facts. */
export function craneStatus(
    certificate: CraneCertificateViewModel | null | undefined,
    jobTypes: CraneType[],
): CraneCertificateViewModel['status'] | null {
    if (!certificate) {
        return null;
    }

    if (certificate.types.length === 0) {
        return 'not_stated';
    }

    if (jobTypes.length === 0) {
        return 'not_compared';
    }

    return certificate.types.some((type) =>
        jobTypes.some((jobType) => fits(type, jobType)),
    )
        ? 'match'
        : 'mismatch';
}

function words(types: ReadonlyArray<keyof typeof WORDS>): string {
    return types.map((type) => WORDS[type]).join(' or ');
}

function mismatchWords(
    name: string,
    certificate: CraneCertificateViewModel,
    jobTypes: CraneType[],
): string {
    const named = certificate.names.join(', ');

    return `${name}'s certificate${named ? ` (${named})` : ''} names ${words(certificate.types)}; this job is for ${words(jobTypes)}.`;
}

/**
 * A tick for each picked mismatch, and for each saved one when a crane is added
 * that nobody confirmed them for.
 */
export function craneAsks({
    people,
    jobTypes,
    craneAdded = false,
    cautions = [],
}: {
    people: CranePerson[];
    jobTypes: CraneType[];
    craneAdded?: boolean;
    cautions?: RecordedCraneCheck[];
}): CraneAsk[] {
    const craneType = craneTypeKey(jobTypes);

    if (craneType === null) {
        return [];
    }

    return people.flatMap(({ userId, name, certificate, added }) => {
        if (
            !certificate ||
            craneStatus(certificate, jobTypes) !== 'mismatch' ||
            (!added && !craneAdded)
        ) {
            return [];
        }

        const confirmed = cautions.some(
            (caution) =>
                caution.code === 'crane_type_mismatch' &&
                caution.user_id === userId &&
                caution.crane_type === craneType &&
                Boolean(caution.confirmed_by),
        );

        return !added && confirmed
            ? []
            : [
                  {
                      userId,
                      name,
                      craneType,
                      warning: mismatchWords(name, certificate, jobTypes),
                  },
              ];
    });
}

export function craneErrors(errors: object | null | undefined): CraneError[] {
    return Object.entries(errors ?? {}).flatMap(([key, message]) => {
        const found = ERROR_KEY.exec(key);

        return found && typeof message === 'string'
            ? [
                  {
                      userId: Number(found[1]),
                      craneType: found[2] as CraneTypeKey,
                      message,
                  },
              ]
            : [];
    });
}

export function isCraneError(key: string): boolean {
    return ERROR_KEY.test(key);
}

/**
 * The server may ask for what the page did not expect; its sentence is then the
 * warning. A refused one that was recorded before is asked again.
 */
export function withServerAsks(
    asks: CraneAsk[],
    errors: CraneError[],
    people: { userId: number; name: string }[],
): CraneAsk[] {
    const result = [...asks];

    for (const { userId, craneType, message } of errors) {
        const at = result.findIndex(
            (ask) =>
                ask.craneType === craneType &&
                (ask.userId === userId ||
                    Boolean(ask.people?.some((one) => one.user_id === userId))),
        );
        const person = people.find((one) => one.userId === userId);

        if (at >= 0) {
            result[at] = { ...result[at], checkedBy: undefined };
        } else if (person) {
            result.push({
                userId,
                name: person.name,
                craneType,
                warning: message,
            });
        }
    }

    return result;
}

export function toConfirmation({
    userId,
    craneType,
}: CraneAsk): CraneTypeConfirmation {
    return { user_id: userId, crane_type: craneType };
}
