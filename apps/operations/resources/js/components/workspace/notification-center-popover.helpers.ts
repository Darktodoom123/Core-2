import {
    AlertTriangle,
    Bell,
    CalendarClock,
    CheckCircle2,
    ClipboardList,
    FileClock,
    FileX,
    Fuel,
    ShieldAlert,
    UserCheck,
    Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
    NotificationViewModel,
    WorkspaceSection,
} from '@/types/workspace';

export type NotificationCategory =
    'all' | 'dispatch' | 'safety' | 'fuel' | 'system';
export type NotificationFilter = 'all' | 'unread';
export type NotificationTone = 'info' | 'warning' | 'success' | 'critical';

export type NotificationPresentation = {
    title: string;
    message: string;
    tone: NotificationTone;
    category: 'dispatch' | 'safety' | 'fuel' | 'system';
    Icon: LucideIcon;
};

export const toneClasses: Record<NotificationTone, string> = {
    info: 'bg-info-soft text-info-strong',
    warning: 'bg-warning-soft text-warning-strong',
    success: 'bg-success-soft text-success-strong',
    critical: 'bg-danger-soft text-danger',
};

/** The daily alerts about a unit's maintenance and permit dates. */
const FLEET_DUE_EVENTS: Record<
    string,
    Pick<NotificationPresentation, 'title' | 'tone' | 'Icon'>
> = {
    'maintenance.pm_due_soon': {
        title: 'Maintenance due soon',
        tone: 'warning',
        Icon: CalendarClock,
    },
    'maintenance.pm_overdue': {
        title: 'Maintenance overdue',
        tone: 'critical',
        Icon: Wrench,
    },
    'maintenance.permit_expiring': {
        title: 'Permit expires soon',
        tone: 'warning',
        Icon: FileClock,
    },
    'maintenance.permit_expired': {
        title: 'Permit expired',
        tone: 'critical',
        Icon: FileX,
    },
};

export function categorizeNotification(
    notification: NotificationViewModel,
): 'dispatch' | 'safety' | 'fuel' | 'system' {
    const rawCategory = stringValue(notification.data.category);

    if (
        rawCategory === 'dispatch' ||
        rawCategory === 'safety' ||
        rawCategory === 'fuel' ||
        rawCategory === 'system'
    ) {
        return rawCategory;
    }

    const event =
        stringValue(notification.data.event) ?? notification.type ?? '';

    if (
        event.startsWith('dispatch.') ||
        event.startsWith('assignment.') ||
        event.startsWith('schedule.')
    ) {
        return 'dispatch';
    }

    if (
        event.startsWith('sos.') ||
        event.startsWith('safety.') ||
        event.startsWith('inspection.') ||
        event.startsWith('maintenance.') ||
        event.startsWith('incident.')
    ) {
        return 'safety';
    }

    if (event.startsWith('fuel.')) {
        return 'fuel';
    }

    return 'system';
}

/** Opens a section, optionally with the URL params that select one record. */
export type NotificationNavigate = (
    section: WorkspaceSection,
    options?: { params?: Record<string, string> },
) => void;

export interface NotificationTarget {
    section: WorkspaceSection;
    params?: Record<string, string>;
}

function positiveIdParam(value: unknown): string | null {
    const id = Number(value);

    return Number.isInteger(id) && id > 0 ? String(id) : null;
}

/** The unit itself when the alert carries its id, otherwise a search for its code. */
function assetTarget(data: NotificationViewModel['data']): NotificationTarget {
    const id = positiveIdParam(data.operational_asset_id);
    const code = stringValue(data.asset_code);

    if (id !== null) {
        return { section: 'assets', params: { asset: id } };
    }

    return code === null
        ? { section: 'assets' }
        : { section: 'assets', params: { asset_search: code } };
}

/** The section and record a notification opens: the job, fuel request, SOS incident or asset it names. */
export function notificationTarget(
    notification: NotificationViewModel,
    allowedSections?: ReadonlyArray<WorkspaceSection>,
): NotificationTarget | null {
    const section = notificationDestination(notification, allowedSections);

    if (section === null) {
        return null;
    }

    const data = notification.data;
    const withParam = (name: string, value: string | null) =>
        value === null ? { section } : { section, params: { [name]: value } };

    switch (section) {
        case 'sos':
            return withParam(
                'sos_incident',
                stringValue(data.incident_id) ??
                    positiveIdParam(data.incident_id),
            );
        case 'dispatch':
            return withParam(
                'dispatch_job',
                positiveIdParam(
                    notification.dispatch_job?.id ?? data.dispatch_job_id,
                ),
            );
        case 'fuel':
            return withParam(
                'fuel_request',
                positiveIdParam(data.fuel_request_id),
            );
        case 'assets':
            return assetTarget(data);
        case 'reports': {
            // Only hours-of-service alerts open Reports.
            const operatorId = positiveIdParam(data.operator_id);

            return {
                section,
                params: {
                    report: 'hours',
                    ...(operatorId ? { operator_id: operatorId } : {}),
                },
            };
        }
        default:
            return { section };
    }
}

