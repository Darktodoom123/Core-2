import type { OutboxCommand } from '../types/index';
import type { OutboxItemDisplay } from './outboxProjection.types';
import { formatCoordinates, getCachedPlaceLabel } from './placeNames';

function retryWaitLabel(seconds: number): string {
    return seconds < 60 ? `${seconds}s` : `${Math.ceil(seconds / 60)} min`;
}

/**
 * One plain sentence or two on where the background pings stand: sending,
 * waiting for signal, waiting to retry (and why), or refused by the server.
 */
export function describeTelemetry(
    items: readonly OutboxItemDisplay[],
    isOnline: boolean | null,
): string {
    if (items.some((item) => item.state === 'syncing')) {
        return 'Sending now.';
    }

    const isRefused = (item: OutboxItemDisplay): boolean =>
        item.state === 'conflict' ||
        (item.state === 'failed' && !item.retryable);
    const refused = items.filter(isRefused).length;
    const pending = items.filter((item) => !isRefused(item));
    const sentences: string[] = [];

    if (pending.length > 0) {
        const retrying = pending
            .filter((item) => (item.nextRetryDelaySeconds ?? 0) > 0)
            .sort(
                (a, b) =>
                    (a.nextRetryDelaySeconds ?? 0) -
                    (b.nextRetryDelaySeconds ?? 0),
            )[0];

        if (isOnline === false) {
            sentences.push(
                'Waiting for signal. Sends on its own once the phone is online.',
            );
        } else if (retrying) {
            const wait = retryWaitLabel(retrying.nextRetryDelaySeconds ?? 0);

            sentences.push(
                retrying.rawError?.code === 'RATE_LIMITED'
                    ? `The server asked the phone to slow down. Retrying in ${wait}.`
                    : `The server could not be reached. Retrying in ${wait}.`,
            );
        } else {
            sentences.push('Ready to send. Goes out on the next sync.');
        }
    }

    if (refused > 0) {
        sentences.push(
            `${refused} ping${refused === 1 ? '' : 's'} refused by the server.`,
        );
    }

    return sentences.join(' ');
}

export function formatTimeShort(isoDateString?: string | null): string {
    if (!isoDateString) {
        return '';
    }

    const date = new Date(isoDateString);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    try {
        return date.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return '';
    }
}

export function formatDateTimeShort(isoDateString?: string | null): string {
    if (!isoDateString) {
        return '';
    }

    const date = new Date(isoDateString);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    try {
        const time = date.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
        });
        const monthDay = date.toLocaleDateString([], {
            month: 'short',
            day: 'numeric',
        });

        return `${monthDay}, ${time}`;
    } catch {
        return '';
    }
}

