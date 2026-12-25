import { dispatchDetailHref } from '@/components/dashboards/manager/manager-dashboard-model';
import type {
    HandledTodayItemViewModel,
    WorkspaceSection,
} from '@/types/workspace';
import type { HandledTodayTarget } from './today-model.helpers';
export {
    dayHint,
    assetScope,
    requirementsSentence,
    nextFreeCranes,
} from './today-model.helpers';
export type {
    DoNowTone,
    DoNowIcon,
    DoNowStatusTone,
    DoNowAction,
    DoNowItem,
    ManagerDoNowInput,
    HandledTodayTarget,
} from './today-model.helpers';
export {
    buildManagerDoNow,
    buildAdminDoNow,
    operatorIdForHosAsset,
} from './today-model.helpers-2';

/**
 * Resolve the safest deep-link or workspace section for a "Handled today"
 * audit entry without exposing non-navigable internal models.
 */
export function handledTodayTarget(
    item: HandledTodayItemViewModel,
    availableSections: WorkspaceSection[],
): HandledTodayTarget | null {
    const type = (item.subject_type ?? '').toLowerCase();
    const id = item.subject_id;
    const canOpen = (section: WorkspaceSection) =>
        availableSections.includes(section);
    const subjectId =
        id !== null && id !== undefined && String(id).trim() !== ''
            ? String(id).trim()
            : null;
    // Open the section with the record selected when the subject id is known.
    const withSubject = (
        section: WorkspaceSection,
        param: string,
    ): HandledTodayTarget =>
        subjectId === null
            ? { kind: 'section', section }
            : { kind: 'section', section, params: { [param]: subjectId } };

    if (
        (type.endsWith('dispatchjob') || type === 'dispatch_job') &&
        id !== null &&
        id !== undefined &&
        String(id).trim() !== ''
    ) {
        const numericId = Number(id);

        if (Number.isInteger(numericId) && numericId > 0) {
            return { kind: 'link', href: dispatchDetailHref(numericId) };
        }
    }

    if (
        (type.endsWith('fuelrequest') || type === 'fuel_request') &&
        canOpen('fuel')
    ) {
        return withSubject('fuel', 'fuel_request');
    }

    if (
        (type.endsWith('operationalasset') || type === 'asset') &&
        canOpen('assets')
    ) {
        return withSubject('assets', 'asset');
    }

    if (
        (type.endsWith('sosincident') || type === 'sos_incident') &&
        canOpen('sos')
    ) {
        return withSubject('sos', 'sos_incident');
    }

    if (
        (type.endsWith('approvalrequest') || type === 'approval_request') &&
        canOpen('approvals')
    ) {
        return { kind: 'section', section: 'approvals' };
    }

    if (
        (type.endsWith('gptrecommendation') || type === 'gpt_recommendation') &&
        canOpen('gpt-recommendations')
    ) {
        return {
            kind: 'section',
            section: 'gpt-recommendations',
            params:
                id !== null && id !== undefined
                    ? { selected: String(id) }
                    : undefined,
        };
    }

    if (
        (type.endsWith('dispatchjob') ||
            type === 'dispatch_job' ||
            type.endsWith('rentalreservation') ||
            type === 'rental_reservation' ||
            type.endsWith('servicerequest') ||
            type === 'service_request') &&
        canOpen('dispatch')
    ) {
        return { kind: 'section', section: 'dispatch' };
    }

    if (
        (type.endsWith('jobreport') || type === 'job_report') &&
        canOpen('reports')
    ) {
        return withSubject('reports', 'job_report');
    }

    return null;
}
