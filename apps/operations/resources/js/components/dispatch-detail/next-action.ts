import type { DispatchDetailPageProps } from '@/types/workspace';
import { cautionLine, dangerCautions } from './crew-caution';
import {
    ASSET_KINDS,
    openAssetKinds,
    openCrewRoles,
    overAskedCrewNotes,
    overAskedUnitNotes,
    plural,
} from './crew-need';
import type { AssetKind } from './crew-need';

/*
 * What the job page shows as its three readiness checks and its one primary
 * action, worked out only from recorded facts: the server's `activation`
 * result, the user's `capabilities`, the saved assignments and the current
 * (unsaved) selection. Nothing here decides eligibility; the server does.
 */

type Job = DispatchDetailPageProps['job'];
type Activation = DispatchDetailPageProps['activation'];
type Capabilities = DispatchDetailPageProps['capabilities'];

export interface Picked {
    /** Display names of selected, unsaved people. */
    personnel: string[];
    /** The same people with their role, to say when they are more than needed. */
    people?: Array<{ name: string; type: string }>;
    /** Codes of selected, unsaved assets. */
    assets: string[];
    /** The same assets with their kind, to say when one fills no open need. */
    units?: Array<{ code: string; type: string }>;
    /** Danger lines of the picked people, e.g. hours past the limit or an SOS. */
    dangers?: string[];
}

export interface FixLink {
    label: string;
    href: string;
}

export type CheckState = 'missing' | 'selected' | 'done' | 'blocked';

export interface ReadinessCheck {
    id: 'crew' | 'equipment' | 'before';
    title: string;
    state: CheckState;
    detail: string;
    /** Further open blockers and cautions of the same check, one line each. */
    more?: string[];
    /**
     * Danger cautions, read before `detail`. Set (even when empty) it marks the
     * line as a danger, so it never looks like a passed check.
     */
    danger?: string[];
    /** Said before saving; none of them stops the save. */
    notes?: string[];
    fix?: FixLink;
}

export interface NextAction {
    kind: 'select' | 'save' | 'activate' | 'none';
    label: string | null;
    enabled: boolean;
    reason: string;
    /** The reason opens with a danger caution. */
    danger?: true;
}

/** The one gold button on the job page before activation. */
export interface OverviewAction {
    kind: 'activate' | 'assign' | 'requirements' | 'schedule' | 'none';
    label: string | null;
    /** One line: ready, or what still stops activation. */
    reason: string;
    /** The reason opens with a danger caution. */
    danger?: true;
}

const ACTIVATABLE_STATUSES = ['draft', 'pending_approval', 'scheduled'];

const PERSONNEL_ORDER = ['driver', 'crane_operator'] as const;
const ASSET_ORDER = [
    'truck',
    'vehicle',
    'crane',
    'mobile_crane',
    'tower_crane',
    'equipment',
] as const;

const REQUIREMENT_SHORTFALL =
    /^Requires (\d+) (.+?) (crew|equipment); (\d+) assigned\.$/;

/** The need itself is not recorded (or not valid), so nothing can be compared. */
const REQUIREMENTS_NOT_RECORDED =
    /^Record (?:required|at least one required) |resource requirements are invalid/;

const NOBODY_ASSIGNED = /^Assign at least one active/;

/** Whether activation waits for the resource plan to be recorded. */
export function lacksResourcePlan(blockers: string[]): boolean {
    return blockers.some((blocker) => REQUIREMENTS_NOT_RECORDED.test(blocker));
}

