import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
} from '@/types/workspace';

/** Statuses where resources can still be added; mirrors DispatchStatus::acceptsNewAssignments(). */
const NEW_ASSIGNMENT_STATUSES: ReadonlyArray<string> = [
    'draft',
    'pending_approval',
    'scheduled',
];

/** Default AI suggestions add resources, so they stop once a dispatch is activated (FR-AI-001). */
export function acceptsNewAssignments(
    job: Pick<DispatchJobViewModel, 'status'>,
): boolean {
    return NEW_ASSIGNMENT_STATUSES.includes(job.status.value);
}

export function normalizeConflicts(
    conflicts: unknown,
): Array<string | Record<string, unknown>> {
    if (Array.isArray(conflicts)) {
        return conflicts.filter(
            (item): item is string | Record<string, unknown> =>
                (typeof item === 'string' && item.trim() !== '') ||
                (item !== null && typeof item === 'object'),
        );
    }

    if (typeof conflicts === 'string' && conflicts.trim() !== '') {
        return [conflicts.trim()];
    }

    if (conflicts !== null && typeof conflicts === 'object') {
        return [conflicts as Record<string, unknown>];
    }

    return [];
}

export function isAdviceExpiredOrStale(
    advice: GptRecommendationViewModel | undefined,
    jobVersion: number | undefined,
    now: number,
): boolean {
    if (!advice) {
        return false;
    }

    if (advice.status === 'expired' || advice.status === 'stale') {
        return true;
    }

    if (advice.status !== 'pending_review') {
        return false;
    }

    const expired =
        advice.is_expired ||
        (advice.expires_at !== null &&
            advice.expires_at !== undefined &&
            Number.isFinite(Date.parse(advice.expires_at)) &&
            Date.parse(advice.expires_at) <= now);
    const recVersion = advice.recommendation?.job_version;
    const versionStale =
        typeof jobVersion === 'number' &&
        (typeof recVersion !== 'number' || recVersion !== jobVersion);

    return expired || Boolean(advice.is_stale) || versionStale;
}

export function hasProposedResources(
    rec: Pick<
        GptRecommendationViewModel,
        'proposed_personnel' | 'proposed_assets'
    >,
): boolean {
    return (
        (rec.proposed_personnel?.length ?? 0) > 0 ||
        (rec.proposed_assets?.length ?? 0) > 0
    );
}

/**
 * Builds the normal assignment picker URL prefilled from a default-mode AI
 * suggestion (D1 contract: GET /operations/dispatch-jobs/{id}?advice_id=...#assignment-summary).
 */
export function suggestionPickerUrl(
    jobId: number,
    rec: Pick<
        GptRecommendationViewModel,
        'id' | 'proposed_personnel' | 'proposed_assets'
    >,
    selectedPersonnelIds?: number[],
    selectedAssetIds?: number[],
    returnTo?: string,
): string {
    const params = new URLSearchParams();
    params.set('advice_id', String(rec.id));

    const proposedPersonnelCount = rec.proposed_personnel?.length ?? 0;
    const proposedAssetCount = rec.proposed_assets?.length ?? 0;

    if (selectedPersonnelIds !== undefined) {
        if (selectedPersonnelIds.length === 0 && proposedPersonnelCount > 0) {
            params.append('advice_none[]', 'personnel');
        } else {
            for (const id of selectedPersonnelIds) {
                params.append('advice_personnel[]', String(id));
            }
        }
    }

    if (selectedAssetIds !== undefined) {
        if (selectedAssetIds.length === 0 && proposedAssetCount > 0) {
            params.append('advice_none[]', 'assets');
        } else {
            for (const id of selectedAssetIds) {
                params.append('advice_assets[]', String(id));
            }
        }
    }

    if (returnTo) {
        params.set('return_to', returnTo);
    }

    return `/operations/dispatch-jobs/${jobId}?${params.toString()}#assignment-summary`;
}