export function getHumanReadableActionType(cmd: OutboxCommand): {
    title: string;
    reference: string;
    subtitle: string;
    attachmentCount: number;
    isEmergency: boolean;
    isTelemetry: boolean;
} {
    const payload = cmd.payload || {};
    let title = 'Field Action';
    let reference = '';
    let subtitle = '';
    let attachmentCount = 0;
    let isEmergency = cmd.priority === 'emergency';
    let isTelemetry = false;

    switch (cmd.type) {
        case 'activate_sos': {
            isEmergency = true;
            const category =
                typeof payload.category === 'string'
                    ? payload.category.replaceAll('_', ' ')
                    : 'Distress Signal';
            title = 'Emergency SOS Alert';
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'Immediate Danger';
            subtitle = `Category: ${category}`;
            break;
        }

        case 'issue_work_stoppage': {
            isEmergency = true;
            title = 'Stop-Work Order';
            reference =
                typeof payload.project_site === 'string'
                    ? payload.project_site
                    : 'Work site';
            subtitle = 'Work remains stopped until a manager lifts the order';
            break;
        }

        case 'report_safety_hazard': {
            title = 'Safety Hazard Report';
            reference =
                typeof payload.project_site === 'string'
                    ? payload.project_site
                    : 'Work site';
            subtitle =
                typeof payload.severity === 'string'
                    ? `${payload.severity} hazard`
                    : 'Hazard or near-miss';
            break;
        }

        case 'submit_dvir': {
            const inspType =
                payload.inspection_type === 'post_trip'
                    ? 'Post-Trip'
                    : 'Pre-Trip';
            const assetCode =
                typeof payload.asset_code === 'string'
                    ? payload.asset_code
                    : cmd.jobId
                      ? `Job #${cmd.jobId}`
                      : 'Vehicle';
            title = `${inspType} DVIR Inspection`;
            reference = `Asset ${assetCode}`;
            subtitle = payload.has_defects
                ? 'Defects reported · Safety lockout'
                : 'Walkaround checklist cleared';

            if (Array.isArray(payload.photos)) {
                attachmentCount = payload.photos.length;
            }

            break;
        }

        case 'submit_equipment_inspection': {
            const inspType =
                typeof payload.type === 'string'
                    ? payload.type.replaceAll('_', ' ')
                    : 'Safety & Mechanical';
            const assetId = payload.operational_asset_id ?? cmd.jobId;
            title = 'Equipment Inspection';
            reference = assetId ? `Asset #${assetId}` : 'Heavy Equipment';
            subtitle = `Type: ${inspType}`;

            if (Array.isArray(payload.photos)) {
                attachmentCount = payload.photos.length;
            } else if (Array.isArray(payload.attachments)) {
                attachmentCount = payload.attachments.length;
            }

            break;
        }

        case 'submit_maintenance_work_order': {
            const assetId = payload.operational_asset_id ?? cmd.jobId;
            const defect =
                typeof payload.defect === 'string'
                    ? payload.defect
                    : 'Mechanical fault';
            title = 'Maintenance Work Order';
            reference = assetId ? `Asset #${assetId}` : 'Work Order';
            subtitle = defect.length > 36 ? `${defect.slice(0, 36)}…` : defect;

            if (Array.isArray(payload.attachments)) {
                attachmentCount = payload.attachments.length;
            }

            break;
        }

        case 'release_maintenance_work_order': {
            title = 'Maintenance Work Order Release';
            reference = payload.maintenance_work_order_id
                ? `WO #${payload.maintenance_work_order_id}`
                : 'Quarantined Action';
            subtitle = 'Offline release permanently disallowed';
            break;
        }

        case 'submit_rental_handover': {
            const hType =
                payload.handover_type === 'return'
                    ? 'Return Check-in'
                    : 'Checkout Delivery';
            const resId = payload.reservation_id ?? cmd.jobId;
            title = `Rental Handover (${hType})`;
            reference = resId ? `Reservation REN-${resId}` : 'Rental Asset';
            subtitle =
                typeof payload.signee_name === 'string'
                    ? `Signed by: ${payload.signee_name}`
                    : 'Equipment custody verification';

            if (Array.isArray(payload.photos)) {
                attachmentCount = payload.photos.length;
            }

            break;
        }

        case 'report_delay': {
            const stage =
                typeof payload.delay_stage === 'string'
                    ? payload.delay_stage.replaceAll('_', ' ')
                    : 'Execution';
            const reason =
                typeof payload.reason === 'string'
                    ? payload.reason.replaceAll('_', ' ')
                    : 'Site delay';
            title = 'Delay Report';
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'Field Dispatch';
            subtitle = `${stage} — ${reason}`;
            break;
        }

        case 'submit_job_report': {
            title = 'Daily Job Report';
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'Dispatch';
            const summary =
                typeof payload.work_summary === 'string'
                    ? payload.work_summary
                    : 'Work completed';
            subtitle =
                summary.length > 36 ? `${summary.slice(0, 36)}…` : summary;
            break;
        }

        case 'submit_fuel_request': {
            title = 'Fuel Request';
            reference = 'Fuel Management';
            const quantity = payload.quantity_litres;
            subtitle =
                typeof quantity === 'number' || typeof quantity === 'string'
                    ? `${quantity} L requested`
                    : 'Fuel request for office approval';
            break;
        }

        case 'withdraw_fuel_request': {
            title = 'Withdraw Fuel Request';
            const requestId = payload.fuel_request_id;
            reference = requestId ? `Request #${requestId}` : 'Fuel Management';
            subtitle =
                typeof payload.reason === 'string' && payload.reason !== ''
                    ? payload.reason
                    : 'Cancel before office decision';
            break;
        }

        case 'link_unit': {
            title = 'Link Unit';
            reference =
                typeof payload.asset_code === 'string'
                    ? `Unit ${payload.asset_code}`
                    : 'Unit';
            subtitle = 'On site, start of work';
            break;
        }

        case 'release_unit': {
            title = 'Release Unit';
            reference =
                typeof payload.asset_code === 'string'
                    ? `Unit ${payload.asset_code}`
                    : 'Unit';
            subtitle = 'Unit released, tracking off';
            break;
        }

        case 'record_fuel_log': {
            title = 'Fuel Log';
            const requestId = payload.fuel_request_id;
            reference = requestId ? `Request #${requestId}` : 'Fuel Management';
            const details =
                typeof payload.details === 'object' && payload.details !== null
                    ? (payload.details as Record<string, unknown>)
                    : {};
            const quantity = details.quantity_litres;
            subtitle =
                typeof quantity === 'number' || typeof quantity === 'string'
                    ? `${quantity} L recorded`
                    : 'Refueling record';
            attachmentCount = payload.receipt ? 1 : 0;
            break;
        }

        case 'transition_status': {
            const targetStatus =
                typeof payload.status === 'string'
                    ? payload.status.replaceAll('_', ' ')
                    : 'Updated';
            title = 'Status update';
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'Dispatch Job';
            subtitle = `Progressing to: ${targetStatus}`;
            break;
        }

        case 'respond_assignment': {
            const response =
                payload.response === 'accepted' ? 'Accepted' : 'Declined';
            title = `Dispatch Response (${response})`;
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'Assignment';
            subtitle =
                typeof payload.reason === 'string' && payload.reason
                    ? `Reason: ${payload.reason}`
                    : `Operator ${response.toLowerCase()} assignment`;
            break;
        }

        case 'share_location': {
            isTelemetry = true;
            title = 'Location Sharing Ping';
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'GPS Telemetry';

            if (
                typeof payload.latitude === 'number' &&
                typeof payload.longitude === 'number'
            ) {
                const address = getCachedPlaceLabel(
                    payload.latitude,
                    payload.longitude,
                );
                const coordinates = formatCoordinates(
                    payload.latitude,
                    payload.longitude,
                );

                // Nearest address when known; coordinates always shown too.
                subtitle = address
                    ? `${address} · ${coordinates}`
                    : `GPS position ${coordinates}`;
            } else {
                subtitle = 'Background GPS broadcast';
            }

            break;
        }

        case 'start_hos_shift': {
            title = 'Start shift';
            reference = 'Hours of Service';
            subtitle = 'Shift start and first duty status';
            break;
        }

        case 'change_hos_duty_status': {
            const duty =
                typeof payload.duty_status === 'string'
                    ? payload.duty_status
                          .split('_')
                          .map(
                              (word) =>
                                  word.charAt(0).toUpperCase() + word.slice(1),
                          )
                          .join(' ')
                    : 'New status';
            title = 'Duty status change';
            reference = 'Hours of Service';
            subtitle = `To: ${duty}`;
            break;
        }

        case 'certify_hos_shift': {
            title = 'Shift certification';
            reference = 'Hours of Service';
            subtitle = 'Certified duty log and shift closure';
            break;
        }

        default: {
            // Never show a raw command type to the operator.
            title = 'Saved action';
            reference = cmd.jobId ? `Job #${cmd.jobId}` : 'Saved on this phone';
            subtitle = 'Details are not available on this app version';
            break;
        }
    }

    return {
        title,
        reference,
        subtitle,
        attachmentCount,
        isEmergency,
        isTelemetry,
    };
}

