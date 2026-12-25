import React from 'react';
import { Modal, ScrollView, View } from 'react-native';
import type { EmergencySosSheetProps } from './emergency-sos-sheet-types';
import { SosSheetAppBar } from './sos-sheet-app-bar';
import { SosSheetContent } from './sos-sheet-content';
import { SosSheetFooter } from './sos-sheet-footer';
import { useEmergencySosSheet } from './use-emergency-sos-sheet';

export type { EmergencySosSheetProps } from './emergency-sos-sheet-types';

export const EmergencySosSheet: React.FC<EmergencySosSheetProps> = (props) => {
    const state = useEmergencySosSheet(props);
    const { visible, onClose, styles, isHolding, reduceMotion, footerPadding } =
        state;

    return (
        <Modal
            accessibilityViewIsModal
            animationType={reduceMotion ? 'none' : 'slide'}
            onRequestClose={onClose}
            transparent={false}
            visible={visible}
        >
            <View style={styles.root} testID="emergency-sos-sheet">
                <SosSheetAppBar state={state} />

                <ScrollView
                    contentContainerStyle={styles.scroll}
                    contentInsetAdjustmentBehavior="automatic"
                    keyboardDismissMode="on-drag"
                    keyboardShouldPersistTaps="handled"
                    scrollEnabled={!isHolding}
                >
                    <SosSheetContent state={state} />
                </ScrollView>

                <View style={[styles.footer, footerPadding]}>
                    <SosSheetFooter state={state} />
                </View>
            </View>
        </Modal>
    );
};
