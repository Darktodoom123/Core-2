import type { ReadinessCheck } from '@/components/dispatch-detail/next-action';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import type { DispatchJobViewModel } from '@/types/workspace';
import {
    declinedNames,
    declinedReasons,
    isMissing,
    lacksPlan,
    missingTag,
    needsLine,
} from './dispatch-attention';
import type { ResourceSide } from './dispatch-attention';
import { jobGroup, nextActionForJob } from './dispatch-desk-job-status';

export interface DeskNextStep {
    label: string;
    /** `attention` needs a manager, `ready` can go ahead, `info` is underway. */
    tone: 'attention' | 'ready' | 'info';
}

/** Recorded problems, as the short step that resolves each one. */
const CONFLICT_STEPS: Partial<Record<DerivedConflict['type'], string>> = {
    maintenance: 'Replace blocked equipment',
    overlap: 'Resolve schedule overlap',
    advisory: 'Review AI suggestion',
};

/**
 * The one step a manager takes next on the desk, from recorded facts only.
 * The job page runs the full activation check; this never claims more.
 */
export function deskNextStep(
    job: DispatchJobViewModel,
    conflicts: readonly DerivedConflict[],
): DeskNextStep {
    if (declinedNames(job) !== null) {
        return { label: 'Replace declined crew', tone: 'attention' };
    }

    if (jobGroup(job) !== 'preparation') {
        return { label: nextActionForJob(job, conflicts).label, tone: 'info' };
    }

    const jobConflicts = conflicts.filter(
        (conflict) => conflict.jobId === job.id,
    );

    if (jobConflicts.some((conflict) => conflict.type === 'approval')) {
        return { label: 'Review approval', tone: 'attention' };
    }

    const blocker = jobConflicts.find(
        (conflict) => CONFLICT_STEPS[conflict.type] !== undefined,
    );

    if (blocker) {
        return { label: CONFLICT_STEPS[blocker.type]!, tone: 'attention' };
    }

    const missing = missingTag(job);

    if (missing !== null) {
        return { label: missing, tone: 'attention' };
    }

    if (lacksPlan(job)) {
        return { label: 'Add the resource plan', tone: 'attention' };
    }

    return job.attention_causes
        ? { label: 'Ready to activate', tone: 'ready' }
        : { label: 'Not checked yet', tone: 'info' };
}

function listNames(names: string[]): string {
    const shown = names.slice(0, 2).join(', ');
    const rest = names.length - 2;

    return rest > 0 ? `${shown} and ${rest} more` : shown;
}

function sideCheck(
    job: DispatchJobViewModel,
    side: ResourceSide,
    blockedBy: string | null,
): ReadinessCheck {
    const id = side === 'personnel' ? 'crew' : 'equipment';
    const title = side === 'personnel' ? 'Crew' : 'Equipment';
    const names =
        side === 'personnel'
            ? job.personnel_assignments.map((assignment) => assignment.name)
            : job.asset_assignments.map((assignment) => assignment.code);

    if (blockedBy !== null) {
        return { id, title, state: 'blocked', detail: blockedBy };
    }

    if (isMissing(job, side)) {
        return { id, title, state: 'missing', detail: needsLine(job, side) };
    }

    return { id, title, state: 'done', detail: listNames(names) };
}

/** Problems the crew and equipment lines already state. */
export const SHOWN_BY_SIDE: ReadonlyArray<DerivedConflict['type']> = [
    'unassigned',
    'response',
    'maintenance',
];

/**
 * The desk's version of the job page's three readiness checks, built from
 * the saved assignments and recorded conflicts. The job page's check against
 * the server stays the authority before activation.
 */
export function deskReadiness(
    job: DispatchJobViewModel,
    conflicts: readonly DerivedConflict[],
): ReadinessCheck[] {
    const jobConflicts = conflicts.filter(
        (conflict) =>
            conflict.jobId === job.id && !SHOWN_BY_SIDE.includes(conflict.type),
    );
    const declined = declinedNames(job);
    const unitProblem = conflicts.find(
        (conflict) =>
            conflict.jobId === job.id && conflict.type === 'maintenance',
    );
    const [first, ...rest] = jobConflicts;
    const unplanned: ReadinessCheck = {
        id: 'before',
        title: 'Resource plan',
        state: 'blocked',
        detail: 'Not recorded',
    };

    return [
        sideCheck(
            job,
            'personnel',
            declined !== null
                ? `${declined} declined: ${declinedReasons(job)}`
                : null,
        ),
        sideCheck(job, 'assets', unitProblem?.title ?? null),
        lacksPlan(job)
            ? unplanned
            : first
              ? {
                    id: 'before',
                    title: 'Before activation',
                    state: 'blocked',
                    detail:
                        rest.length > 0
                            ? `${first.title} and ${rest.length} more`
                            : first.title,
                }
              : {
                    id: 'before',
                    title: 'Before activation',
                    state: job.attention_causes ? 'missing' : 'blocked',
                    detail: job.attention_causes
                        ? 'Checked again when you activate'
                        : 'Not checked yet',
                },
    ];
}
