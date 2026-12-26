import { Image, Pressable, Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import {
    FuelButton,
    FuelField,
    FuelFieldError,
    fuelStyles,
} from '../fuel-controls';
import { SmallAction, styles } from './fuel-log-form-parts';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogReceiptField({ state }: { state: FuelLogFormState }) {
    const {
        theme,
        isPetron,
        isBowser,
        receiptNumber,
        setReceiptNumber,
        receipt,
        setReceipt,
        setReasonSheet,
        noReceiptReason,
        setNoReceiptReason,
        noReceiptNote,
        setNoReceiptNote,
        errors,
        markDirty,
        persistDraftNow,
        reasonLabel,
        receiptLocked: locked,
        receiptHeading,
        attach,
        showBowserConfirmedCard,
    } = state;

    return (
        <View style={fuelStyles.field}>
            <Text style={[styles.group, { color: theme.textPrimary }]}>
                {receiptHeading}
            </Text>
            <View
                style={[
                    fuelStyles.card,
                    {
                        backgroundColor: showBowserConfirmedCard
                            ? theme.successEmeraldLight
                            : theme.surface,
                        borderColor: errors.receipt
                            ? theme.hazardRed
                            : showBowserConfirmedCard
                              ? theme.successEmerald
                              : theme.border,
                        borderWidth: errors.receipt ? 2 : 1,
                    },
                ]}
                testID="fuel-receipt-picker"
            >
                {receipt ? (
                    <View style={styles.attached}>
                        <Image
                            source={{ uri: receipt.uri }}
                            style={styles.thumb}
                            accessibilityLabel="Receipt photo preview"
                        />
                        <View style={{ flex: 1, gap: 8 }}>
                            <View style={fuelStyles.inlineRow}>
                                <Icon
                                    name="check-circle"
                                    size={18}
                                    color={theme.successEmerald}
                                />
                                <Text
                                    style={{
                                        color: theme.textPrimary,
                                        fontWeight: '700',
                                        flex: 1,
                                    }}
                                    numberOfLines={1}
                                    ellipsizeMode="middle"
                                >
                                    Photo attached · {receipt.fileName}
                                </Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                                <SmallAction
                                    icon="camera"
                                    title="Retake"
                                    onPress={() => void attach('camera')}
                                    disabled={locked}
                                    testID="fuel-receipt-retake"
                                />
                                <SmallAction
                                    icon="trash"
                                    title="Remove"
                                    onPress={() => {
                                        markDirty();
                                        setReceipt(null);
                                        const nextReason = isBowser
                                            ? 'on_site_bowser'
                                            : null;
                                        setNoReceiptReason(nextReason);
                                        void persistDraftNow({
                                            receipt: null,
                                            noReceiptReason: nextReason,
                                        });
                                    }}
                                    disabled={locked}
                                    testID="fuel-receipt-remove"
                                />
                            </View>
                        </View>
                    </View>
                ) : showBowserConfirmedCard ? (
                    <View
                        style={{ gap: 12 }}
                        testID="fuel-bowser-no-receipt-card"
                    >
                        <View style={fuelStyles.inlineRow}>
                            <Icon
                                name="check-circle"
                                size={18}
                                color={theme.successEmeraldText}
                            />
                            <Text
                                style={{
                                    color: theme.successEmeraldText,
                                    fontWeight: '700',
                                    fontSize: 14,
                                    flex: 1,
                                }}
                            >
                                On-site bowser — no retail receipt required
                            </Text>
                        </View>
                        <FuelField
                            label="Bowser sheet / log # (optional)"
                            value={receiptNumber}
                            onChangeText={(value) => {
                                markDirty();
                                setReceiptNumber(value);
                            }}
                            maxLength={64}
                            autoCapitalize="characters"
                            editable={!locked}
                            placeholder="e.g. BWS-2026-041"
                            testID="fuel-bowser-sheet-input"
                        />
                        <FuelButton
                            title="Attach bowser slip photo (optional)"
                            onPress={() => void attach('camera')}
                            disabled={locked}
                            testID="fuel-bowser-attach-photo"
                        />
                    </View>
                ) : noReceiptReason ? (
                    <View style={{ gap: 10 }}>
                        <View style={fuelStyles.inlineRow}>
                            <Icon
                                name="alert"
                                size={18}
                                color={theme.textPrimary}
                            />
                            <Text
                                style={{
                                    color: theme.textPrimary,
                                    fontWeight: '700',
                                    flex: 1,
                                }}
                            >
                                No receipt: {reasonLabel}
                            </Text>
                        </View>
                        <Text
                            style={{
                                color: theme.textSecondary,
                                fontSize: 13,
                            }}
                        >
                            The office reviews every refuel logged without a
                            receipt.
                        </Text>
                        <FuelField
                            label={
                                noReceiptReason === 'other'
                                    ? 'Explain (required)'
                                    : 'Details (optional)'
                            }
                            value={noReceiptNote}
                            onChangeText={(value) => {
                                markDirty();
                                setNoReceiptNote(value);
                            }}
                            maxLength={2000}
                            multiline
                            editable={!locked}
                            error={errors.note}
                            placeholder="e.g. Bowser sheet number"
                        />
                    </View>
                ) : (
                    <View style={{ gap: 10 }}>
                        <Text
                            style={{
                                color: theme.textSecondary,
                                fontSize: 13,
                            }}
                        >
                            {isPetron
                                ? 'Photograph the Petron charge slip so the PO number, litres, and date are readable.'
                                : 'Photograph the whole receipt so the amount and date are readable.'}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            <View style={{ flex: 1 }}>
                                <FuelButton
                                    title="Take photo"
                                    onPress={() => void attach('camera')}
                                    disabled={locked}
                                    testID="fuel-receipt-picker-take-photo"
                                />
                            </View>
                            <View style={{ flex: 1 }}>
                                <FuelButton
                                    title="Choose photo"
                                    onPress={() => void attach('gallery')}
                                    disabled={locked}
                                    testID="fuel-receipt-picker-choose-gallery"
                                />
                            </View>
                        </View>
                    </View>
                )}
                {!receipt && !showBowserConfirmedCard && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                            noReceiptReason
                                ? 'Change no-receipt reason'
                                : 'No receipt? Choose a reason'
                        }
                        accessibilityState={{ disabled: locked }}
                        onPress={() => setReasonSheet(true)}
                        disabled={locked}
                        testID="fuel-no-receipt-toggle"
                        style={[
                            styles.reasonRow,
                            { borderTopColor: theme.border },
                        ]}
                    >
                        <Text
                            style={{
                                flex: 1,
                                color: theme.textPrimary,
                                fontWeight: '700',
                                textDecorationLine: 'underline',
                            }}
                        >
                            {noReceiptReason
                                ? 'Change reason'
                                : 'No receipt? Choose a reason'}
                        </Text>
                        <Icon
                            name="chevron-right"
                            size={18}
                            color={theme.textSecondary}
                        />
                    </Pressable>
                )}
            </View>
            <FuelFieldError message={errors.receipt} />
        </View>
    );
}
