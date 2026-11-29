import type { DispatchDetailPageProps } from '@/types/workspace';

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
    /** Codes of selected, unsaved assets. */
    assets: string[];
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
    fix?: FixLink;
}

export interface NextAction {
    kind: 'select' | 'save' | 'activate' | 'none';
    label: string | null;
    enabled: boolean;
    reason: string;
    fix?: FixLink;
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

function plural(name: string, count: number): string {
    if (name === 'equipment') {
        return count === 1 ? 'equipment item' : 'equipment items';
    }

    return count === 1 ? name : `${name}s`;
}

function joinWords(words: string[]): string {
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

/** What the job needs, in plain words: "2 drivers and 1 crane operator". */
export function describeNeeds(job: Job, side: 'personnel' | 'assets'): string {
    const recorded = job.resource_requirements?.[side];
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
        return {
            id,
            title,
            state: 'selected',
            detail: `${listSelected(picked)} selected · not saved`,
        };
    }

    const blocking = blockers.find((blocker) => blockedBy.test(blocker));

    if (blocking) {
        const fix = fixFor(blocking, job);

        return {
            id,
            title,
            state: 'blocked',
            detail: blocking,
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
    const crew = sideCheck(
        'crew',
        job,
        activation.blockers.filter(
            (blocker) => blockerArea(blocker) === 'crew',
        ),
        picked.personnel,
    );
    const equipment = sideCheck(
        'equipment',
        job,
        activation.blockers.filter(
            (blocker) => blockerArea(blocker) === 'equipment',
        ),
        picked.assets,
    );
    const others = activation.blockers.filter(
        (blocker) => blockerArea(blocker) === 'other',
    );
    let before: ReadinessCheck;

    if (activation.ready) {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'done',
            detail: 'Every check has passed',
        };
    } else if (crew.state === 'done' && equipment.state === 'done') {
        before = {
            id: 'before',
            title: 'Before activation',
            state: 'blocked',
            detail:
                others[0] ??
                activation.blockers[0] ??
                'Refresh to check activation again',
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
                  label: 'Select crew and equipment',
                  enabled: false,
                  reason: `This job needs ${describeNeeds(job, 'personnel')} and ${describeNeeds(job, 'assets')}.`,
              }
            : noAction('Crew and equipment are not assigned yet.');
    }

    if (activation.ready) {
        return capabilities.activate
            ? {
                  kind: 'activate',
                  label: 'Activate dispatch',
                  enabled: true,
                  reason: 'Every check has passed. Activating sends the job to the crew.',
              }
            : noAction(
                  'Ready to activate. Your role cannot activate dispatches.',
              );
    }

    const reason =
        activation.blockers[0] ?? 'Refresh to check activation again.';

    if (!capabilities.activate) {
        return noAction(reason);
    }

    const fix = fixFor(reason, job);

    return {
        kind: 'activate',
        label: 'Activate dispatch',
        enabled: false,
        reason,
        ...(fix ? { fix } : {}),
    };
}
