import { Pressable, Text, View } from 'react-native';
import type { QueuedFuelRequest } from '../../hooks/useFuelManagement';
import { useTheme } from '../../theme';
import { fuelStatusLabels } from '../../types/fuel';
import type { FuelStatus, MobileFuelRequest } from '../../types/fuel';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { formatFuelDate, isFuelPoExpired } from './fuel-authorization-card';
import { fuelStyles } from './fuel-controls';
import {
    QUEUED_LABELS,
    TIMELINE,
    listStyles,
    statusVisual,
    verifiedAuthorizationSummary,
} from './fuel-request-detail.helpers';
import type { PillStatus } from './fuel-request-detail.helpers';

export function FuelStatusPill({
    status,
    label,
}: {
    status: PillStatus;
    label?: string;
}) {
    const { theme } = useTheme();
    const visual = statusVisual(status, theme);
    const text =
        label ??
        QUEUED_LABELS[status] ??
        fuelStatusLabels[status as FuelStatus];

    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                alignSelf: 'flex-start',
                backgroundColor: visual.bg,
                borderColor: visual.border,
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
            }}
            testID={`fuel-status-${status}`}
        >
            <Icon name={visual.icon} size={14} color={visual.iconColor} />
            <Text
                style={{ color: visual.text, fontWeight: '700', fontSize: 13 }}
            >
                {text}
            </Text>
        </View>
    );
}

export function UrgencyPill({ urgency }: { urgency?: string }) {
    const { theme } = useTheme();

    if (!urgency || urgency === 'normal') {
        return null;
    }

    const critical = urgency === 'critical';
    const fg = critical ? theme.hazardRedText : theme.warningOrangeText;

    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                alignSelf: 'flex-start',
                backgroundColor: critical
                    ? theme.hazardRedLight
                    : theme.warningOrangeLight,
                borderColor: critical ? theme.hazardRed : theme.warningOrange,
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
            }}
        >
            <Icon name="alert" size={14} color={fg} />
            <Text style={{ color: fg, fontWeight: '700', fontSize: 13 }}>
                {critical ? 'Critical' : 'Urgent'}
            </Text>
        </View>
    );
}

export function FuelTimeline({ request }: { request: MobileFuelRequest }) {
    const { theme } = useTheme();
    const closed =
        request.status === 'rejected' || request.status === 'withdrawn';

    return (
        <View style={{ gap: 12 }} testID="fuel-request-timeline">
            {TIMELINE.map((step, index) => {
                const at =
                    closed &&
                    step.key === 'approved' &&
                    request.status === 'rejected'
                        ? null
                        : step.at(request);
                const done = Boolean(at);

                return (
                    <View
                        key={step.key}
                        style={{ flexDirection: 'row', gap: 12 }}
                        accessibilityLabel={`${step.label}: ${done ? formatFuelDate(at) : 'pending'}`}
                    >
                        <View style={{ alignItems: 'center', width: 22 }}>
                            <Icon
                                name={done ? 'check-circle' : 'clock'}
                                size={20}
                                color={
                                    done
                                        ? theme.successEmerald
                                        : theme.textSecondary
                                }
                            />
                            {index < TIMELINE.length - 1 && (
                                <View
                                    style={{
                                        width: 2,
                                        flex: 1,
                                        minHeight: 14,
                                        backgroundColor: done
                                            ? theme.successEmerald
                                            : theme.border,
                                    }}
                                />
                            )}
                        </View>
                        <View style={{ flex: 1, paddingBottom: 2 }}>
                            <Text
                                style={{
                                    color: done
                                        ? theme.textPrimary
                                        : theme.textSecondary,
                                    fontWeight: done ? '700' : '500',
                                    fontSize: 15,
                                }}
                            >
                                {step.label}
                            </Text>
                            {done && (
                                <Text
                                    style={{
                                        color: theme.textSecondary,
                                        fontSize: 13,
                                    }}
                                >
                                    {formatFuelDate(at)}
                                </Text>
                            )}
                        </View>
                    </View>
                );
            })}
        </View>
    );
}

/** A label/value row inside a detail card, divided from the row above it. */
export function DetailRow({
    icon,
    label,
    value,
    valueColor,
    first = false,
    stacked = false,
}: {
    icon: IconName;
    label: string;
    value: string;
    valueColor?: string;
    first?: boolean;
    stacked?: boolean;
}) {
    const { theme } = useTheme();

    return (
        <View
            accessible
            accessibilityLabel={`${label}: ${value}`}
            style={{
                flexDirection: stacked ? 'column' : 'row',
                alignItems: stacked ? 'stretch' : 'center',
                gap: stacked ? 4 : 12,
                paddingTop: first ? 0 : 10,
                borderTopWidth: first ? 0 : 1,
                borderTopColor: theme.border,
            }}
        >
            <View style={[fuelStyles.inlineRow, { flexShrink: 0 }]}>
                <Icon name={icon} size={16} color={theme.textSecondary} />
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                    {label}
                </Text>
            </View>
            <Text
                style={{
                    flex: stacked ? undefined : 1,
                    textAlign: stacked ? 'left' : 'right',
                    color: valueColor ?? theme.textPrimary,
                    fontSize: 15,
                    fontWeight: stacked ? '500' : '600',
                    lineHeight: 21,
                }}
            >
                {value}
            </Text>
        </View>
    );
}

