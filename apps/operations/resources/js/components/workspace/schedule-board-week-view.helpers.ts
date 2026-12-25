import {
    dateFromLocalKey,
    isDateOnlyValue,
    localDateKey,
    parseScheduleDate,
} from '@/lib/date-utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';

export type ScheduleBoardWeekCategory =
    'all' | 'cranes' | 'trucks' | 'equipment' | 'personnel';

/**
 * The week board only needs the job relationship and a human-readable reason.
 * Richer conflict records from the parent remain structurally assignable.
 */
export interface ScheduleBoardConflict {
    jobId?: number;
    description: string;
}

export interface ScheduleBoardWeekViewProps {
    jobs: DispatchJobViewModel[];
    selectedDate: string;
    onSelectDate: (date: string) => void;
    onSelectJob: (jobId: number) => void;
    category: ScheduleBoardWeekCategory;
    conflictsOnly: boolean;
    derivedConflicts: readonly ScheduleBoardConflict[];
    assets?: AssetViewModel[];
    users?: DispatchResourceUserViewModel[];
}

export type ScheduleBoardResourceCategory =
    'cranes' | 'trucks' | 'equipment' | 'personnel';

interface NormalizedJobWindow {
    start: Date;
    end: Date;
    isDateOnly: boolean;
}

function normalizedJobWindow(
    job: Pick<DispatchJobViewModel, 'scheduled_start' | 'scheduled_end'>,
): NormalizedJobWindow | null {
    if (!job.scheduled_start || !job.scheduled_end) {
        return null;
    }

    const start = parseScheduleDate(job.scheduled_start);
    const end = parseScheduleDate(job.scheduled_end);

    if (!start || !end) {
        return null;
    }

    const isDateOnly =
        isDateOnlyValue(job.scheduled_start) &&
        isDateOnlyValue(job.scheduled_end);

    // Date-only records commonly represent all-day work. Treat an equal pair
    // as one local day while still rejecting reversed timestamp ranges.
    if (
        end <= start &&
        isDateOnly &&
        localDateKey(start) === localDateKey(end)
    ) {
        end.setDate(end.getDate() + 1);
    }

    if (end <= start) {
        return null;
    }

    return { start, end, isDateOnly };
}

export function jobOverlapsLocalDate(
    job: Pick<DispatchJobViewModel, 'scheduled_start' | 'scheduled_end'>,
    selectedDate: string,
): boolean {
    const window = normalizedJobWindow(job);
    const date = dateFromLocalKey(selectedDate);

    if (!window || !date) {
        return false;
    }

    const dayStart = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
    );
    const dayEnd = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + 1,
    );

    return window.start < dayEnd && window.end > dayStart;
}

export function classifyAsset(value: {
    code?: string | null;
    kind?: string | null;
    name?: string | null;
    subtype?: string | null;
    type?: string | null;
}): ScheduleBoardResourceCategory {
    const descriptor = [
        value.code,
        value.kind,
        value.name,
        value.subtype,
        value.type,
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

    if (descriptor.includes('crane')) {
        return 'cranes';
    }

    if (descriptor.includes('truck') || descriptor.includes('vehicle')) {
        return 'trucks';
    }

    return 'equipment';
}

export function jobMatchesCategory(
    job: DispatchJobViewModel,
    category: ScheduleBoardWeekCategory,
    assets: AssetViewModel[],
): boolean {
    if (category === 'all') {
        return true;
    }

    if (category === 'personnel' && job.personnel_assignments.length > 0) {
        return true;
    }

    if (category === 'personnel') {
        return false;
    }

    return job.asset_assignments.some((assignment) => {
        const asset = assets.find(
            (candidate) =>
                candidate.id === assignment.operational_asset_id ||
                candidate.code === assignment.code,
        );

        return (
            classifyAsset(asset ?? assignment) === category ||
            classifyAsset(assignment) === category
        );
    });
}

export function jobHasConflict(
    job: DispatchJobViewModel,
    conflicts: readonly ScheduleBoardConflict[],
): boolean {
    return conflicts.some(
        (conflict) =>
            conflict.jobId === job.id ||
            (Boolean(job.reference) &&
                conflict.description.includes(job.reference)),
    );
}

export function formatDateLabel(
    value: string,
    options: Intl.DateTimeFormatOptions,
) {
    const date = dateFromLocalKey(value) ?? new Date();

    return new Intl.DateTimeFormat(undefined, options).format(date);
}

export function formatWeekRange(week: string[]) {
    const start = dateFromLocalKey(week[0]);
    const end = dateFromLocalKey(week[week.length - 1]);

    if (!start || !end) {
        return 'Selected week';
    }

    const startLabel = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
    }).format(start);
    const endLabel = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    }).format(end);

    return `${startLabel} – ${endLabel}`;
}

export function formatJobTime(job: DispatchJobViewModel, dateKey: string) {
    const window = normalizedJobWindow(job);
    const date = dateFromLocalKey(dateKey);

    if (!window || !date) {
        return 'Schedule details unavailable';
    }

    if (window.isDateOnly) {
        return 'All day';
    }

    const dayStart = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
    );
    const dayEnd = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + 1,
    );
    const timeFormatter = new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
    });
    const startLabel =
        window.start <= dayStart
            ? 'Earlier'
            : timeFormatter.format(window.start);
    const endLabel =
        window.end >= dayEnd ? 'Later' : timeFormatter.format(window.end);

    return `${startLabel} – ${endLabel}`;
}

export function jobTone(job: DispatchJobViewModel, hasConflict: boolean) {
    if (hasConflict || job.priority.value === 'emergency') {
        return 'border-danger/60 bg-danger-soft text-danger-strong ring-1 ring-danger/20';
    }

    if (job.priority.value === 'priority') {
        return 'border-warning/60 bg-warning-soft text-warning-strong';
    }

    if (job.status.value === 'completed') {
        return 'border-success/30 bg-success-soft/30 text-ink';
    }

    if (
        ['working', 'active', 'en_route', 'dispatched'].includes(
            job.status.value,
        )
    ) {
        return 'border-info/40 bg-info-soft text-info-strong';
    }

    return 'border-line bg-surface text-ink hover:border-ink hover:bg-surface-subtle';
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

export interface WeekResourceRow {
    id: string;
    name: string;
    code: string;
    category: ScheduleBoardResourceCategory | 'unassigned';
    statusLabel: string;
    statusTone: 'success' | 'warning' | 'error' | 'brand' | 'info' | 'neutral';
    jobs: DispatchJobViewModel[];
    hasConflict: boolean;
}
