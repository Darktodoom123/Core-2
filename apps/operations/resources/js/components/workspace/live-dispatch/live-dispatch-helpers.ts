import type {
    DispatchJobViewModel,
    DispatchPriorityValue,
    DispatchResourceUserViewModel,
} from '@/types/workspace';

export type ViewMode = 'list' | 'board' | 'conflicts';
export type BoardPeriod = 'day' | 'week' | 'month';
export type BoardCategory =
    'all' | 'cranes' | 'trucks' | 'equipment' | 'personnel';
export type ConflictTypeFilter =
    | 'all'
    | 'overlaps'
    | 'maintenance'
    | 'approvals'
    | 'responses'
    | 'unassigned'
    | 'advisories';

export const ATTENTION_FILTERS: ConflictTypeFilter[] = [
    'all',
    'overlaps',
    'maintenance',
    'approvals',
    'responses',
    'unassigned',
    'advisories',
];

const FIELD_USER_ROLES = new Set(['driver', 'crane_operator']);

export function isFieldUser(user: DispatchResourceUserViewModel): boolean {
    return user.role !== null && FIELD_USER_ROLES.has(user.role);
}

export interface DerivedConflict {
    id: string;
    type:
        | 'overlap'
        | 'maintenance'
        | 'approval'
        | 'response'
        | 'unassigned'
        | 'advisory';
    severity: 'danger' | 'warning' | 'info';
    title: string;
    description: string;
    actionRequired: string;
    jobId?: number;
    jobReference?: string;
    approvalId?: number;
    canDecide?: boolean;
    decisionBlocker?: string | null;
    jobTitle?: string;
    client?: string;
    source?: string;
    site?: string;
    priority?: string;
    priorityValue?: DispatchPriorityValue;
    missingResourceTypes?: string[];
    assignedResources?: string[];
    freshness?: string;
    scheduledAt?: string | null;
    scheduledEnd?: string | null;
}

export const conflictFilterLabels: Record<ConflictTypeFilter, string> = {
    all: 'All attention',
    overlaps: 'Overlaps',
    maintenance: 'Maintenance',
    approvals: 'Approvals',
    responses: 'Responses',
    unassigned: 'Unassigned',
    advisories: 'Advisories',
};

export function conflictFilterForType(
    type: DerivedConflict['type'],
): Exclude<ConflictTypeFilter, 'all'> {
    if (type === 'overlap') {
        return 'overlaps';
    }

    if (type === 'maintenance') {
        return 'maintenance';
    }

    if (type === 'approval') {
        return 'approvals';
    }

    if (type === 'response') {
        return 'responses';
    }

    if (type === 'advisory') {
        return 'advisories';
    }

    return 'unassigned';
}

export function conflictSeverityLabel(
    severity: DerivedConflict['severity'],
): string {
    if (severity === 'danger') {
        return 'Blocking';
    }

    if (severity === 'warning') {
        return 'Review';
    }

    return 'Action needed';
}

const severityRank: Record<DerivedConflict['severity'], number> = {
    danger: 0,
    warning: 1,
    info: 2,
};

const priorityRank: Record<string, number> = {
    emergency: 0,
    priority: 1,
    routine: 2,
};

function scheduledTime(value: string | null | undefined): number {
    if (!value) {
        return Number.MAX_SAFE_INTEGER;
    }

    const timestamp = Date.parse(value);

    return Number.isNaN(timestamp) ? Number.MAX_SAFE_INTEGER : timestamp;
}

function attentionSortKey(conflict: DerivedConflict) {
    return [
        severityRank[conflict.severity],
        scheduledTime(conflict.scheduledAt),
        priorityRank[conflict.priorityValue ?? ''] ?? 3,
        conflict.id,
    ] as const;
}

export function compareAttention(
    a: DerivedConflict,
    b: DerivedConflict,
): number {
    const aKey = attentionSortKey(a);
    const bKey = attentionSortKey(b);

    for (let index = 0; index < aKey.length; index += 1) {
        if (aKey[index] < bKey[index]) {
            return -1;
        }

        if (aKey[index] > bKey[index]) {
            return 1;
        }
    }

    return 0;
}

export function unassignedSeverity(
    job: DispatchJobViewModel,
): DerivedConflict['severity'] {
    const start = scheduledTime(job.scheduled_start);
    const hoursUntilStart = (start - Date.now()) / 3_600_000;

    if (
        job.status.value === 'pending_approval' ||
        job.priority.value === 'emergency' ||
        hoursUntilStart <= 0
    ) {
        return 'danger';
    }

    if (job.priority.value === 'priority' || hoursUntilStart <= 24) {
        return 'warning';
    }

    return 'info';
}

export function attentionActionLabel(type: DerivedConflict['type']): string {
    if (type === 'overlap') {
        return 'Resolve schedule overlap';
    }

    if (type === 'maintenance') {
        return 'Replace asset';
    }

    if (type === 'approval') {
        return 'Open dispatch context';
    }

    if (type === 'response') {
        return 'Reassign resources';
    }

    if (type === 'advisory') {
        return 'Review recommendation';
    }

    return 'Assign resources';
}

export function getAssetStatusTone(
    statusValue: string,
    blockingWorkOrdersCount: number = 0,
): 'success' | 'warning' | 'error' | 'brand' | 'info' | 'neutral' {
    if (
        blockingWorkOrdersCount > 0 ||
        statusValue === 'unavailable' ||
        statusValue === 'out_of_service'
    ) {
        return 'error';
    }

    if (statusValue === 'available' || statusValue === 'ready_for_service') {
        return 'success';
    }

    if (statusValue === 'assigned' || statusValue === 'in_transit') {
        return 'brand';
    }

    if (statusValue === 'working' || statusValue === 'on_site') {
        return 'info';
    }

    if (
        statusValue === 'under_maintenance' ||
        statusValue === 'under_inspection' ||
        statusValue === 'awaiting_parts' ||
        statusValue === 'maintenance'
    ) {
        return 'warning';
    }

    return 'neutral';
}

export function assignmentWorkspaceUrl(jobId: number, returnTo: string) {
    const query = new URLSearchParams({ return_to: returnTo }).toString();

    return `/operations/dispatch-jobs/${jobId}?${query}`;
}
