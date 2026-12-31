import { dateFromLocalKey, localDateKey } from '@/lib/date-utils';
import type { DispatchJobViewModel } from '@/types/workspace';

function startOfLocalWeek(value: string): Date {
    const date = dateFromLocalKey(value);
    const day = date.getDay();
    const offset = day === 0 ? -6 : 1 - day;
    date.setDate(date.getDate() + offset);

    return date;
}

export function formatBoardWeek(value: string): string {
    const start = startOfLocalWeek(value);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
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

export function formatBoardMonth(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
    }).format(dateFromLocalKey(value));
}

export function formatBoardDate(value: string): string {
    const label = new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    }).format(dateFromLocalKey(value));

    return value === localDateKey(new Date()) ? `Today · ${label}` : label;
}

const DEFAULT_BOARD_START_HOUR = 7;
const DEFAULT_BOARD_END_HOUR = 18; // 11 slots: 7 AM through 5 PM (covers up to 18:00)

interface BoardTimeWindow {
    startHour: number;
    endHour: number;
    totalSlots: number;
    hours: number[];
    isExpanded: boolean;
    label: string;
}

/** "07:00"; the end of the day reads "24:00". */
export function formatHourLabel(h: number): string {
    const normalized = h === 24 ? 24 : ((h % 24) + 24) % 24;

    return `${String(normalized).padStart(2, '0')}:00`;
}

export function calculateBoardTimeWindow(
    jobs: DispatchJobViewModel[],
    selectedDate: string,
    now: number = Date.now(),
): BoardTimeWindow {
    let earliestStart = DEFAULT_BOARD_START_HOUR;
    let latestEnd = DEFAULT_BOARD_END_HOUR;

    const date = dateFromLocalKey(selectedDate);
    const dayStart = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        0,
        0,
        0,
    );
    const dayEnd = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + 1,
        0,
        0,
        0,
    );

    for (const job of jobs) {
        if (!job.scheduled_start || !job.scheduled_end) {
            continue;
        }

        const start = new Date(job.scheduled_start);
        const end = new Date(job.scheduled_end);

        if (
            Number.isNaN(start.getTime()) ||
            Number.isNaN(end.getTime()) ||
            end <= start
        ) {
            continue;
        }

        // Check if job intersects the selected calendar day
        if (start < dayEnd && end > dayStart) {
            const visibleStart = new Date(
                Math.max(start.getTime(), dayStart.getTime()),
            );
            const visibleEnd = new Date(
                Math.min(end.getTime(), dayEnd.getTime()),
            );

            const startHour =
                visibleStart.getHours() + visibleStart.getMinutes() / 60;
            const endHour =
                visibleEnd.getTime() === dayEnd.getTime()
                    ? 24
                    : visibleEnd.getHours() + visibleEnd.getMinutes() / 60;

            const floorStart = Math.floor(startHour);
            const ceilEnd = Math.ceil(endHour);

            if (floorStart < earliestStart) {
                earliestStart = Math.max(0, floorStart);
            }

            if (ceilEnd > latestEnd) {
                latestEnd = Math.min(24, ceilEnd);
            }
        }
    }

    // Widened because of a dispatch, which the board says; today's board also
    // holds the current hour, which needs no explaining.
    const isExpanded =
        earliestStart < DEFAULT_BOARD_START_HOUR ||
        latestEnd > DEFAULT_BOARD_END_HOUR;
    const current = new Date(now);

    if (selectedDate === localDateKey(current)) {
        earliestStart = Math.min(earliestStart, current.getHours());
        latestEnd = Math.max(latestEnd, current.getHours() + 1);
    }

    const startHour = Math.max(
        0,
        Math.min(earliestStart, DEFAULT_BOARD_START_HOUR),
    );
    const endHour = Math.min(24, Math.max(latestEnd, DEFAULT_BOARD_END_HOUR));
    const totalSlots = Math.max(1, endHour - startHour);
    const hours = Array.from({ length: totalSlots }, (_, i) => startHour + i);
    const label = `${formatHourLabel(startHour)} – ${formatHourLabel(endHour)}`;

    return {
        startHour,
        endHour,
        totalSlots,
        hours,
        isExpanded,
        label,
    };
}