const NON_RETRYABLE_ERROR_CODES = new Set([
    'MALFORMED_COMMAND',
    'LEGACY_RELEASE_DISALLOWED',
    'AUTHORIZATION_DENIED',
    'VALIDATION_FAILED',
    'UNPROCESSABLE_ENTITY',
    'UNKNOWN_COMMAND_TYPE',
    'MISSING_ATTACHMENTS',
    'SOS_EXPIRED',
    'SOS_DISABLED',
    'RETIRED_SAFETY_COMMAND',
    'QUARANTINED',
    'AUTH_BLOCKED',
]);

const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404, 405, 422]);

/**
 * Shared eligibility guard for retrying a command. Used by both
 * CommandOutboxManager (retryCommand / retryAllEligible) and UI projection.
 */
export function isCommandRetryable(
    command: OutboxCommand,
    options?: { allowAuthRequired?: boolean },
): boolean {
    if (command.type === 'release_maintenance_work_order') {
        return false;
    }

    const code = command.error?.code;

    if (code && NON_RETRYABLE_ERROR_CODES.has(code)) {
        return false;
    }

    if (!options?.allowAuthRequired && code === 'AUTHENTICATION_REQUIRED') {
        return false;
    }

    if (
        command.state === 'unresolved' &&
        Boolean(command.error?.missingAttachmentUri)
    ) {
        return false;
    }

    const isAllowedAuthRequiredRetry =
        Boolean(options?.allowAuthRequired) &&
        code === 'AUTHENTICATION_REQUIRED' &&
        command.error?.status === 401;

    if (
        typeof command.error?.status === 'number' &&
        NON_RETRYABLE_HTTP_STATUSES.has(command.error.status) &&
        !isAllowedAuthRequiredRetry
    ) {
        return false;
    }

    if (
        command.state === 'completed' ||
        command.state === 'conflict' ||
        command.state === 'syncing' ||
        command.state === 'expired'
    ) {
        return false;
    }

    if (command.state === 'failed' && command.error?.retryable !== true) {
        return false;
    }

    return true;
}

