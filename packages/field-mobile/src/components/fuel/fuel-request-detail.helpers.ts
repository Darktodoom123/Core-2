import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../theme/tokens';
import { fuelSourceShortLabels } from '../../types/fuel';
import type { FuelStatus, MobileFuelRequest } from '../../types/fuel';
import type { IconName } from '../common/Icon';

interface StatusVisual {
    icon: IconName;
    bg: string;
    border: string;
    iconColor: string;
    text: string;
}

export type PillStatus =
    FuelStatus | 'queued' | 'queued_attention' | 'queued_failed';

/**
 * Role colors for a fuel request. Waiting on the office is neutral, approved
 * is informational cobalt, ready and recorded are green, rejected is red. No
 * status is drawn in brand gold, which is reserved for actions.
 */
export function statusVisual(
    status: PillStatus,
    theme: ThemeColors,
): StatusVisual {
    const info = {
        bg: theme.actionCobaltLight,
        border: theme.actionCobalt,
        iconColor: theme.actionCobalt,
        text: theme.textPrimary,
    };
    const success = {
        bg: theme.successEmeraldLight,
        border: theme.successEmerald,
        iconColor: theme.successEmeraldText,
        text: theme.successEmeraldText,
    };
    const neutral = {
        bg: theme.surfaceHighlight,
        border: theme.borderStrong,
        iconColor: theme.textSecondary,
        text: theme.textSecondary,
    };

    switch (status) {
        case 'verified':
            return { ...success, icon: 'fuel' };
        case 'logged':
            return { ...success, icon: 'check-circle' };
        case 'approved':
            return { ...info, icon: 'check' };
        case 'queued':
            return { ...info, icon: 'sync' };
        case 'queued_attention':
            return {
                bg: theme.warningOrangeLight,
                border: theme.warningOrange,
                iconColor: theme.warningOrangeText,
                text: theme.warningOrangeText,
                icon: 'alert',
            };
        case 'rejected':
        case 'cancelled':
        case 'queued_failed':
            return {
                bg: theme.hazardRedLight,
                border: theme.hazardRed,
                iconColor: theme.hazardRedText,
                text: theme.hazardRedText,
                icon: 'alert-circle',
            };
        case 'withdrawn':
            return { ...neutral, icon: 'close' };
        default:
            return { ...neutral, icon: 'clock' };
    }
}

export const QUEUED_LABELS: Record<string, string> = {
    queued: 'Waiting to sync',
    queued_attention: 'Needs attention',
    queued_failed: 'Not accepted',
};

export const TIMELINE: {
    key: string;
    label: string;
    at: (r: MobileFuelRequest) => string | null | undefined;
}[] = [
    { key: 'submitted', label: 'Submitted', at: (r) => r.created_at },
    { key: 'approved', label: 'Approved by office', at: (r) => r.approved_at },
    { key: 'verified', label: 'Ready to refuel', at: (r) => r.verified_at },
    {
        key: 'logged',
        label: 'Refuel logged',
        at: (r) => r.logs[0]?.recorded_at ?? null,
    },
];

export function formatPeso(value: string | null): string {
    return `PHP ${Number(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

export function verifiedAuthorizationSummary(
    request: MobileFuelRequest,
): string | null {
    const sourceShort =
        request.fuel_source_short_label ??
        (request.fuel_source
            ? fuelSourceShortLabels[request.fuel_source]
            : null);

    if (request.authorized_station_name && request.po_number) {
        return `${request.authorized_station_name} · ${request.po_number}`;
    }

    if (sourceShort && request.authorized_station_name) {
        return `${sourceShort} · ${request.authorized_station_name}`;
    }

    if (request.po_number) {
        return request.po_number;
    }

    if (request.authorized_station_name) {
        return request.authorized_station_name;
    }

    return sourceShort;
}

export const listStyles = StyleSheet.create({
    row: {
        alignItems: 'flex-start',
        flexDirection: 'row',
        gap: 16,
        minHeight: 72,
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    icon: {
        alignItems: 'center',
        borderRadius: 20,
        height: 40,
        justifyContent: 'center',
        width: 40,
    },
    body: {
        flex: 1,
        gap: 4,
    },
    title: {
        fontSize: 16,
        fontWeight: '500',
    },
    detail: {
        fontSize: 14,
        lineHeight: 19,
    },
    reissueNote: {
        fontSize: 12,
        fontWeight: '600',
        lineHeight: 17,
    },
    chips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 4,
    },
});