export function joinWords(words: string[]): string {
    if (words.length <= 1) {
        return words.join('');
    }

    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Which readiness check a server blocker belongs to, from its wording. */
export function blockerArea(blocker: string): 'crew' | 'equipment' | 'other' {
    const shortfall = REQUIREMENT_SHORTFALL.exec(blocker);

    if (shortfall) {
        return shortfall[3] === 'crew' ? 'crew' : 'equipment';
    }

    if (
        /active field worker|no longer eligible|field workers no longer exist|required crew type/.test(
            blocker,
        )
    ) {
        return 'crew';
    }

    if (
        /active asset|safe for dispatch|required equipment type/.test(blocker)
    ) {
        return 'equipment';
    }

    return 'other';
}

/** "1 of 2 selected" or "2 chosen, 1 asked for": saved and picked against the need. */
export function assignedCount(
    job: Job,
    side: 'personnel' | 'assets',
    pickedCount: number,
): string {
    const saved =
        side === 'personnel'
            ? job.personnel_assignments.length
            : job.asset_assignments.length;
    const needed = Object.values(
        (job.resource_requirements?.[side] ?? {}) as Record<string, number>,
    ).reduce((total, count) => total + count, 0);
    const chosen = saved + pickedCount;

    if (needed > 0 && chosen > needed) {
        return `${chosen} chosen, ${needed} asked for`;
    }

    return needed > 0
        ? `${chosen} of ${needed} selected`
        : `${chosen} selected`;
}

/** What the job needs, in plain words: "2 drivers and 1 crane operator". */
export function describeNeeds(job: Job, side: 'personnel' | 'assets'): string {
    const planned = job.resource_requirements?.[side] ?? {};
    const isPlanned = Object.values(planned).some((count) => (count ?? 0) > 0);
    // Without a plan, the role that declined is what is known to be missing.
    const recorded =
        side === 'personnel' && !isPlanned ? openCrewRoles(job) : planned;
    const order: readonly string[] =
        side === 'personnel' ? PERSONNEL_ORDER : ASSET_ORDER;
    const parts = order.flatMap((type) => {
        const count = (recorded as Record<string, number> | undefined)?.[type];

        return count && count > 0
            ? [`${count} ${plural(type.replaceAll('_', ' '), count)}`]
            : [];
    });

    if (parts.length === 0) {
        return side === 'personnel'
            ? 'at least one field worker'
            : 'at least one asset';
    }

    return joinWords(parts);
}

function aKind(kind: string): string {
    const name = kind.replaceAll('_', ' ');

    return kind === 'equipment' ? name : `a ${name}`;
}

/** "CRN-01 is a crane, not a mobile crane: still needs 1 mobile crane." */
export function unfilledUnitNotes(
    job: Job,
    units: NonNullable<Picked['units']>,
): string[] {
    const left = openAssetKinds(job);

    if (left === null) {
        return [];
    }

    const spare = units.filter((unit) => {
        const kind = unit.type as AssetKind;
        const open = left[kind] ?? 0;

        if (open > 0) {
            left[kind] = open - 1;
        }

        return open === 0;
    });
    const short = ASSET_KINDS.filter((kind) => (left[kind] ?? 0) > 0);
    const wanted = short.map(aKind).join(' or ');
    const needs = joinWords(
        short.map(
            (kind) =>
                `${left[kind]} ${plural(kind.replaceAll('_', ' '), left[kind]!)}`,
        ),
    );

    if (short.length > 0) {
        return spare.map(
            ({ code, type }) =>
                `${code} is ${aKind(type)}, not ${wanted}: still needs ${needs}.`,
        );
    }

    const isAskedFor = ({ type }: { type: string }) =>
        (job.resource_requirements?.assets?.[type as AssetKind] ?? 0) > 0;

    return [
        ...overAskedUnitNotes(job, units),
        ...spare
            .filter((unit) => !isAskedFor(unit))
            .map(
                ({ code }) =>
                    `${code} fills no open need: this job already has the equipment it needs.`,
            ),
    ];
}

function listSelected(items: string[]): string {
    const shown = items.slice(0, 2);
    const rest = items.length - shown.length;

    return rest > 0 ? `${shown.join(', ')} and ${rest} more` : joinWords(shown);
}

function shortfallDetail(blocker: string): string {
    const match = REQUIREMENT_SHORTFALL.exec(blocker);

    if (!match) {
        return blocker;
    }

    const required = Number(match[1]);

    return `Needs ${required} ${plural(match[2], required)} · ${match[4]} saved`;
}

/** "1 caution: Arturo Domingo has 9.6 of 10 h today", or null without any. */
function cautionText(activation: Activation): string | null {
    const cautions = activation.warnings ?? [];

    return cautions.length === 0
        ? null
        : `${cautions.length} ${plural('caution', cautions.length)}: ${cautions.map(({ summary }) => summary).join('; ')}`;
}

/** What stands beside the button of a job that can be activated. */
function readyReason(
    activation: Activation,
    passed: string,
): { reason: string; danger?: true } {
    const dangers = dangerCautions(activation.warnings);

    if (dangers.length > 0) {
        const others = (activation.warnings ?? []).filter(
            (caution) => !dangers.includes(caution),
        );

        return {
            reason: [...dangers, ...others]
                .map(({ summary }) => `${summary}.`)
                .join(' '),
            danger: true,
        };
    }

    const cautions = cautionText(activation);

    return { reason: cautions ? `Ready, with ${cautions}` : passed };
}

function withCautions(
    check: ReadinessCheck,
    activation: Activation,
): ReadinessCheck {
    const own = (activation.warnings ?? []).filter(
        ({ code }) =>
            (code === 'extra_equipment') === (check.id === 'equipment'),
    );
    const dangers = dangerCautions(own);
    const others = own.filter((caution) => !dangers.includes(caution));

    return {
        ...check,
        ...(dangers.length > 0 ? { danger: dangers.map(cautionLine) } : {}),
        ...(others.length > 0
            ? { more: [...(check.more ?? []), ...others.map(cautionLine)] }
            : {}),
    };
}

function fixFor(blocker: string, job: Job): FixLink | undefined {
    if (!/safe for dispatch/.test(blocker)) {
        return undefined;
    }

    const code = blocker.split(' ')[0];
    const assignment = job.asset_assignments.find(
        (candidate) => candidate.code === code,
    );

    if (!assignment) {
        return undefined;
    }

    // Trucks and vehicles live on Fleet; cranes and equipment on their own page (BR-AST-001).
    const kind = assignment.kind ?? assignment.type;
    const fleet = kind === 'truck' || kind === 'vehicle';

    return {
        label: `Open ${code} in ${fleet ? 'Fleet' : 'Cranes & equipment'}`,
        href: `/?view=assets&asset_scope=${fleet ? 'fleet' : 'equipment'}&asset_search=${encodeURIComponent(code)}`,
    };
}

function sideCheck(
    id: 'crew' | 'equipment',
    job: Job,
    blockers: string[],
    picked: string[],
): ReadinessCheck {
    const title = id === 'crew' ? 'Crew' : 'Equipment';
    const saved =
        id === 'crew'
            ? job.personnel_assignments.map((assignment) => assignment.name)
            : job.asset_assignments.map((assignment) => assignment.code);
    const blockedBy =
        id === 'crew'
            ? /no longer eligible|no longer exist/
            : /safe for dispatch/;

    if (picked.length > 0) {
        // Picking more does not clear a blocker on what is already saved.
        const stillBlocked = blockers.filter((blocker) =>
            blockedBy.test(blocker),
        );

        return {
            id,
            title,
            state: 'selected',
            detail: `${listSelected(picked)} selected · not saved`,
            ...(stillBlocked.length > 0 ? { more: stillBlocked } : {}),
        };
    }

    const blocking = blockers.find((blocker) => blockedBy.test(blocker));

    // "Assign at least one…" repeats the shortfall line, so it is never listed.
    const moreThan = (shown: string) => {
        const rest = blockers
            .filter(
                (blocker) =>
                    blocker !== shown && !NOBODY_ASSIGNED.test(blocker),
            )
            .map(shortfallDetail);

        return rest.length > 0 ? { more: rest } : {};
    };

    if (blocking) {
        const fix = fixFor(blocking, job);

        return {
            id,
            title,
            state: 'blocked',
            detail: blocking,
            ...moreThan(blocking),
            ...(fix ? { fix } : {}),
        };
    }

    if (saved.length === 0) {
        return {
            id,
            title,
            state: 'missing',
            detail: `Needs ${describeNeeds(job, id === 'crew' ? 'personnel' : 'assets')}`,
        };
    }

    const missing = blockers.find(
        (blocker) =>
            REQUIREMENT_SHORTFALL.test(blocker) ||
            /required (crew|equipment) type/.test(blocker),
    );

    if (missing) {
        return {
            id,
            title,
            state: 'missing',
            detail: shortfallDetail(missing),
            ...moreThan(missing),
        };
    }

    return { id, title, state: 'done', detail: joinWords(saved) };
}

export function deriveReadiness({
    job,
    activation,
    picked,
}: {
    job: Job;
    activation: Activation;
    picked: Picked;
}): ReadinessCheck[] {
    const savedCrewCheck = withCautions(
        sideCheck(
            'crew',
            job,
            activation.blockers.filter(
                (blocker) => blockerArea(blocker) === 'crew',
            ),
            picked.personnel,
        ),
        activation,
    );
    const crewCheck = picked.dangers?.length
        ? {
              ...savedCrewCheck,
              danger: [...(savedCrewCheck.danger ?? []), ...picked.dangers],
          }
        : savedCrewCheck;
    const crewNotes = overAskedCrewNotes(job, picked.people ?? []);
    const crew =
        crewNotes.length > 0 ? { ...crewCheck, notes: crewNotes } : crewCheck;
    const equipmentCheck = withCautions(
        sideCheck(
            'equipment',
            job,
            activation.blockers.filter(
                (blocker) => blockerArea(blocker) === 'equipment',
            ),
            picked.assets,
        ),
        activation,
    );
    const notes = unfilledUnitNotes(job, picked.units ?? []);
    const equipment =
        notes.length > 0 ? { ...equipmentCheck, notes } : equipmentCheck;
    const others = activation.blockers.filter(
        (blocker) => blockerArea(blocker) === 'other',
    );
    let before: ReadinessCheck;

    if (activation.ready && crew.danger) {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'done',
            detail: 'Read the crew warning first',
            danger: [],
        };
    } else if (activation.ready) {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'done',
            detail: cautionText(activation)
                ? 'Nothing blocks activation'
                : 'Every check has passed',
        };
    } else if (others.length > 0) {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'blocked',
            detail: others[0],
            ...(others.length > 1 ? { more: others.slice(1) } : {}),
        };
    } else if (crew.state === 'done' && equipment.state === 'done') {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'blocked',
            detail:
                activation.blockers[0] ?? 'Refresh to check activation again',
        };
    } else {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'missing',
            detail: 'Checked once crew and equipment are saved',
        };
    }

    return [crew, equipment, before];
}

