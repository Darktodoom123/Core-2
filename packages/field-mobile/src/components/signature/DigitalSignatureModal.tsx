import React, { useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    PanResponder,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import { TileScreenHeader } from '../layout/tile-screen-header';
import { NoClientOption } from './no-client-option';

export interface SignaturePoint {
    x: number;
    y: number;
}

export type SignatureStroke = SignaturePoint[];

export interface DigitalSignatureData {
    signerName: string;
    /** Only when the signer gave one. */
    signerRole?: string;
    workSummary?: string;
    endingMeterValue?: number | null;
    meterType?: string;
    strokes: SignatureStroke[];
    pointCount: number;
    /** Set when no client was on site to sign; the signer fields are then empty. */
    noClientReason?: string;
    signedAt: string;
}

export interface DigitalSignatureModalProps {
    visible: boolean;
    jobReference: string;
    clientName?: string;
    onClose: () => void;
    onConfirmSignature: (data: DigitalSignatureData) => void;
    /** Job completion: the server needs the operator's own summary. */
    requireWorkSummary?: boolean;
    /** Job completion: sign-off is optional, so offer "No client on site". */
    allowNoClient?: boolean;
    testID?: string;
}

export const DigitalSignatureModal: React.FC<DigitalSignatureModalProps> = ({
    visible,
    jobReference,
    clientName = 'Client Representative',
    onClose,
    onConfirmSignature,
    requireWorkSummary = false,
    allowNoClient = false,
    testID = 'digital-signature-modal',
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [signerName, setSignerName] = useState('');
    // Written by the signer and operator; never pre-filled.
    const [signerRole, setSignerRole] = useState('');
    const [workSummary, setWorkSummary] = useState('');
    const [endingMeterValue, setEndingMeterValue] = useState('');
    const [meterType, setMeterType] = useState('odometer_km');
    const [strokes, setStrokes] = useState<SignatureStroke[]>([]);
    const [noClient, setNoClient] = useState(false);
    const [noClientReason, setNoClientReason] = useState('');
    const skipSignOff = allowNoClient && noClient;

    const panResponder = useMemo(
        () =>
            PanResponder.create({
                onStartShouldSetPanResponder: () => true,
                onMoveShouldSetPanResponder: () => true,
                onPanResponderGrant: (evt) => {
                    const { locationX, locationY } = evt.nativeEvent;
                    setStrokes((prev) => [
                        ...prev,
                        [{ x: locationX, y: locationY }],
                    ]);
                },
                onPanResponderMove: (evt) => {
                    const { locationX, locationY } = evt.nativeEvent;
                    const point = { x: locationX, y: locationY };
                    setStrokes((prev) => {
                        if (prev.length === 0) {
                            return [[point]];
                        }

                        const lastIdx = prev.length - 1;
                        const updated = [...prev];
                        updated[lastIdx] = [...updated[lastIdx], point];

                        return updated;
                    });
                },
                onPanResponderRelease: () => {},
            }),
        [],
    );

    const handleClear = () => {
        setStrokes([]);
    };

    const handleUndo = () => {
        setStrokes((prev) => prev.slice(0, -1));
    };

    const totalPoints = strokes.reduce((acc, s) => acc + s.length, 0);
    const hasSignature = totalPoints >= 4;
    const signOffDone = skipSignOff
        ? noClientReason.trim().length > 0
        : signerName.trim().length > 0 && hasSignature;
    const canSubmit =
        signOffDone && (!requireWorkSummary || workSummary.trim().length > 0);

    const handleSubmit = () => {
        if (!canSubmit) {
            return;
        }

        const meterNum = endingMeterValue.trim()
            ? parseFloat(endingMeterValue.trim())
            : null;

        onConfirmSignature({
            signerName: skipSignOff ? '' : signerName.trim(),
            signerRole: skipSignOff
                ? undefined
                : signerRole.trim() || undefined,
            workSummary: workSummary.trim(),
            endingMeterValue: Number.isNaN(meterNum) ? null : meterNum,
            meterType,
            strokes: skipSignOff ? [] : strokes,
            pointCount: skipSignOff ? 0 : totalPoints,
            signedAt: new Date().toISOString(),
            noClientReason: skipSignOff ? noClientReason.trim() : undefined,
        });
        handleClear();
        setNoClient(false);
        setNoClientReason('');
        setSignerName('');
        setSignerRole('');
        setWorkSummary('');
        setEndingMeterValue('');
    };

    return (
        <Modal animationType="slide" visible={visible} onRequestClose={onClose}>
            <SafeAreaView
                edges={['top', 'bottom']}
                style={styles.modalOverlay}
                testID={testID}
            >
                <TileScreenHeader
                    backAccessibilityLabel="Close signature modal"
                    backIcon="close"
                    backTestID={`${testID}-close`}
                    context={
                        [jobReference, clientName]
                            .filter(Boolean)
                            .join(' · ') || undefined
                    }
                    onBack={onClose}
                    title="Complete job"
                />
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.modalContent}
                    testID={`${testID}-keyboard-view`}
                >
                    <ScrollView
                        contentContainerStyle={styles.scrollContent}
                        keyboardShouldPersistTaps="handled"
                    >
                        {/* Signer Info Form */}
                        <View style={styles.formSection}>
                            {allowNoClient ? (
                                <NoClientOption
                                    checked={noClient}
                                    onChangeReason={setNoClientReason}
                                    onToggle={() => setNoClient((v) => !v)}
                                    reason={noClientReason}
                                    testID={testID}
                                />
                            ) : null}
                            {skipSignOff ? null : (
                                <>
                                    <View style={styles.labelRow}>
                                        <Text style={styles.label}>
                                            Signer full name
                                        </Text>
                                        <Text style={styles.note}>
                                            Required
                                        </Text>
                                    </View>
                                    <TextInput
                                        accessibilityLabel="Signer full name"
                                        onChangeText={setSignerName}
                                        placeholder="e.g. John Doe"
                                        placeholderTextColor={theme.textMuted}
                                        style={styles.input}
                                        value={signerName}
                                        testID={`${testID}-name-input`}
                                    />

                                    <View style={styles.labelRow}>
                                        <Text style={styles.label}>
                                            Signer role
                                        </Text>
                                        <Text style={styles.note}>
                                            Optional
                                        </Text>
                                    </View>
                                    <TextInput
                                        accessibilityLabel="Signer role"
                                        onChangeText={setSignerRole}
                                        placeholder="e.g. Site Supervisor / Project Manager"
                                        placeholderTextColor={theme.textMuted}
                                        style={styles.input}
                                        value={signerRole}
                                        testID={`${testID}-role-input`}
                                    />
                                </>
                            )}

                            <View style={styles.labelRow}>
                                <Text style={styles.label}>Work summary</Text>
                                <Text style={styles.note}>
                                    {requireWorkSummary
                                        ? 'Required'
                                        : 'Optional'}
                                </Text>
                            </View>
                            <TextInput
                                accessibilityLabel="Work summary"
                                multiline
                                numberOfLines={2}
                                onChangeText={setWorkSummary}
                                placeholder="Brief overview of completed operational tasks"
                                placeholderTextColor={theme.textMuted}
                                style={[styles.input, { minHeight: 60 }]}
                                value={workSummary}
                                testID={`${testID}-summary-input`}
                            />

                            <View style={styles.labelRow}>
                                <Text style={styles.label}>Ending meter</Text>
                                <Text style={styles.note}>Optional</Text>
                            </View>
                            <View
                                style={{
                                    flexDirection: 'row',
                                    gap: 8,
                                    marginBottom: 6,
                                }}
                            >
                                <Pressable
                                    accessibilityLabel="Select Odometer (km)"
                                    accessibilityRole="button"
                                    accessibilityState={{
                                        selected: meterType === 'odometer_km',
                                    }}
                                    onPress={() => setMeterType('odometer_km')}
                                    style={[
                                        styles.canvasActionBtn,
                                        meterType === 'odometer_km' &&
                                            styles.meterSelected,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.canvasActionText,
                                            meterType === 'odometer_km' &&
                                                styles.meterSelectedText,
                                        ]}
                                    >
                                        Odometer (km)
                                    </Text>
                                </Pressable>
                                <Pressable
                                    accessibilityLabel="Select Engine Hours"
                                    accessibilityRole="button"
                                    accessibilityState={{
                                        selected: meterType === 'engine_hours',
                                    }}
                                    onPress={() => setMeterType('engine_hours')}
                                    style={[
                                        styles.canvasActionBtn,
                                        meterType === 'engine_hours' &&
                                            styles.meterSelected,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.canvasActionText,
                                            meterType === 'engine_hours' &&
                                                styles.meterSelectedText,
                                        ]}
                                    >
                                        Engine hours (hrs)
                                    </Text>
                                </Pressable>
                            </View>
                            <TextInput
                                accessibilityLabel="Ending meter reading"
                                keyboardType="numeric"
                                onChangeText={setEndingMeterValue}
                                placeholder={
                                    meterType === 'odometer_km'
                                        ? 'e.g. 50125.5 km'
                                        : 'e.g. 1420.5 hrs'
                                }
                                placeholderTextColor={theme.textMuted}
                                style={styles.input}
                                value={endingMeterValue}
                                testID={`${testID}-meter-input`}
                            />
                        </View>

                        {/* Signature Drawing Canvas Area */}
                        {skipSignOff ? null : (
                            <View style={styles.canvasSection}>
                                <View style={styles.canvasHeader}>
                                    <Text style={styles.label}>
                                        Client signature
                                    </Text>
                                    <View style={styles.canvasActions}>
                                        <Pressable
                                            accessibilityLabel="Undo last signature stroke"
                                            accessibilityRole="button"
                                            disabled={strokes.length === 0}
                                            onPress={handleUndo}
                                            style={({ pressed }) => [
                                                styles.canvasActionBtn,
                                                strokes.length === 0 &&
                                                    styles.btnDisabled,
                                                pressed && styles.pressed,
                                            ]}
                                            testID={`${testID}-undo`}
                                        >
                                            <Text
                                                style={styles.canvasActionText}
                                            >
                                                Undo
                                            </Text>
                                        </Pressable>
                                        <Pressable
                                            accessibilityLabel="Clear signature"
                                            accessibilityRole="button"
                                            disabled={strokes.length === 0}
                                            onPress={handleClear}
                                            style={({ pressed }) => [
                                                styles.canvasActionBtn,
                                                strokes.length === 0 &&
                                                    styles.btnDisabled,
                                                pressed && styles.pressed,
                                            ]}
                                            testID={`${testID}-clear`}
                                        >
                                            <Text
                                                style={styles.canvasActionText}
                                            >
                                                Clear
                                            </Text>
                                        </Pressable>
                                    </View>
                                </View>

                                <View
                                    accessible
                                    accessibilityHint="Draw client signature with your finger"
                                    accessibilityLabel={
                                        hasSignature
                                            ? `Client signature pad, ${strokes.length} stroke${strokes.length === 1 ? '' : 's'} captured`
                                            : 'Client signature pad, empty'
                                    }
                                    {...panResponder.panHandlers}
                                    style={styles.canvas}
                                    testID={`${testID}-canvas`}
                                >
                                    {strokes.length === 0 ? (
                                        <View
                                            pointerEvents="none"
                                            style={styles.canvasPlaceholder}
                                        >
                                            <Icon
                                                name="signature"
                                                size={22}
                                                color={theme.textMuted}
                                            />
                                            <Text
                                                style={styles.placeholderText}
                                            >
                                                Sign on the line above
                                            </Text>
                                        </View>
                                    ) : null}

                                    {/* Render Stroke Points */}
                                    {strokes.map((stroke, strokeIdx) => (
                                        <React.Fragment
                                            key={`stroke-${strokeIdx}`}
                                        >
                                            {stroke.map((point, pointIdx) => (
                                                <View
                                                    key={`pt-${strokeIdx}-${pointIdx}`}
                                                    style={[
                                                        styles.strokePoint,
                                                        {
                                                            left: point.x - 2,
                                                            top: point.y - 2,
                                                        },
                                                    ]}
                                                />
                                            ))}
                                        </React.Fragment>
                                    ))}

                                    <View style={styles.signatureLine} />
                                </View>
                            </View>
                        )}
                    </ScrollView>
                    {/* Confirmation & Submission */}
                    <View style={styles.footerSection}>
                        {skipSignOff ? null : (
                            <Text style={styles.legalNotice}>
                                By signing, the client representative confirms
                                the dispatched tasks and crane operations were
                                completed safely and to site requirements.
                            </Text>
                        )}

                        <View style={styles.actionRow}>
                            <Pressable
                                accessibilityLabel="Cancel signature"
                                accessibilityRole="button"
                                onPress={onClose}
                                style={({ pressed }) => [
                                    styles.cancelButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`${testID}-cancel`}
                            >
                                <Text style={styles.cancelButtonText}>
                                    Cancel
                                </Text>
                            </Pressable>

                            <Pressable
                                accessibilityLabel="Confirm signature and complete job"
                                accessibilityRole="button"
                                accessibilityState={{
                                    disabled: !canSubmit,
                                }}
                                disabled={!canSubmit}
                                onPress={handleSubmit}
                                style={({ pressed }) => [
                                    styles.submitButton,
                                    !canSubmit && styles.submitButtonDisabled,
                                    pressed && canSubmit && styles.pressed,
                                ]}
                                testID={`${testID}-submit`}
                            >
                                <Icon
                                    name="check"
                                    size={18}
                                    color={
                                        canSubmit
                                            ? theme.surfaceDark
                                            : theme.textMuted
                                    }
                                />
                                <Text
                                    style={[
                                        styles.submitButtonText,
                                        !canSubmit &&
                                            styles.submitButtonTextDisabled,
                                    ]}
                                >
                                    {skipSignOff
                                        ? 'Complete job'
                                        : 'Sign & complete job'}
                                </Text>
                            </Pressable>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </SafeAreaView>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        modalOverlay: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        modalContent: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        scrollContent: {
            paddingBottom: 24,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        formSection: {
            gap: 6,
            marginVertical: 14,
        },
        label: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
            marginTop: 4,
        },
        labelRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        // A chosen meter is filled with ink, like every other segment.
        meterSelected: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        meterSelectedText: {
            color: theme.selectionText,
            fontWeight: '700',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 52,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        canvasSection: {
            marginTop: 8,
        },
        canvasHeader: {
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 8,
        },
        canvasActions: {
            flexDirection: 'row',
            gap: 8,
        },
        canvasActionBtn: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        btnDisabled: {
            opacity: 0.4,
        },
        canvasActionText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
        },
        canvas: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            height: 200,
            overflow: 'hidden',
            position: 'relative',
            width: '100%',
        },
        canvasPlaceholder: {
            alignItems: 'center',
            bottom: 0,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            left: 0,
            position: 'absolute',
            right: 0,
            top: 0,
        },
        placeholderText: {
            color: theme.textMuted,
            fontSize: 14,
            fontWeight: '500',
        },
        strokePoint: {
            backgroundColor: theme.textPrimary,
            borderRadius: 3,
            height: 5,
            position: 'absolute',
            width: 5,
        },
        signatureLine: {
            backgroundColor: theme.border,
            bottom: 36,
            height: 1,
            left: 16,
            position: 'absolute',
            right: 16,
        },
        footerSection: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 12,
            paddingBottom: 16,
            paddingHorizontal: 16,
            paddingTop: 12,
        },
        legalNotice: {
            color: theme.textSecondary,
            fontSize: 12,
            lineHeight: 17,
        },
        actionRow: {
            flexDirection: 'row',
            gap: 12,
        },
        cancelButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 56,
        },
        cancelButtonText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        submitButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 2,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 16,
        },
        submitButtonDisabled: {
            backgroundColor: theme.border,
            opacity: 0.6,
        },
        submitButtonText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        submitButtonTextDisabled: {
            color: theme.textMuted,
        },
        pressed: {
            opacity: 0.75,
            transform: [{ scale: 0.985 }],
        },
    });
