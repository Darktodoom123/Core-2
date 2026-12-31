import type { DispatchPriorityValue } from '@/types/workspace';

export type BoardCategory =
    'all' | 'cranes' | 'trucks' | 'equipment' | 'personnel';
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