/** The first check that still stops activation; a pending selection is not one. */
export function firstOpenCheck(
    checks: ReadinessCheck[],
): ReadinessCheck | undefined {
    return checks.find(
        (check) => check.state === 'missing' || check.state === 'blocked',
    );
}

function openSides(job: Job, blockers: string[]): string {
    const word = (side: 'crew' | 'equipment'): string | null => {
        const own = blockers.filter(
            (blocker) =>
                blockerArea(blocker) === side &&
                !REQUIREMENTS_NOT_RECORDED.test(blocker),
        );

        if (own.length === 0) {
            return null;
        }

        const saved =
            side === 'crew' ? job.personnel_assignments : job.asset_assignments;

        if (saved.length === 0) {
            return 'missing';
        }

        return own.every((blocker) => REQUIREMENT_SHORTFALL.test(blocker))
            ? 'incomplete'
            : 'blocked';
    };
    const crew = word('crew');
    const equipment = word('equipment');

    if (crew !== null && crew === equipment) {
        return `crew and equipment ${crew}`;
    }

    return [crew && `crew ${crew}`, equipment && `equipment ${equipment}`]
        .filter(Boolean)
        .join(', ');
}

/**
 * The one step that moves a job on before activation. The blockers themselves
 * are listed once, under Readiness; this says only which part is still open.
 */
