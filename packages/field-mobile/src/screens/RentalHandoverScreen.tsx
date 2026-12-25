import React from 'react';
import { ScrollView, View } from 'react-native';
import { TileScreenHeader } from '../components/layout/tile-screen-header';
import { HandoverActionBar } from './rental/handover-action-bar';
import { HandoverEvidence } from './rental/handover-evidence';
import { HandoverReadings } from './rental/handover-readings';
import { HandoverReservationPicker } from './rental/handover-reservation-picker';
import { HandoverSignatureModal } from './rental/handover-signature-modal';
import type { RentalHandoverScreenProps } from './rental/handover-types';
import { HandoverUnitFields } from './rental/handover-unit-fields';
import { useRentalHandoverScreen } from './rental/use-rental-handover-screen';

export type {
    RentalHandoverScreenProps,
    RentalCheckoutData,
    RentalReturnData,
} from './rental/handover-types';

export const RentalHandoverScreen: React.FC<RentalHandoverScreenProps> = (
    props,
) => {
    const state = useRentalHandoverScreen(props);
    const {
        onBack,
        styles,
        effectiveReservationReference,
        effectiveAssetCode,
        isCheckout,
    } = state;

    return (
        <View style={styles.screen} testID="rental-handover-screen">
            <TileScreenHeader
                backAccessibilityLabel="Go back"
                backTestID="rental-back-button"
                context={
                    [effectiveAssetCode, effectiveReservationReference]
                        .filter(Boolean)
                        .join(' · ') || undefined
                }
                onBack={onBack}
                title={isCheckout ? 'Rental checkout' : 'Rental return'}
            />

            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                <HandoverReservationPicker state={state} />

                <HandoverUnitFields state={state} />

                <HandoverReadings state={state} />

                <HandoverEvidence state={state} />
            </ScrollView>

            <HandoverActionBar state={state} />

            <HandoverSignatureModal state={state} />
        </View>
    );
};
