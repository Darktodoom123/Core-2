import type { DutyStatusOptionConfig, TimelineDayHistory } from './hos-types';

/** DOLE-OSHC operating limit on operating + driving time per shift. */
export const DOLE_WARNING_HOURS = 9;
export const DOLE_CAP_HOURS = 10;

/** Shown beside the certify checkbox and stored as the shift's certification statement. */
export const HOS_CERTIFICATION_STATEMENT =
    'I confirm these hours are correct for this shift.';

export const DUTY_STATUS_OPTIONS: DutyStatusOptionConfig[] = [
    {
        status: 'operating',
        badge: 'OPR',
        title: 'Operating',
        subtitle: 'Lifting, rigging, crane work',
        iconName: 'crane',
        accentToken: 'dutyOnDuty',
    },
    {
        status: 'driving',
        badge: 'DRV',
        title: 'Driving',
        subtitle: 'Moving the crane, carrier or escort',
        iconName: 'truck',
        accentToken: 'dutyDriving',
    },
    {
        status: 'standby',
        badge: 'SBY',
        title: 'Standby',
        subtitle: 'Waiting on client, concrete, permits or weather',
        iconName: 'clock',
        accentToken: 'dutyStandby',
    },
    {
        status: 'on_break',
        badge: 'BRK',
        title: 'Break',
        subtitle: 'Meal or rest',
        iconName: 'cup',
        accentToken: 'successEmerald',
    },
    {
        status: 'off_duty',
        badge: 'OFF',
        title: 'Off duty',
        subtitle: 'End your shift and clock out',
        iconName: 'power',
        accentToken: 'textSecondary',
    },
];

export const EMPTY_TIMELINE_DAY: TimelineDayHistory = {
    id: 'empty',
    dayLabel: 'No accepted history',
    dateFormatted: 'No server-accepted duty history is available',
    shortDate: 'No history',
    isToday: true,
    driveHoursFormatted: '0h 00m',
    onDutyHoursFormatted: '0h 00m',
    offDutyHoursFormatted: '0h 00m',
    totalShiftFormatted: '0h 00m',
    certificationStatus: 'restart',
    certifiedByText: 'Accepted duty events will appear after synchronization',
    segments: { off: [], brk: [], drv: [], on: [] },
    events: [],
};

export function formatAuditTimestamp(
    raw: string | null | undefined,
): string | null {
    if (!raw) {
        return null;
    }

    const date = new Date(raw);

    if (Number.isNaN(date.getTime())) {
        return raw;
    }

    return date.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export const formatHoursMinutes = (hoursFloat: number | null): string => {
    if (hoursFloat === null || !Number.isFinite(hoursFloat)) {
        return 'Unavailable';
    }

    const totalMinutes = Math.round(hoursFloat * 60);
    const hrs = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;

    return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
};