export function notificationDestination(
    notification: NotificationViewModel,
    allowedSections?: ReadonlyArray<WorkspaceSection>,
): WorkspaceSection | null {
    const canOpen = (section: WorkspaceSection) =>
        allowedSections === undefined || allowedSections.includes(section);
    const category = categorizeNotification(notification);
    const event =
        stringValue(notification.data.event) ?? notification.type ?? '';

    if (
        event === 'sos.incident' ||
        event.startsWith('sos.') ||
        event.startsWith('safety.sos_') ||
        event.startsWith('safety.sos.')
    ) {
        return canOpen('sos') ? 'sos' : null;
    }

    if (event.startsWith('safety.hos')) {
        if (canOpen('reports')) {
            return 'reports';
        }

        if (
            (notification.dispatch_job ||
                positiveIdParam(notification.data.dispatch_job_id) !== null) &&
            canOpen('dispatch')
        ) {
            return 'dispatch';
        }

        if (
            stringValue(notification.data.asset_code) !== null &&
            canOpen('assets')
        ) {
            return 'assets';
        }

        return null;
    }

    if (notification.dispatch_job || category === 'dispatch') {
        return canOpen('dispatch') ? 'dispatch' : null;
    }

    if (category === 'fuel') {
        return canOpen('fuel') ? 'fuel' : null;
    }

    if (category === 'safety') {
        return canOpen('assets') ? 'assets' : null;
    }

    return null;
}

export function presentNotification(
    notification: NotificationViewModel,
): NotificationPresentation {
    const event =
        stringValue(notification.data.event) ?? notification.type ?? '';
    const reference = notification.dispatch_job?.reference ?? 'the dispatch';
    const message =
        stringValue(notification.data.message) ??
        stringValue(notification.data.reason) ??
        `There is an update for ${reference}.`;

    const category = categorizeNotification(notification);
    const fleetDue = FLEET_DUE_EVENTS[event];

    if (fleetDue) {
        return { ...fleetDue, message, category: 'safety' };
    }

    if (event === 'inspection.dvir_lockout') {
        return {
            title: 'Unit locked out by DVIR',
            message,
            tone: 'critical',
            category: 'safety',
            Icon: ShieldAlert,
        };
    }

    if (event === 'safety.hos_cap_reached') {
        return {
            title: '10-hour limit reached',
            message,
            tone: 'critical',
            category: 'safety',
            Icon: ShieldAlert,
        };
    }

    if (event === 'dispatch.assignment_declined') {
        return {
            title: 'Assignment declined',
            message,
            tone: 'warning',
            category: 'dispatch',
            Icon: AlertTriangle,
        };
    }

    if (event === 'dispatch.delayed') {
        return {
            title: 'Dispatch delayed',
            message,
            tone: 'warning',
            category: 'dispatch',
            Icon: AlertTriangle,
        };
    }

    if (event === 'dispatch.completed') {
        return {
            title: 'Dispatch completed',
            message,
            tone: 'success',
            category: 'dispatch',
            Icon: CheckCircle2,
        };
    }

    if (event === 'dispatch.assigned') {
        return {
            title: 'New Dispatch Assignment',
            message,
            tone: 'info',
            category: 'dispatch',
            Icon: ClipboardList,
        };
    }

    if (event === 'fuel.submitted') {
        const urgency = stringValue(notification.data.urgency);

        return {
            title:
                urgency === 'critical'
                    ? 'Critical fuel request'
                    : urgency === 'urgent'
                      ? 'Urgent fuel request'
                      : 'New fuel request',
            message,
            tone:
                urgency === 'critical'
                    ? 'critical'
                    : urgency === 'urgent'
                      ? 'warning'
                      : 'info',
            category: 'fuel',
            Icon: Fuel,
        };
    }

    if (category === 'fuel') {
        return {
            title: 'Fuel request update',
            message,
            tone: 'info',
            category: 'fuel',
            Icon: Fuel,
        };
    }

    if (category === 'safety') {
        return {
            title: 'Safety & Inspection Alert',
            message,
            tone:
                event.includes('fail') || event.includes('block')
                    ? 'critical'
                    : 'warning',
            category: 'safety',
            Icon: event.includes('maintenance') ? Wrench : ShieldAlert,
        };
    }

    if (event.includes('user') || event.includes('access')) {
        return {
            title: 'User & Access Event',
            message,
            tone: 'info',
            category: 'system',
            Icon: UserCheck,
        };
    }

    return {
        title: 'Operations update',
        message,
        tone: 'info',
        category,
        Icon: Bell,
    };
}

function stringValue(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function formatRelativeTime(value: string | null): string {
    if (!value) {
        return 'Time unavailable';
    }

    const timestamp = new Date(value).getTime();

    if (Number.isNaN(timestamp)) {
        return 'Time unavailable';
    }

    const elapsedSeconds = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 1000),
    );

    if (elapsedSeconds < 60) {
        return 'Just now';
    }

    if (elapsedSeconds < 3600) {
        return `${Math.floor(elapsedSeconds / 60)}m ago`;
    }

    if (elapsedSeconds < 86400) {
        return `${Math.floor(elapsedSeconds / 3600)}h ago`;
    }

    return new Date(timestamp).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year:
            new Date(timestamp).getFullYear() === new Date().getFullYear()
                ? undefined
                : 'numeric',
    });
}

export function exactTimestamp(value: string | null): string {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        return 'Exact time unavailable';
    }

    return new Date(value).toLocaleString();
}
