import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { FailedFuelCommand } from '../../hooks/useFuelManagement';
import { useTheme } from '../../theme';
import type { MobileFuelRequest } from '../../types/fuel';
import { Icon } from '../common/Icon';
import {
    FuelAuthorizationCard,
    formatFuelDate,
    isFuelPoExpired,
} from './fuel-authorization-card';
import { FuelBanner, FuelButton, FuelField, fuelStyles } from './fuel-controls';
import { formatPeso } from './fuel-request-detail.helpers';
import {
    DetailRow,
    FuelStatusPill,
    FuelTimeline,
    UrgencyPill,
} from './fuel-request-detail.parts';
export {
    FuelStatusPill,
    ExpiredPoPill,
    FuelRequestListItem,
    QueuedFuelRequestItem,
} from './fuel-request-detail.parts';

export {
    FuelAuthorizationCard,
    formatFuelDate,
    formatFuelSyncTime,
    isFuelPoExpired,
} from './fuel-authorization-card';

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