export function deriveOverviewAction({
    job,
    activation,
    capabilities,
    can,
}: {
    job: Job;
    activation: Activation;
    capabilities: Capabilities;
    /** What this user can do on this page right now. */
    can: { assign: boolean; requirements: boolean; schedule: boolean };
}): OverviewAction {
    if (activation.ready) {
        return capabilities.activate
            ? {
                  kind: 'activate',
                  label: 'Activate dispatch',
                  ...readyReason(activation, 'Every check has passed.'),
              }
            : {
                  kind: 'none',
                  label: null,
                  reason: 'Ready to activate. Your role cannot activate dispatches.',
              };
    }

    const step = (
        kind: OverviewAction['kind'],
        label: string,
        allowed: boolean,
        why: string,
    ): OverviewAction => ({
        kind: allowed ? kind : 'none',
        label: allowed ? label : null,
        reason: `Can't activate yet: ${why}.`,
    });

    if (job.scheduled_start === null || job.scheduled_end === null) {
        return step(
            'schedule',
            'Set schedule',
            can.schedule,
            'no start and end time',
        );
    }

    const sides = openSides(job, activation.blockers);

    if (sides !== '') {
        return step('assign', 'Assign crew & equipment', can.assign, sides);
    }

    if (lacksResourcePlan(activation.blockers)) {
        return step(
            'requirements',
            'Edit requirements',
            can.requirements,
            'required crew and equipment not recorded',
        );
    }

    return {
        kind: 'none',
        label: null,
        reason:
            activation.blockers.length > 1
                ? `Can't activate yet: ${activation.blockers.length} checks are still open.`
                : "Can't activate yet: one check is still open.",
    };
}