export function hasPermanentServerRejection(command: OutboxCommand): boolean {
    if (command.state !== 'failed' || command.error?.retryable === true) {
        return false;
    }

    if (
        command.error?.code === 'AUTHENTICATION_REQUIRED' ||
        command.error?.code === 'AUTH_BLOCKED' ||
        command.error?.code === 'MISSING_ATTACHMENTS'
    ) {
        return false;
    }

    if (
        [
            'LEGACY_RELEASE_DISALLOWED',
            'RETIRED_SAFETY_COMMAND',
            'SOS_DISABLED',
            'SOS_EXPIRED',
            'AUTHORIZATION_DENIED',
            'VALIDATION_FAILED',
            'UNPROCESSABLE_ENTITY',
            'MALFORMED_COMMAND',
            'UNKNOWN_COMMAND_TYPE',
            'QUARANTINED',
        ].includes(command.error?.code ?? '')
    ) {
        return true;
    }

    return (
        typeof command.error?.status === 'number' &&
        [400, 403, 404, 405, 422].includes(command.error.status)
    );
}

export function isUnretryableConflict(command: OutboxCommand): boolean {
    if (command.state !== 'conflict') {
        return false;
    }

    const serverStatus = command.error?.serverSnapshot?.status?.value;

    if (serverStatus === 'cancelled' || serverStatus === 'completed') {
        return true;
    }

    const canRetryWithVersion =
        typeof command.error?.currentVersion === 'number' &&
        command.error.currentVersion > (command.expectedVersion ?? 0);

    return !canRetryWithVersion;
}