export function ExpiredPoPill() {
    const { theme } = useTheme();

    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                alignSelf: 'flex-start',
                backgroundColor: theme.hazardRedLight,
                borderColor: theme.hazardRed,
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
            }}
            testID="fuel-expired-po-pill"
        >
            <Icon name="alert-circle" size={14} color={theme.hazardRedText} />
            <Text
                style={{
                    color: theme.hazardRedText,
                    fontWeight: '700',
                    fontSize: 12,
                }}
            >
                Expired PO
            </Text>
        </View>
    );
}

export function FuelRequestListItem({
    request,
    onPress,
}: {
    request: MobileFuelRequest;
    onPress: () => void;
}) {
    const { theme } = useTheme();
    const fuel = request.fuel_type === 'diesel' ? 'Diesel' : 'Gasoline';
    const log = request.logs[0];
    const verifiedLine =
        request.status === 'verified'
            ? verifiedAuthorizationSummary(request)
            : null;
    const poExpired = request.status === 'verified' && isFuelPoExpired(request);
    const detail = log
        ? `${log.quantity_litres} L received · ${formatFuelDate(log.recorded_at ?? request.created_at)}${
              log.requires_receipt_review
                  ? ' · receipt awaiting office review'
                  : ''
          }`
        : request.status === 'cancelled'
          ? [
                request.po_number,
                request.cancellation_reason?.trim() || 'Cancelled by office',
            ]
                .filter(Boolean)
                .join(' · ')
          : verifiedLine
            ? verifiedLine
            : request.needed_by &&
                !['rejected', 'withdrawn', 'cancelled', 'verified'].includes(
                    request.status,
                )
              ? `Needed by ${formatFuelDate(request.needed_by)}`
              : [
                    request.job?.reference,
                    `Requested ${formatFuelDate(request.created_at)}`,
                ]
                    .filter(Boolean)
                    .join(' · ');

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${request.reference}`}
            accessibilityHint={`${fuelStatusLabels[request.status]}, ${request.quantity_litres} litres`}
            onPress={onPress}
            testID={`fuel-view-request-${request.id}`}
            style={({ pressed }) => [
                listStyles.row,
                pressed && { backgroundColor: theme.surfaceHighlight },
            ]}
        >
            <View
                style={[
                    listStyles.icon,
                    { backgroundColor: theme.borderSubtle },
                ]}
            >
                <Icon name="fuel" size={20} color={theme.textPrimary} />
            </View>
            <View style={listStyles.body}>
                <Text style={[listStyles.title, { color: theme.textPrimary }]}>
                    {`${request.quantity_litres} L ${fuel} · ${request.asset?.code ?? 'General use'}`}
                </Text>
                <Text
                    style={[listStyles.detail, { color: theme.textSecondary }]}
                >
                    {detail}
                </Text>
                {request.superseded_from_po_number ? (
                    <Text
                        style={[
                            listStyles.reissueNote,
                            { color: theme.textSecondary },
                        ]}
                    >
                        Replaces {request.superseded_from_po_number}
                    </Text>
                ) : null}
                <View style={listStyles.chips}>
                    <FuelStatusPill status={request.status} />
                    {poExpired ? <ExpiredPoPill /> : null}
                    <UrgencyPill urgency={request.urgency} />
                </View>
            </View>
            <Icon name="chevron-right" size={20} color={theme.textSecondary} />
        </Pressable>
    );
}

export function QueuedFuelRequestItem({
    queued,
}: {
    queued: QueuedFuelRequest;
}) {
    const { theme } = useTheme();
    // A failed send is critical (red); a conflict, unresolved or expired
    // command needs the operator's attention (orange).
    const failed = queued.state === 'failed';
    const needsAttention =
        failed ||
        queued.state === 'conflict' ||
        queued.state === 'unresolved' ||
        queued.state === 'expired';
    const syncing = queued.state === 'syncing';
    const pillStatus = failed
        ? 'queued_failed'
        : needsAttention
          ? 'queued_attention'
          : 'queued';
    const borderColor = failed
        ? theme.hazardRed
        : needsAttention
          ? theme.warningOrange
          : theme.actionCobalt;

    return (
        <View
            style={[
                fuelStyles.card,
                {
                    backgroundColor: theme.surface,
                    borderColor,
                    borderStyle: 'dashed',
                },
            ]}
            testID={`fuel-queued-${queued.commandId}`}
            accessibilityLabel={`Fuel request waiting to sync, ${queued.payload.quantity_litres} litres`}
        >
            <FuelStatusPill
                label={syncing ? 'Syncing' : undefined}
                status={pillStatus}
            />
            <Text
                style={{
                    color: theme.textPrimary,
                    fontSize: 17,
                    fontWeight: '700',
                }}
            >
                {queued.payload.quantity_litres} L{' '}
                {queued.payload.fuel_type === 'diesel' ? 'Diesel' : 'Gasoline'}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                {needsAttention && queued.error
                    ? queued.error
                    : syncing
                      ? 'Sending to the office now. Not yet confirmed.'
                      : 'Saved on this device. It sends automatically when you are back online.'}
            </Text>
        </View>
    );
}
