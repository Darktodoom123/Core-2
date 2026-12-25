import type {
    ShiftLogEvent,
    TimelineDayHistory,
    TimelineSegment,
} from '../screens/HosScreen';
import { placeLabel } from '../services/placeNames';
import type { PlaceName } from '../types/index';

type HistoryRow = Record<string, unknown>;

function historyString(row: HistoryRow, key: string): string | null {
    const value = row[key];

    return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function historyDate(row: HistoryRow): Date | null {
    const raw =
        historyString(row, 'occurred_at') ?? historyString(row, 'started_at');

    if (!raw) {
        return null;
    }

    const date = new Date(raw);

    return Number.isNaN(date.getTime()) ? null : date;
}

function historyDuration(row: HistoryRow): number {
    const raw = row.duration_minutes;

    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return Math.max(0, raw);
    }

    const start = historyDate(row);

    if (!start) {
        return 0;
    }

    const endRaw = historyString(row, 'ended_at');
    const end = endRaw ? new Date(endRaw) : new Date();

    if (Number.isNaN(end.getTime())) {
        return 0;
    }

    return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60000));
}

function historyDateKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatHistoryTime(raw: string | null, fallback = 'Current'): string {
    if (!raw) {
        return fallback;
    }

    const date = new Date(raw);

    if (Number.isNaN(date.getTime())) {
        return fallback;
    }

    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatHistoryDuration(minutes: number): string {
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export function mapHosCycleHistory(data: {
    shifts?: unknown[];
    logs?: unknown[];
}): TimelineDayHistory[] {
    const rows = (Array.isArray(data.logs) ? data.logs : []).filter(
        (row): row is HistoryRow => Boolean(row) && typeof row === 'object',
    );
    const shifts = (Array.isArray(data.shifts) ? data.shifts : []).filter(
        (row): row is HistoryRow => Boolean(row) && typeof row === 'object',
    );
    const grouped = new Map<
        string,
        { logs: HistoryRow[]; shifts: HistoryRow[] }
    >();

    for (const row of rows) {
        const date = historyDate(row);

        if (!date) {
            continue;
        }

        const key = historyDateKey(date);
        const group = grouped.get(key) ?? { logs: [], shifts: [] };
        group.logs.push(row);
        grouped.set(key, group);
    }

    for (const row of shifts) {
        const date = historyDate(row);

        if (!date) {
            continue;
        }

        const key = historyDateKey(date);
        const group = grouped.get(key) ?? { logs: [], shifts: [] };
        group.shifts.push(row);
        grouped.set(key, group);
    }

    const todayKey = historyDateKey(new Date());

    return [...grouped.entries()]
        .sort(([left], [right]) => right.localeCompare(left))
        .map(([key, group]) => {
            const parsedDate = new Date(`${key}T12:00:00`);
            const sortedLogs = [...group.logs].sort((left, right) => {
                const leftDate = historyDate(left)?.getTime() ?? 0;
                const rightDate = historyDate(right)?.getTime() ?? 0;

                return leftDate - rightDate;
            });
            const events: ShiftLogEvent[] = sortedLogs.map((row, rowIndex) => {
                const status =
                    historyString(row, 'new_duty_status') ??
                    historyString(row, 'duty_status') ??
                    'off_duty';
                const previous = historyString(
                    row,
                    'previous_duty_status_label',
                );
                const statusLabel =
                    historyString(row, 'new_duty_status_label') ??
                    historyString(row, 'duty_status_label') ??
                    status.replace('_', ' ');
                const observedAt = historyString(row, 'location_observed_at');
                const acceptedAt = historyString(row, 'accepted_at');
                const freshness = historyString(row, 'location_freshness');
                const serverPlace = (row as { place?: PlaceName | null }).place;
                // Nearest address from the server, else the name the device
                // stored when the status was logged.
                const locationName =
                    (serverPlace?.status === 'resolved'
                        ? placeLabel(serverPlace)
                        : null) ?? historyString(row, 'location_name');
                const location =
                    freshness === 'last_known'
                        ? locationName
                            ? `Last known: ${locationName}`
                            : 'Last known location'
                        : freshness === 'unavailable'
                          ? 'Location unavailable'
                          : (locationName ?? 'GPS position');
                const equipment = historyString(row, 'equipment_code');
                const duration = historyDuration(row);
                const details = `${previous ? `${previous} → ` : ''}${statusLabel}${equipment ? ` · ${equipment}` : ''}`;
                const observationLabel = observedAt
                    ? `Observed ${formatHistoryTime(observedAt)}`
                    : location;
                const acceptedLabel = acceptedAt
                    ? `Accepted ${formatHistoryTime(acceptedAt)}`
                    : 'Accepted by server';

                return {
                    id: String(row.id ?? `${key}-${rowIndex}`),
                    status: status as ShiftLogEvent['status'],
                    startTime: formatHistoryTime(
                        historyString(row, 'occurred_at') ??
                            historyString(row, 'started_at'),
                    ),
                    endTime: formatHistoryTime(historyString(row, 'ended_at')),
                    durationFormatted: formatHistoryDuration(duration),
                    details: `${details} · ${acceptedLabel}`,
                    location: `${location} · ${observationLabel}`,
                    occurrenceTime:
                        historyString(row, 'occurred_at') ??
                        historyString(row, 'started_at'),
                    acceptedTime: acceptedAt,
                    equipmentLabel: equipment,
                    locationStatus:
                        freshness === 'fresh'
                            ? 'fresh'
                            : freshness === 'last_known'
                              ? 'last_known'
                              : 'unavailable',
                    syncStatus: 'accepted',
                };
            });

            const segments: TimelineDayHistory['segments'] = {
                off: [],
                brk: [],
                drv: [],
                on: [],
            };

            for (const row of sortedLogs) {
                const start = historyDate(row);

                if (!start) {
                    continue;
                }

                const endRaw = historyString(row, 'ended_at');
                const end = endRaw ? new Date(endRaw) : new Date();
                const startMinutes = start.getHours() * 60 + start.getMinutes();
                const endMinutes = Math.max(
                    startMinutes + 1,
                    end.getTime() > start.getTime()
                        ? end.getHours() * 60 + end.getMinutes()
                        : startMinutes + historyDuration(row),
                );
                const segment: TimelineSegment = {
                    left: `${Math.min(100, (startMinutes / 1440) * 100)}%`,
                    width: `${Math.max(0.25, Math.min(100, ((endMinutes - startMinutes) / 1440) * 100))}%`,
                };
                const status =
                    historyString(row, 'new_duty_status') ??
                    historyString(row, 'duty_status');

                if (status === 'driving') {
                    segments.drv.push(segment);
                } else if (status === 'on_break') {
                    segments.brk.push(segment);
                } else if (status === 'off_duty') {
                    segments.off.push(segment);
                } else {
                    segments.on.push(segment);
                }
            }

            const driveMinutes = sortedLogs
                .filter(
                    (row) =>
                        historyString(row, 'new_duty_status') === 'driving' ||
                        historyString(row, 'duty_status') === 'driving',
                )
                .reduce((sum, row) => sum + historyDuration(row), 0);
            const onDutyMinutes = sortedLogs
                .filter((row) =>
                    ['operating', 'driving', 'standby'].includes(
                        historyString(row, 'new_duty_status') ??
                            historyString(row, 'duty_status') ??
                            '',
                    ),
                )
                .reduce((sum, row) => sum + historyDuration(row), 0);
            const totalMinutes = sortedLogs.reduce(
                (sum, row) => sum + historyDuration(row),
                0,
            );
            const certification = group.shifts.some(
                (row) => row.is_certified === true,
            )
                ? 'certified'
                : group.shifts.some(
                        (row) => historyString(row, 'status') === 'active',
                    )
                  ? 'active'
                  : 'restart';

            return {
                id: `server-${key}`,
                dayLabel:
                    key === todayKey
                        ? 'Today'
                        : parsedDate.toLocaleDateString([], {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                          }),
                dateFormatted: parsedDate.toLocaleDateString([], {
                    weekday: 'long',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                }),
                shortDate:
                    key === todayKey
                        ? 'Today'
                        : parsedDate.toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                          }),
                isToday: key === todayKey,
                driveHoursFormatted: formatHistoryDuration(driveMinutes),
                onDutyHoursFormatted: formatHistoryDuration(onDutyMinutes),
                offDutyHoursFormatted: formatHistoryDuration(
                    Math.max(0, 1440 - totalMinutes),
                ),
                totalShiftFormatted: formatHistoryDuration(totalMinutes),
                certificationStatus: certification,
                certifiedByText:
                    certification === 'certified'
                        ? 'Server-accepted and certified'
                        : certification === 'active'
                          ? 'Active shift in progress'
                          : 'No accepted duty interval',
                segments,
                events,
            };
        });
}
