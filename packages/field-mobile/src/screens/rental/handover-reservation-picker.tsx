import { Pressable, Text, View } from 'react-native';
import { SectionHeading } from './handover-sections';
import type { RentalHandoverScreenState } from './use-rental-handover-screen';

export function HandoverReservationPicker({
    state,
}: {
    state: RentalHandoverScreenState;
}) {
    const {
        styles,
        selection,
        needsReservationPicker,
        loadingHistory,
        reservationOptions,
        selectedReservationId,
        reservationSelectionError,
        handleSelectReservation,
    } = state;

    return (
        <>
            {needsReservationPicker ? (
                <View testID="rental-reservation-selector">
                    <SectionHeading
                        note="Required"
                        title="Rental reservation"
                    />
                    {reservationOptions.length > 0 ? (
                        <>
                            <Text style={styles.helper}>
                                Choose the rental dispatch for checkout or
                                return evidence.
                            </Text>
                            <View
                                accessibilityRole="radiogroup"
                                style={styles.assetList}
                            >
                                {reservationOptions.map((option, index) => {
                                    const isSelected =
                                        selectedReservationId ===
                                        option.reservationId;

                                    return (
                                        <Pressable
                                            accessibilityLabel={`Select ${option.reference}, ${option.client}`}
                                            accessibilityRole="radio"
                                            accessibilityState={{
                                                selected: isSelected,
                                            }}
                                            key={option.reservationId}
                                            onPress={() =>
                                                handleSelectReservation(option)
                                            }
                                            style={[
                                                styles.assetRow,
                                                index > 0 &&
                                                    styles.assetDivider,
                                                isSelected &&
                                                    selection.radioRowSelected,
                                            ]}
                                            testID={`rental-reservation-${option.reservationId}`}
                                        >
                                            <View style={styles.flex}>
                                                <Text style={styles.assetCode}>
                                                    {option.reference}
                                                </Text>
                                                <Text
                                                    numberOfLines={2}
                                                    style={styles.assetName}
                                                >
                                                    {option.client} ·{' '}
                                                    {option.statusLabel}
                                                </Text>
                                            </View>
                                            <View
                                                style={[
                                                    selection.radioRing,
                                                    isSelected &&
                                                        selection.radioRingSelected,
                                                ]}
                                            >
                                                {isSelected ? (
                                                    <View
                                                        style={
                                                            selection.radioDot
                                                        }
                                                    />
                                                ) : null}
                                            </View>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </>
                    ) : (
                        <Text
                            style={styles.helper}
                            testID="rental-reservation-empty"
                        >
                            {loadingHistory
                                ? 'Checking recent rental dispatches…'
                                : 'No active or recent rental reservations found for your account.'}
                        </Text>
                    )}
                    {reservationSelectionError ? (
                        <Text accessibilityRole="alert" style={styles.error}>
                            {reservationSelectionError}
                        </Text>
                    ) : null}
                </View>
            ) : null}
        </>
    );
}
