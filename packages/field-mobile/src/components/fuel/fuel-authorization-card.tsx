import React, { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import type { FuelSource, MobileFuelRequest } from '../../types/fuel';
import { Icon } from '../common/Icon';

const MONO_FONT = Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
});

export function formatFuelDate(value: string | null | undefined): string {
    if (!value) {
        return 'Not recorded';
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
        return 'Not recorded';
    }

    try {
        return parsed.toLocaleString(undefined, {
            timeZone: 'Asia/Manila',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    } catch {
        return parsed.toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    }
}

export function formatFuelSyncTime(value: string | null | undefined): string {
    if (!value) {
        return 'previously';
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
        return 'previously';
    }

    const hours = String(parsed.getHours()).padStart(2, '0');
    const minutes = String(parsed.getMinutes()).padStart(2, '0');

    return `${hours}:${minutes}`;
}

export function isFuelPoExpired(
    request: MobileFuelRequest,
    nowMs: number = Date.now(),
): boolean {
    if (request.is_po_expired) {
        return true;
    }

    if (
        request.status === 'verified' &&
        request.po_expires_at != null &&
        request.po_expires_at !== ''
    ) {
        const expiresAt = Date.parse(request.po_expires_at);

        if (!Number.isNaN(expiresAt) && expiresAt <= nowMs) {
            return true;
        }
    }

    return false;
}

function activeHeaderLabel(source: FuelSource | null | undefined): string {
    switch (source) {
        case 'petron_partner':
            return 'PETRON PURCHASE ORDER';
        case 'on_site_bowser':
            return 'ON-SITE BOWSER';
        case 'other_retail':
            return 'OTHER RETAIL STATION';
        default:
            return 'FUEL AUTHORIZATION';
    }
}

export interface FuelAuthorizationCardProps {
    request: MobileFuelRequest;
    isOnline?: boolean;
    syncedAt?: string | null;
    nowMs?: number;
}

/**
 * High-daylight pump-side authorization pass for verified and cancelled fuel
 * requests. Uses only theme tokens, >=12sp type, and zero operator PII.
 */
export function FuelAuthorizationCard({
    request,
    isOnline = true,
    syncedAt = null,
    nowMs,
}: FuelAuthorizationCardProps) {
    const { theme } = useTheme();
    const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());
    const effectiveNowMs = nowMs ?? liveNowMs;
    const isCancelled = request.status === 'cancelled';
    const isExpired = !isCancelled && isFuelPoExpired(request, effectiveNowMs);
    const isHazard = isCancelled || isExpired;

    useEffect(() => {
        if (
            nowMs !== undefined ||
            request.status !== 'verified' ||
            !request.po_expires_at ||
            isExpired
        ) {
            return;
        }

        const tick = () => setLiveNowMs(Date.now());
        const timer = setInterval(tick, 30_000);
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') {
                tick();
            }
        });

        return () => {
            clearInterval(timer);
            subscription.remove();
        };
    }, [nowMs, request.status, request.po_expires_at, isExpired]);

    const borderColor = isHazard ? theme.hazardRed : theme.successEmerald;
    const headerBg = isHazard
        ? theme.hazardRedLight
        : theme.successEmeraldLight;
    const headerFg = isHazard ? theme.hazardRedText : theme.successEmeraldText;
    const headerIcon = isHazard ? 'alert-circle' : 'shield-check';
    const headerText = isCancelled
        ? 'VOID / CANCELLED — DO NOT DISPENSE'
        : isExpired
          ? 'EXPIRED — DO NOT DISPENSE'
          : activeHeaderLabel(request.fuel_source);

    const fuelLabel = request.fuel_type === 'diesel' ? 'Diesel' : 'Gasoline';
    const equipmentLine = request.asset
        ? `${request.asset.code}${
              request.asset.registration_number
                  ? ` · Plate ${request.asset.registration_number}`
                  : ''
          }`
        : 'General use';
    const approverName =
        request.po_issued_by_name ??
        request.verified_by_name ??
        request.approved_by_name;
    const hasMeta = Boolean(
        approverName ||
        (request.po_expires_at && !isCancelled) ||
        (isCancelled && request.cancelled_at),
    );
    const headerTestId = isCancelled
        ? 'fuel-po-cancelled-banner'
        : isExpired
          ? 'fuel-po-expired-banner'
          : 'fuel-po-active-header';

    return (
        <View
            style={[
                styles.card,
                {
                    backgroundColor: theme.surface,
                    borderColor,
                },
            ]}
            testID="fuel-authorization-card"
        >
            <View
                accessibilityRole={isHazard ? 'alert' : 'header'}
                style={[
                    styles.headerStrip,
                    {
                        backgroundColor: headerBg,
                        borderBottomColor: borderColor,
                    },
                ]}
                testID={headerTestId}
            >
                <Icon name={headerIcon} size={18} color={headerFg} />
                <Text style={[styles.headerText, { color: headerFg }]}>
                    {headerText}
                </Text>
            </View>

            <View style={styles.body}>
                {request.po_number ? (
                    <View style={{ gap: 2 }}>
                        <Text
                            selectable
                            style={[
                                styles.poNumber,
                                {
                                    color: isCancelled
                                        ? theme.hazardRedText
                                        : theme.textPrimary,
                                    textDecorationLine: isCancelled
                                        ? 'line-through'
                                        : 'none',
                                },
                            ]}
                            testID="fuel-po-number"
                        >
                            {request.po_number}
                        </Text>
                        {request.external_po_number ? (
                            <Text
                                selectable
                                style={[
                                    styles.externalPo,
                                    { color: theme.textSecondary },
                                ]}
                            >
                                External PO: {request.external_po_number}
                            </Text>
                        ) : null}
                    </View>
                ) : null}

                <Text
                    style={[styles.quantityLine, { color: theme.textPrimary }]}
                    testID="fuel-po-quantity"
                >
                    Up to {request.quantity_litres} L · {fuelLabel}
                </Text>

                <Text
                    selectable
                    style={[styles.equipmentLine, { color: theme.textPrimary }]}
                    testID="fuel-po-equipment"
                >
                    {equipmentLine}
                </Text>

                {request.authorized_station_name ? (
                    <View style={styles.stationRow}>
                        <Icon
                            name="location"
                            size={18}
                            color={theme.textPrimary}
                        />
                        <Text
                            style={[
                                styles.stationLine,
                                { color: theme.textPrimary },
                            ]}
                            testID="fuel-po-station"
                        >
                            {request.authorized_station_name}
                        </Text>
                    </View>
                ) : null}

                {request.superseded_from_po_number ? (
                    <Text
                        style={[
                            styles.metaText,
                            { color: theme.textSecondary, fontWeight: '600' },
                        ]}
                        testID="fuel-po-replaces"
                    >
                        Replaces {request.superseded_from_po_number}
                    </Text>
                ) : null}

                {isCancelled && request.superseded_by_po_number ? (
                    <Text
                        style={[
                            styles.metaText,
                            { color: theme.textSecondary, fontWeight: '600' },
                        ]}
                        testID="fuel-po-replaced-by"
                    >
                        Replaced by {request.superseded_by_po_number}
                    </Text>
                ) : null}

                {isCancelled ? (
                    <View
                        style={[
                            styles.reasonBox,
                            {
                                backgroundColor: theme.hazardRedLight,
                                borderColor: theme.hazardRed,
                            },
                        ]}
                        testID="fuel-po-cancel-reason"
                    >
                        <Text
                            style={[
                                styles.reasonText,
                                { color: theme.hazardRedText },
                            ]}
                        >
                            {request.cancellation_reason?.trim()
                                ? request.cancellation_reason
                                : 'Cancelled by the office.'}
                        </Text>
                    </View>
                ) : null}

                {hasMeta ? (
                    <View
                        style={[
                            styles.metaBlock,
                            { borderTopColor: theme.border },
                        ]}
                    >
                        {approverName ? (
                            <Text
                                style={[
                                    styles.metaText,
                                    { color: theme.textSecondary },
                                ]}
                            >
                                Approved by {approverName}
                            </Text>
                        ) : null}
                        {request.po_expires_at && !isCancelled ? (
                            <Text
                                style={[
                                    styles.metaText,
                                    {
                                        color: isExpired
                                            ? theme.hazardRedText
                                            : theme.textSecondary,
                                        fontWeight: isExpired ? '700' : '500',
                                    },
                                ]}
                            >
                                {isExpired ? 'Expired ' : 'Valid until '}
                                {formatFuelDate(request.po_expires_at)}
                            </Text>
                        ) : null}
                        {isCancelled && request.cancelled_at ? (
                            <Text
                                style={[
                                    styles.metaText,
                                    { color: theme.hazardRedText },
                                ]}
                            >
                                Cancelled {formatFuelDate(request.cancelled_at)}
                            </Text>
                        ) : null}
                    </View>
                ) : null}

                {!isOnline ? (
                    <View
                        style={[
                            styles.offlineFooter,
                            { borderTopColor: theme.border },
                        ]}
                        testID="fuel-po-offline-footer"
                    >
                        <Icon
                            name="cloud"
                            size={14}
                            color={theme.textSecondary}
                        />
                        <Text
                            style={[
                                styles.offlineText,
                                { color: theme.textSecondary },
                            ]}
                        >
                            Saved on this device · Synced{' '}
                            {formatFuelSyncTime(syncedAt)}
                        </Text>
                    </View>
                ) : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        borderRadius: 14,
        borderWidth: 2,
        overflow: 'hidden',
    },
    headerStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderBottomWidth: 1,
    },
    headerText: {
        flex: 1,
        fontSize: 13,
        fontWeight: '800',
        letterSpacing: 0.6,
    },
    body: {
        padding: 16,
        gap: 10,
    },
    poNumber: {
        fontFamily: MONO_FONT,
        fontSize: 26,
        fontWeight: '800',
        letterSpacing: 0.4,
    },
    externalPo: {
        fontFamily: MONO_FONT,
        fontSize: 13,
        fontWeight: '600',
    },
    quantityLine: {
        fontSize: 22,
        fontWeight: '800',
    },
    equipmentLine: {
        fontFamily: MONO_FONT,
        fontSize: 16,
        fontWeight: '700',
    },
    stationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    stationLine: {
        flex: 1,
        fontSize: 16,
        fontWeight: '700',
    },
    reasonBox: {
        borderRadius: 10,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    reasonText: {
        fontSize: 14,
        fontWeight: '600',
        lineHeight: 20,
    },
    metaBlock: {
        borderTopWidth: 1,
        paddingTop: 10,
        gap: 4,
    },
    metaText: {
        fontSize: 13,
        lineHeight: 18,
    },
    offlineFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderTopWidth: 1,
        paddingTop: 10,
    },
    offlineText: {
        flex: 1,
        fontSize: 12,
        fontWeight: '500',
    },
});
