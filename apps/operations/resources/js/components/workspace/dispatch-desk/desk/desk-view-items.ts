import { CalendarDays, FileText, Inbox, Truck } from 'lucide-react';
import type { DispatchJobViewModel } from '@/types/workspace';
import {
    EXECUTION_STATUSES,
    HISTORY_STATUSES,
    PREPARATION_STATUSES,
} from '../dispatch-desk-helpers';
import type { DispatchDeskView } from '../types';

export const VIEW_ITEMS: Array<{
    value: DispatchDeskView;
    label: string;
    shortLabel: string;
    icon: typeof Inbox;
}> = [
    {
        value: 'incoming',
        label: 'Incoming',
        shortLabel: 'Incoming',
        icon: Inbox,
    },
    {
        value: 'schedule',
        label: 'Schedule',
        shortLabel: 'Schedule',
        icon: CalendarDays,
    },
    {
        value: 'in-progress',
        label: 'In progress',
        shortLabel: 'In progress',
        icon: Truck,
    },
    {
        value: 'history',
        label: 'History',
        shortLabel: 'History',
        icon: FileText,
    },
];

/** v3 M02 group heading: "Today · Tue 10 Nov", or the day itself. */
export function deskGroupLabel(date: string, today: string): string {
    const day = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(new Date(`${date}T00:00:00`));

    return date === today ? `Today · ${day}` : day;
}

export function matchesStatus(
    job: DispatchJobViewModel,
    view: DispatchDeskView,
): boolean {
    const status = job.status.value;

    if (view === 'incoming') {
        return false;
    }

    if (view === 'in-progress') {
        return EXECUTION_STATUSES.includes(
            status as (typeof EXECUTION_STATUSES)[number],
        );
    }

    if (view === 'history') {
        return HISTORY_STATUSES.includes(
            status as (typeof HISTORY_STATUSES)[number],
        );
    }

    return (
        PREPARATION_STATUSES.includes(
            status as (typeof PREPARATION_STATUSES)[number],
        ) ||
        EXECUTION_STATUSES.includes(
            status as (typeof EXECUTION_STATUSES)[number],
        )
    );
}

export function isUndatedPreparation(job: DispatchJobViewModel): boolean {
    return (
        PREPARATION_STATUSES.includes(
            job.status.value as (typeof PREPARATION_STATUSES)[number],
        ) &&
        job.scheduled_start === null &&
        job.scheduled_end === null
    );
}
