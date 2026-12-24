import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
    FailedFuelCommand,
    QueuedFuelRequest,
} from '../../hooks/useFuelManagement';
import { useTheme } from '../../theme';
import type { ThemeColors } from '../../theme/tokens';
import { fuelSourceShortLabels, fuelStatusLabels } from '../../types/fuel';
import type { FuelStatus, MobileFuelRequest } from '../../types/fuel';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import {
    FuelAuthorizationCard,
    formatFuelDate,
    isFuelPoExpired,
} from './fuel-authorization-card';
import { FuelBanner, FuelButton, FuelField, fuelStyles } from './fuel-controls';

export {
    FuelAuthorizationCard,
    formatFuelDate,
    formatFuelSyncTime,
    isFuelPoExpired,
} from './fuel-authorization-card';

interface StatusVisual {
    icon: IconName;
    bg: string;
    border: string;
    iconColor: string;
    text: string;
}

type PillStatus = FuelStatus | 'queued' | 'queued_attention' | 'queued_failed';

/**
 * Role colors for a fuel request. Waiting on the office is neutral, approved
 * is informational cobalt, ready and recorded are green, rejected is red. No
 * status is drawn in brand gold, which is reserved for actions.
 */
function statusVisual(status: PillStatus, theme: ThemeColors): StatusVisual {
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

const QUEUED_LABELS: Record<string, string> = {
    queued: 'Waiting to sync',
    queued_attention: 'Needs attention',
    queued_failed: 'Not accepted',
};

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

function UrgencyPill({ urgency }: { urgency?: string }) {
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

const TIMELINE: {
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

function FuelTimeline({ request }: { request: MobileFuelRequest }) {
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
function DetailRow({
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

function formatPeso(value: string | null): string {
    return `PHP ${Number(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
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

function verifiedAuthorizationSummary(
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

const listStyles = StyleSheet.create({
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

export function FuelRequestDetail({
    request,
    busy,
    withdrawPending,
    logPending,
    failedLog = null,
    failedWithdraw = null,
    isOnline = true,
    syncedAt = null,
    onRecord,
    onWithdraw,
    onResubmit,
    onBack,
    children,
}: {
    request: MobileFuelRequest;
    busy: boolean;
    withdrawPending: boolean;
    logPending: boolean;
    failedLog?: FailedFuelCommand | null;
    failedWithdraw?: FailedFuelCommand | null;
    isOnline?: boolean;
    syncedAt?: string | null;
    onRecord: () => void;
    onWithdraw: (reason?: string) => void;
    onResubmit: () => void;
    onBack: () => void;
    children?: React.ReactNode;
}) {
    const { theme } = useTheme();
    const [confirmWithdraw, setConfirmWithdraw] = useState(false);
    const [withdrawReason, setWithdrawReason] = useState('');
    const showAuthorizationCard =
        request.status === 'verified' || request.status === 'cancelled';
    const isPoExpired =
        request.status === 'verified' && isFuelPoExpired(request);

    return (
        <View style={fuelStyles.section} testID="fuel-request-detail">
            {showAuthorizationCard ? (
                <View style={{ gap: 12 }}>
                    <FuelAuthorizationCard
                        request={request}
                        isOnline={isOnline}
                        syncedAt={syncedAt}
                    />
                    {request.status === 'verified' && logPending ? (
                        <FuelBanner
                            tone="info"
                            message="Your refuel log is saved on this device and will sync automatically."
                        />
                    ) : null}
                    {request.status === 'verified' &&
                    failedLog &&
                    !logPending ? (
                        <FuelBanner
                            tone="danger"
                            message={
                                failedLog.error?.trim()
                                    ? failedLog.error
                                    : 'Your previous refuel log could not be accepted. Check Sync status or record again.'
                            }
                            testID="fuel-log-failed-banner"
                        />
                    ) : null}
                    {isPoExpired && request.can_record && !logPending ? (
                        <FuelBanner
                            tone="warning"
                            message="This PO has expired — do not dispense new fuel. If you already refuelled before expiry while offline, record your receipt below."
                            testID="fuel-expired-po-record-guidance"
                        />
                    ) : null}
                    {request.status === 'verified' &&
                    request.can_record &&
                    !logPending ? (
                        <FuelButton
                            title="Record refueling"
                            hint={
                                isPoExpired
                                    ? 'Only if you already refuelled before expiry (flagged for office review)'
                                    : request.fuel_source === 'on_site_bowser'
                                      ? 'Enter litres dispensed and meter reading'
                                      : 'Capture the receipt and litres received'
                            }
                            primary
                            onPress={onRecord}
                            disabled={busy}
                            testID="fuel-record-refueling-button"
                        />
                    ) : null}
                </View>
            ) : null}

            <View style={{ gap: 8 }}>
                <View
                    style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}
                >
                    <FuelStatusPill status={request.status} />
                    <UrgencyPill urgency={request.urgency} />
                </View>
                <Text style={[fuelStyles.title, { color: theme.textPrimary }]}>
                    {request.quantity_litres} L{' '}
                    {request.fuel_type === 'diesel' ? 'Diesel' : 'Gasoline'}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                    {request.reference}
                </Text>
            </View>

            <View
                style={[
                    fuelStyles.card,
                    {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                    },
                ]}
            >
                <DetailRow
                    first
                    icon="truck"
                    label="Equipment"
                    value={
                        request.asset
                            ? `${request.asset.code} · ${request.asset.name}`
                            : 'General use'
                    }
                />
                {request.job?.reference && (
                    <DetailRow
                        icon="clipboard"
                        label="Job"
                        value={request.job.reference}
                    />
                )}
                {request.current_fuel_level_percent !== null &&
                    request.current_fuel_level_percent !== undefined && (
                        <DetailRow
                            icon="speed"
                            label="Tank when requested"
                            value={`${request.current_fuel_level_percent}%`}
                        />
                    )}
                {request.needed_by && (
                    <DetailRow
                        icon="clock"
                        label="Needed by"
                        value={formatFuelDate(request.needed_by)}
                    />
                )}
                <DetailRow
                    icon="file-text"
                    label="Purpose"
                    value={request.purpose}
                    stacked
                />
            </View>

            {request.status === 'rejected' && (
                <FuelBanner
                    tone="danger"
                    title="Declined by the office"
                    message={request.decision_reason ?? 'No reason was given.'}
                >
                    <FuelButton
                        title="Revise & Resubmit"
                        primary
                        onPress={onResubmit}
                        disabled={busy}
                    />
                </FuelBanner>
            )}

            {request.status === 'withdrawn' && (
                <FuelBanner
                    tone="info"
                    title="You withdrew this request"
                    message={request.withdrawal_reason ?? undefined}
                />
            )}

            {request.decision_reason && request.status !== 'rejected' && (
                <FuelBanner
                    tone="info"
                    title="Office note"
                    message={request.decision_reason}
                />
            )}

            {!['rejected', 'withdrawn', 'cancelled'].includes(
                request.status,
            ) && <FuelTimeline request={request} />}

            {!showAuthorizationCard && logPending && (
                <FuelBanner
                    tone="info"
                    message="Your refuel log is saved on this device and will sync automatically."
                />
            )}
            {!showAuthorizationCard && failedLog && !logPending && (
                <FuelBanner
                    tone="danger"
                    message={
                        failedLog.error?.trim()
                            ? failedLog.error
                            : 'Your previous refuel log could not be accepted. Check Sync status or record again.'
                    }
                    testID="fuel-log-failed-banner"
                />
            )}

            {!request.can_record &&
                ['submitted', 'forwarded', 'approved'].includes(
                    request.status,
                ) && (
                    <Text
                        style={[
                            fuelStyles.body,
                            { color: theme.textSecondary },
                        ]}
                    >
                        The office approves and confirms the allocation before
                        you refuel. You will get a notification when it is
                        ready.
                    </Text>
                )}

            {children}

            {!withdrawPending && failedWithdraw ? (
                <FuelBanner
                    tone="danger"
                    message={
                        failedWithdraw.error?.trim()
                            ? failedWithdraw.error
                            : 'Your previous withdrawal could not be accepted. Check Sync status or try withdrawing again.'
                    }
                    testID="fuel-withdraw-failed-banner"
                />
            ) : null}

            {withdrawPending ? (
                <FuelBanner
                    tone="info"
                    message="Withdrawal saved on this device. It will sync when the connection returns."
                />
            ) : (
                request.can_withdraw &&
                (confirmWithdraw ? (
                    <View
                        style={[
                            fuelStyles.card,
                            {
                                backgroundColor: theme.surface,
                                borderColor: theme.hazardRed,
                            },
                        ]}
                    >
                        <FuelField
                            label="Why are you withdrawing? (optional)"
                            value={withdrawReason}
                            onChangeText={setWithdrawReason}
                            maxLength={2000}
                            placeholder="e.g. Refuelled from the site bowser"
                        />
                        <FuelButton
                            title="Confirm withdraw"
                            danger
                            onPress={() => onWithdraw(withdrawReason)}
                            disabled={busy}
                            testID="fuel-confirm-withdraw"
                        />
                        <FuelButton
                            title="Keep request"
                            onPress={() => setConfirmWithdraw(false)}
                            disabled={busy}
                        />
                    </View>
                ) : (
                    <FuelButton
                        title="Withdraw request"
                        onPress={() => setConfirmWithdraw(true)}
                        disabled={busy}
                        testID="fuel-withdraw-request"
                    />
                ))
            )}

            {request.logs.map((log) => {
                const isBowserNotRequired =
                    log.receipt_state === 'not_required' ||
                    (!log.has_receipt &&
                        log.no_receipt_reason === 'on_site_bowser' &&
                        request.fuel_source === 'on_site_bowser');
                const isReceiptPruned =
                    log.receipt_state === 'receipt_pruned' ||
                    log.receipt_pruned === true;
                const receiptValue = isBowserNotRequired
                    ? 'On-site bowser — no retail receipt required'
                    : log.has_receipt
                      ? `Attached${log.receipt_number ? ` · No. ${log.receipt_number}` : ''}`
                      : isReceiptPruned
                        ? (log.receipt_state_label ??
                          'Receipt pruned after retention')
                        : `None${log.no_receipt_reason_label ? ` · ${log.no_receipt_reason_label}` : ''}`;
                const receiptColor = isBowserNotRequired
                    ? theme.textSecondary
                    : log.has_receipt
                      ? theme.successEmeraldText
                      : isReceiptPruned
                        ? theme.textSecondary
                        : log.requires_receipt_review
                          ? theme.warningOrangeText
                          : undefined;

                return (
                    <View
                        key={log.id}
                        style={[
                            fuelStyles.card,
                            {
                                backgroundColor: theme.surface,
                                borderColor: theme.border,
                            },
                        ]}
                        testID={`fuel-log-${log.id}`}
                    >
                        <View style={fuelStyles.inlineRow}>
                            <Icon
                                name="check-circle"
                                size={18}
                                color={theme.successEmerald}
                            />
                            <Text
                                style={{
                                    color: theme.textSecondary,
                                    fontSize: 13,
                                    fontWeight: '600',
                                }}
                            >
                                Refuel recorded ·{' '}
                                {formatFuelDate(log.recorded_at)}
                            </Text>
                        </View>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'baseline',
                                flexWrap: 'wrap',
                                gap: 6,
                            }}
                        >
                            <Text
                                style={{
                                    color: theme.textPrimary,
                                    fontWeight: '700',
                                    fontSize: 22,
                                }}
                            >
                                {log.quantity_litres} L received
                            </Text>
                            <Text
                                style={{
                                    color: theme.textSecondary,
                                    fontSize: 14,
                                }}
                            >
                                of {request.quantity_litres} L requested
                            </Text>
                        </View>
                        {request.po_number && (
                            <DetailRow
                                icon="shield-check"
                                label="PO number"
                                value={request.po_number}
                            />
                        )}
                        {request.external_po_number && (
                            <DetailRow
                                icon="file-text"
                                label="External PO"
                                value={request.external_po_number}
                            />
                        )}
                        {log.total_cost !== null && (
                            <DetailRow
                                icon="file-text"
                                label="Total cost"
                                value={formatPeso(log.total_cost)}
                            />
                        )}
                        {log.odometer_km !== null && (
                            <DetailRow
                                icon="speed"
                                label="Odometer"
                                value={`${log.odometer_km.toLocaleString()} km`}
                            />
                        )}
                        {log.hour_meter !== null && (
                            <DetailRow
                                icon="engine"
                                label="Engine hours"
                                value={log.hour_meter}
                            />
                        )}
                        {log.display_burn_rate && (
                            <DetailRow
                                icon="speed"
                                label="Efficiency"
                                value={
                                    log.display_burn_rate_unit
                                        ? `${log.display_burn_rate} ${log.display_burn_rate_unit}`
                                        : log.display_burn_rate
                                }
                            />
                        )}
                        {log.fuel_station && (
                            <DetailRow
                                icon="location"
                                label="Source"
                                value={log.fuel_station}
                            />
                        )}
                        {!log.has_receipt && log.receipt_number && (
                            <DetailRow
                                icon="file-text"
                                label="Slip / Ref #"
                                value={log.receipt_number}
                            />
                        )}
                        <DetailRow
                            icon="camera"
                            label="Receipt"
                            value={receiptValue}
                            valueColor={receiptColor}
                        />
                        {log.is_proxy_recorded && (
                            <>
                                <DetailRow
                                    icon="shield-check"
                                    label="Recorded by"
                                    value="Office proxy"
                                />
                                {log.proxy_reason ? (
                                    <DetailRow
                                        icon="file-text"
                                        label="Proxy note"
                                        value={log.proxy_reason}
                                        stacked
                                    />
                                ) : null}
                            </>
                        )}
                        {!log.has_receipt &&
                            !isBowserNotRequired &&
                            (log.requires_receipt_review ||
                                log.receipt_reviewed_at) && (
                                <FuelBanner
                                    tone={
                                        log.requires_receipt_review
                                            ? 'warning'
                                            : 'success'
                                    }
                                    message={
                                        log.requires_receipt_review
                                            ? 'The office will review why there is no receipt.'
                                            : `Reviewed by the office${log.receipt_review_note ? `: ${log.receipt_review_note}` : '.'}`
                                    }
                                />
                            )}
                        {log.is_anomaly && (
                            <FuelBanner
                                tone="danger"
                                title="Needs review"
                                message={
                                    log.anomaly_reason ??
                                    'Consumption variance flagged.'
                                }
                            />
                        )}
                    </View>
                );
            })}

            <FuelButton
                title="Back to requests"
                testID="fuel-back-to-requests-button"
                onPress={onBack}
                disabled={busy}
            />
        </View>
    );
}