function localDayWindow(value: string) {
    const date = dateFromLocalKey(value);
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());

    return {
        start,
        end: new Date(
            start.getFullYear(),
            start.getMonth(),
            start.getDate() + 1,
        ),
        boardStart: new Date(
            start.getFullYear(),
            start.getMonth(),
            start.getDate(),
            DEFAULT_BOARD_START_HOUR,
        ),
        boardEnd: new Date(
            start.getFullYear(),
            start.getMonth(),
            start.getDate(),
            DEFAULT_BOARD_END_HOUR,
        ),
    };
}

export function jobOverlapsLocalDate(
    job: DispatchJobViewModel,
    selectedDate: string,
): boolean {
    if (!job.scheduled_start || !job.scheduled_end) {
        return false;
    }

    const start = new Date(job.scheduled_start);
    const end = new Date(job.scheduled_end);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return false;
    }

    const { start: dayStart, end: dayEnd } = localDayWindow(selectedDate);

    return start < dayEnd && end > dayStart;
}

export function calculateTimeSpan(
    startIso: string | null,
    endIso: string | null,
    selectedDate: string,
    boardStartHour: number = DEFAULT_BOARD_START_HOUR,
    boardEndHour: number = DEFAULT_BOARD_END_HOUR,
    totalSlots?: number,
) {
    if (!startIso || !endIso) {
        return null;
    }

    const start = new Date(startIso);
    const end = new Date(endIso);

    if (
        Number.isNaN(start.getTime()) ||
        Number.isNaN(end.getTime()) ||
        end <= start
    ) {
        return null;
    }

    const date = dateFromLocalKey(selectedDate);
    const boardStart = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        boardStartHour,
        0,
        0,
    );
    const boardEnd =
        boardEndHour === 24
            ? new Date(
                  date.getFullYear(),
                  date.getMonth(),
                  date.getDate() + 1,
                  0,
                  0,
                  0,
              )
            : new Date(
                  date.getFullYear(),
                  date.getMonth(),
                  date.getDate(),
                  boardEndHour,
                  0,
                  0,
              );

    const visibleStart = new Date(
        Math.max(start.getTime(), boardStart.getTime()),
    );
    const visibleEnd = new Date(Math.min(end.getTime(), boardEnd.getTime()));

    if (visibleEnd <= visibleStart) {
        return null;
    }

    const startHour = visibleStart.getHours() + visibleStart.getMinutes() / 60;
    const endHour =
        visibleEnd.getTime() === boardEnd.getTime() && boardEndHour === 24
            ? 24
            : visibleEnd.getHours() + visibleEnd.getMinutes() / 60;

    const slots = totalSlots ?? Math.max(1, boardEndHour - boardStartHour);

    let startCol = Math.max(1, Math.floor(startHour - boardStartHour) + 1);
    let endCol = Math.min(slots + 1, Math.ceil(endHour - boardStartHour) + 1);

    if (startCol > slots) {
        startCol = slots;
    }

    if (endCol <= startCol) {
        endCol = startCol + 1;
    }

    const colSpan = Math.max(1, endCol - startCol);

    return { startCol, colSpan };
}

export function isOverlapping(
    s1: string | null,
    e1: string | null,
    s2: string | null,
    e2: string | null,
): boolean {
    if (!s1 || !e1 || !s2 || !e2) {
        return false;
    }

    const start1 = new Date(s1).getTime();
    const end1 = new Date(e1).getTime();
    const start2 = new Date(s2).getTime();
    const end2 = new Date(e2).getTime();

    return start1 < end2 && start2 < end1;
}
