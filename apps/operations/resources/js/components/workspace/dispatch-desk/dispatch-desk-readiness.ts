import { describeNeeds } from '@/components/dispatch-detail/next-action';
import type { ReadinessCheck } from '@/components/dispatch-detail/next-action';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import type { DispatchJobViewModel } from '@/types/workspace';
import { jobGroup, nextActionForJob } from './dispatch-desk-job-status';

export interface DeskNextStep {
    label: string;
    /** `attention` needs the dispatcher, `ready` can go ahead, `info` is underway. */
    tone: 'attention' | 'ready' | 'info';
}

/** Recorded problems, as the short step that resolves each one. */
const CONFLICT_STEPS: Partial<Record<DerivedConflict['type'], string>> = {
    maintenance: 'Replace blocked equipment',
    overlap: 'Resolve schedule overlap',
    response: 'Replace declined crew',
    advisory: 'Review AI suggestion',
};

function requiredCount(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
): number {
    return Object.values(
        job.resource_requirements?.[side] ?? {},
    ).reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

function savedCount(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
): number {
    return side === 'personnel'
        ? job.personnel_assignments.length
        : job.asset_assignments.length;
}

function isShort(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
): boolean {
    return savedCount(job, side) < Math.max(1, requiredCount(job, side));
}

/**
 * The one step a dispatcher takes next on the desk, from recorded facts only.
 * The job page runs the full activation check; this never claims more.
 */
export function deskNextStep(
    job: DispatchJobViewModel,
    conflicts: readonly DerivedConflict[],
): DeskNextStep {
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

    const noCrew = job.personnel_assignments.length === 0;
    const noEquipment = job.asset_assignments.length === 0;

    if (noCrew && noEquipment) {
        return { label: 'Needs crew and equipment', tone: 'attention' };
    }

    if (noCrew || noEquipment) {
        return {
            label: noCrew ? 'Needs crew' : 'Needs equipment',
            tone: 'attention',
        };
    }

    if (isShort(job, 'personnel') || isShort(job, 'assets')) {
        return {
            label: isShort(job, 'personnel')
                ? 'Needs more crew'
                : 'Needs more equipment',
            tone: 'attention',
        };
    }

    return { label: 'Ready to activate', tone: 'ready' };
}

function listNames(names: string[]): string {
    const shown = names.slice(0, 2).join(', ');
    const rest = names.length - 2;

    return rest > 0 ? `${shown} and ${rest} more` : shown;
}

function sideCheck(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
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

    if (isShort(job, side)) {
        const saved = savedCount(job, side);

        return {
            id,
            title,
            state: 'missing',
            detail: `Needs ${describeNeeds(job, side)}${saved > 0 ? ` · ${saved} saved` : ''}`,
        };
    }

    return { id, title, state: 'done', detail: listNames(names) };
}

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
            conflict.jobId === job.id && conflict.type !== 'unassigned',
    );
    const declined = job.personnel_assignments.find(
        (assignment) => assignment.response_status.value === 'rejected',
    );
    const equipmentBlocked = jobConflicts.some(
        (conflict) => conflict.type === 'maintenance',
    );
    const [first, ...rest] = jobConflicts;

    return [
        sideCheck(
            job,
            'personnel',
            declined ? `${declined.name} declined` : null,
        ),
        sideCheck(
            job,
            'assets',
            equipmentBlocked
                ? listNames(
                      job.asset_assignments.map(
                          (assignment) => assignment.code,
                      ),
                  )
                : null,
        ),
        first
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
                  state: 'missing',
                  detail: 'Checked again when you activate',
              },
    ];
}
