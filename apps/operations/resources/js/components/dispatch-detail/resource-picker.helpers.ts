import type { ReactNode } from 'react';
import { humanize } from '@/lib/formatters';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

export type ResourceTab = 'personnel' | 'assets';

export type ReassignmentTarget = {
    kind: 'personnel' | 'asset';
    id: number;
    name: string;
    type: string;
    /**
     * This person declined and their assignment is already closed, so the
     * replacement is added and nothing is ended.
     */
    declined?: { reason: string | null; responded_at: string | null };
};

export type Candidate = PersonnelCandidateViewModel | AssetCandidateViewModel;

const SENT_STATUSES = [
    'dispatched',
    'accepted',
    'en_route',
    'arrived',
    'working',
];

/** What the crew hears of a replacement. Only a sent job is on their list to do. */
export function replacementNotice(
    status: string,
    target?: ReassignmentTarget,
): string {
    if (SENT_STATUSES.includes(status)) {
        return 'Crew will be notified of the change immediately on the field app (no extra approval step).';
    }

    const later =
        'Not sent yet: the job goes to the crew when the dispatch is activated.';

    // The server tells a swapped person at once, sent or not.
    return target?.kind === 'asset'
        ? later
        : `${later} A person you swap is told of the swap now.`;
}

/** Can be assigned, with something the manager should read first. */
export function personnelHasCaution(
    candidate: PersonnelCandidateViewModel,
): boolean {
    return (
        candidate.eligible &&
        ((candidate.warnings?.length ?? 0) > 0 ||
            isCredentialExpiringSoon(candidate) ||
            Boolean(candidate.declined_this_job))
    );
}

export function isCredentialExpiringSoon(
    candidate: PersonnelCandidateViewModel,
): boolean {
    return (
        candidate.credential.status === 'valid' &&
        Boolean(candidate.credential.expires_soon)
    );
}

export function isCompatibleCandidate(
    candidate: Candidate,
    targetType?: string | null,
): boolean {
    if (!targetType) {
        return false;
    }

    return (
        candidate.assignment_type === targetType ||
        (targetType === 'crane' &&
            candidate.assignment_type === 'mobile_crane') ||
        (targetType === 'operator' &&
            candidate.assignment_type === 'crane_operator')
    );
}

export function candidateFilterType(targetType?: string | null): string {
    return targetType === 'operator' ? 'crane_operator' : (targetType ?? 'all');
}

export type ResourcePickerProps = {
    open: boolean;
    job: DispatchDetailPageProps['job'];
    target?: ReassignmentTarget;
    initialReplacementCandidate?: Candidate | null;
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    selectedPersonnelIds: number[];
    selectedAssetIds: number[];
    selectedCandidate?: Candidate | null;
    canSelect: boolean;
    onTogglePersonnel: (candidate: PersonnelCandidateViewModel) => void;
    onToggleAsset: (candidate: AssetCandidateViewModel) => void;
    onClose: () => void;
    onConfirm: () => void;
    /** Ticks the replacement needs, read just above its button. */
    checks?: ReactNode;
    reason?: string;
    onReasonChange?: (reason: string) => void;
    submitting?: boolean;
    error?: string | null;
    onRetry?: () => void;
};

const personnelTypes: Array<{
    value: PersonnelCandidateViewModel['assignment_type'];
    label: string;
}> = [
    { value: 'driver', label: 'Drivers' },
    { value: 'crane_operator', label: 'Crane operators' },
];

const assetTypes: Array<{
    value: AssetCandidateViewModel['assignment_type'];
    label: string;
}> = [
    { value: 'truck', label: 'Trucks' },
    { value: 'vehicle', label: 'Vehicles' },
    { value: 'crane', label: 'Cranes' },
    { value: 'mobile_crane', label: 'Mobile cranes' },
    { value: 'tower_crane', label: 'Tower cranes' },
    { value: 'equipment', label: 'Equipment' },
];

export function candidatePage<T>(
    value: CandidatePageViewModel<T> | T[] | undefined,
): CandidatePageViewModel<T> | undefined {
    return value && !Array.isArray(value) ? value : undefined;
}

export function getInitials(name: string): string {
    const initials = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');

    return initials || '?';
}

export function isCandidatePageStale(
    page: { job_version: number } | undefined,
    jobVersion: number,
): boolean {
    return page !== undefined && page.job_version !== jobVersion;
}

export function candidateLabel(candidate: Candidate): string {
    return 'code' in candidate
        ? `${candidate.code} · ${candidate.name}`
        : `${candidate.name} · ${candidate.assignment_label}`;
}

export function titleCase(value: string): string {
    return value.length > 0
        ? `${value[0].toUpperCase()}${value.slice(1)}`
        : value;
}

export function replacementActionLabel(target?: ReassignmentTarget): string {
    if (target?.declined) {
        return 'Assign replacement';
    }

    if (target?.kind === 'asset') {
        return 'Replace equipment';
    }

    if (
        target?.kind === 'personnel' ||
        target?.type === 'crane_operator' ||
        target?.type === 'driver' ||
        target?.type === 'operator'
    ) {
        return 'Replace operator';
    }

    return 'Replace resource';
}

export function compatibleResourceLabel(target?: ReassignmentTarget): string {
    if (target?.kind === 'asset') {
        return (
            assetTypes.find((type) => type.value === target.type)?.label ??
            'Equipment'
        );
    }

    return (
        personnelTypes.find((type) => type.value === target?.type)?.label ??
        'Employees'
    );
}

export function replacementTitle(target?: ReassignmentTarget): string {
    if (target?.declined) {
        return `Replace ${target.name}`;
    }

    return `Replace ${
        target?.kind === 'asset'
            ? 'equipment'
            : target?.kind === 'personnel' ||
                target?.type === 'crane_operator' ||
                target?.type === 'driver' ||
                target?.type === 'operator'
              ? 'operator'
              : humanize(target?.type ?? 'resource')
    }`;
}
