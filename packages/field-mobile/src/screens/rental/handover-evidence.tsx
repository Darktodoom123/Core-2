import { Text, TextInput, View } from 'react-native';
import { PhotoAttachmentPicker } from '../../components/attachments/PhotoAttachmentPicker';
import { MAX_PHOTOS } from './handover-options';
import {
    HandoverSyncBanner,
    SectionHeading,
    SignOffFields,
} from './handover-sections';
import type { RentalHandoverScreenState } from './use-rental-handover-screen';

export function HandoverEvidence({
    state,
}: {
    state: RentalHandoverScreenState;
}) {
    const {
        theme,
        styles,
        conditionNotes,
        setConditionNotes,
        photos,
        setPhotos,
        signeeName,
        setSigneeName,
        setSignatureModalVisible,
        signatureCaptured,
        formProblems,
        activeSyncStatus,
        isServerConfirmedSuccess,
        activeErrorMessage,
        isCheckout,
        retry,
    } = state;

    return (
        <>
            <SectionHeading
                note={
                    isCheckout
                        ? 'Optional'
                        : `${photos.length} of ${MAX_PHOTOS}`
                }
                title={isCheckout ? 'Baseline photos' : 'Return photos'}
            />
            <PhotoAttachmentPicker
                attachments={photos}
                helperText={
                    isCheckout
                        ? 'Unit condition, hour meter and attachments. Up to 4 photos.'
                        : 'Return condition, hour meter and any wear or damage.'
                }
                hideHeader
                maxCount={MAX_PHOTOS}
                onAddAttachment={(att) => setPhotos((prev) => [...prev, att])}
                onRemoveAttachment={(idx) =>
                    setPhotos((prev) => prev.filter((_, i) => i !== idx))
                }
            />
            <SectionHeading
                note="Optional"
                title={isCheckout ? 'Remarks' : 'Remarks and damage notes'}
            />
            <TextInput
                accessibilityLabel="Inspection remarks and condition notes"
                multiline
                onChangeText={setConditionNotes}
                placeholder={
                    isCheckout
                        ? 'Tyres, outriggers, fluid leaks, boom condition'
                        : 'Scratches, hydraulic seals, leaks'
                }
                placeholderTextColor={theme.textSecondary}
                style={styles.notes}
                testID="input-condition-notes"
                value={conditionNotes}
            />
            <SectionHeading note="Required" title="Client sign-off" />
            <SignOffFields
                onChangeName={setSigneeName}
                onOpenSignature={() => setSignatureModalVisible(true)}
                signatureCaptured={signatureCaptured}
                signeeName={signeeName}
            />
            <HandoverSyncBanner
                errorMessage={activeErrorMessage}
                onRetry={retry}
                serverConfirmed={isServerConfirmedSuccess}
                status={activeSyncStatus}
            />
            {formProblems.length > 0 ? (
                <View
                    accessibilityRole="alert"
                    style={styles.problems}
                    testID="handover-form-problems"
                >
                    {formProblems.map((problem) => (
                        <Text key={problem} style={styles.error}>
                            {problem}
                        </Text>
                    ))}
                </View>
            ) : null}
        </>
    );
}