function noAction(reason: string): NextAction {
    return { kind: 'none', label: null, enabled: false, reason };
}

/** The page's single primary action (DESIGN.md §4 state table). */
export function deriveNextAction({
    job,
    activation,
    capabilities,
    picked,
}: {
    job: Job;
    activation: Activation;
    capabilities: Capabilities;
    picked: Picked;
}): NextAction {
    if (!ACTIVATABLE_STATUSES.includes(job.status.value)) {
        return noAction(
            `This dispatch is ${job.status.label.toLowerCase()}, so it cannot be activated.`,
        );
    }

    if (!capabilities.assign_resources && !capabilities.activate) {
        return noAction('You can view this dispatch but not change it.');
    }

    if (
        capabilities.assign_resources &&
        picked.personnel.length + picked.assets.length > 0
    ) {
        return {
            kind: 'save',
            label: 'Save assignment',
            enabled: true,
            reason: 'Saving checks availability again. You can activate straight after.',
        };
    }

    if (job.personnel_assignments.length + job.asset_assignments.length === 0) {
        return capabilities.assign_resources
            ? {
                  kind: 'select',
                  label: 'Save assignment',
                  enabled: false,
                  reason: `This job needs ${describeNeeds(job, 'personnel')} and ${describeNeeds(job, 'assets')}.`,
              }
            : noAction('Your role cannot assign crew or equipment.');
    }

    if (activation.ready) {
        return capabilities.activate
            ? {
                  kind: 'activate',
                  label: 'Activate dispatch',
                  enabled: true,
                  ...readyReason(
                      activation,
                      'Every check has passed. Activating sends the job to the crew.',
                  ),
              }
            : noAction(
                  'Ready to activate. Your role cannot activate dispatches.',
              );
    }

    const reason =
        activation.blockers[0] ?? 'Refresh to check activation again.';

    if (!capabilities.activate) {
        return noAction('Your role cannot activate dispatches.');
    }

    return {
        kind: 'activate',
        label: 'Activate dispatch',
        enabled: false,
        reason,
    };
}
