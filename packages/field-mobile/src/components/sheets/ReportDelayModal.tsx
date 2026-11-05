import React, { useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type {
    DelayContextType,
    DelayReasonCode,
    DispatchJob,
    ReportDelayPayload,
} from '../../types/index';
import { Icon } from '../common/Icon';
import { TileScreenHeader } from '../layout/tile-screen-header';
import { DelayChoiceChip, DelayReasonCard } from './report-delay/delay-options';
import {
    ESTIMATE_OPTIONS,
    ON_SITE_REASONS,
    TRANSIT_REASONS,
} from './report-delay/delay-reasons';
import { DvirDefectNotice } from './report-delay/dvir-defect-notice';

export interface ReportDelayModalProps {
    visible: boolean;
    job: DispatchJob;
    initialContext?: DelayContextType;
    onClose: () => void;
    onSubmit: (payload: ReportDelayPayload) => Promise<void> | void;
    onNavigateDvir?: () => void;
}

/** A field's question, with Required or Optional beside it when it says. */
const FieldLabel: React.FC<{
    title: string;
    note?: string;
    spaced?: boolean;
}> = ({ title, note, spaced = false }) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={[styles.labelRow, spaced && styles.sectionMargin]}>
            <Text accessibilityRole="header" style={styles.sectionHeading}>
                {title}
            </Text>
            {note ? <Text style={styles.labelNote}>{note}</Text> : null}
        </View>
    );
};

export const ReportDelayModal: React.FC<ReportDelayModalProps> = ({
    visible,
    job,
    initialContext,
    onClose,
    onSubmit,
    onNavigateDvir,
}) => {
    const insets = useSafeAreaInsets();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    const defaultContext: DelayContextType = useMemo(() => {
        if (initialContext) {
            return initialContext;
        }

        return job.status?.value === 'en_route' ? 'transit' : 'on_site';
    }, [initialContext, job.status?.value]);

    const initialAssetId = useMemo(() => {
        if (job.asset_assignments && job.asset_assignments.length === 1) {
            return job.asset_assignments[0].operational_asset_id;
        }

        return null;
    }, [job.asset_assignments]);

    const [context, setContext] = useState<DelayContextType>(defaultContext);
    const [selectedReason, setSelectedReason] =
        useState<DelayReasonCode | null>(null);
    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(
        initialAssetId,
    );
    const [estimatedMinutes, setEstimatedMinutes] = useState<number | null>(30);
    const [notes, setNotes] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submitInFlightRef = useRef(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const reasons = context === 'transit' ? TRANSIT_REASONS : ON_SITE_REASONS;

    const selectContext = (next: DelayContextType) => {
        setContext(next);
        setSelectedReason(null);
    };

    const handleSubmit = async () => {
        if (submitInFlightRef.current) {
            return;
        }

        if (!selectedReason) {
            setErrorMsg('Please select a delay reason.');

            return;
        }

        setErrorMsg(null);
        submitInFlightRef.current = true;
        setIsSubmitting(true);

        try {
            const payload: ReportDelayPayload = {
                dispatch_job_id: job.id,
                operational_asset_id: selectedAssetId,
                context,
                reason: selectedReason,
                estimated_minutes: estimatedMinutes,
                notes: notes.trim() !== '' ? notes.trim() : null,
                job_version: job.version,
                reported_at: new Date().toISOString(),
            };

            await onSubmit(payload);
            onClose();
        } catch (err: unknown) {
            const message =
                err instanceof Error ? err.message : 'Failed to report delay.';
            setErrorMsg(message);
        } finally {
            submitInFlightRef.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <Modal
            accessibilityViewIsModal
            animationType="slide"
            onRequestClose={isSubmitting ? () => undefined : onClose}
            visible={visible}
        >
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.overlay}
                testID="report-delay-modal"
            >
                <View
                    accessibilityViewIsModal
                    style={[
                        styles.sheetContainer,
                        {
                            paddingBottom: Math.max(insets.bottom, 16),
                            paddingTop: insets.top,
                        },
                    ]}
                    testID="report-delay-sheet"
                >
                    <TileScreenHeader
                        backAccessibilityHint="Closes without reporting"
                        backAccessibilityLabel="Close delay modal"
                        backIcon="close"
                        backTestID="close-delay-btn"
                        context={`${job.reference} · ${job.title}`}
                        onBack={isSubmitting ? undefined : onClose}
                        testID="report-delay-header"
                        title="Report a delay"
                    />

                    <ScrollView
                        contentContainerStyle={styles.scrollContent}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                    >
                        <FieldLabel title="Where are you?" />
                        <View accessibilityRole="radiogroup" style={styles.row}>
                            <DelayChoiceChip
                                accessibilityLabel="Transit Stage Delay"
                                grow
                                tall
                                icon="truck"
                                isSelected={context === 'transit'}
                                label="Driving"
                                onPress={() => selectContext('transit')}
                                testID="context-transit-btn"
                            />
                            <DelayChoiceChip
                                accessibilityLabel="On-Site Stage Delay"
                                grow
                                tall
                                icon="pin"
                                isSelected={context === 'on_site'}
                                label="On site"
                                onPress={() => selectContext('on_site')}
                                testID="context-on_site-btn"
                            />
                        </View>

                        {job.asset_assignments &&
                        job.asset_assignments.length > 1 ? (
                            <View style={styles.sectionMargin}>
                                <FieldLabel title="Which unit?" />
                                <ScrollView
                                    accessibilityRole="radiogroup"
                                    contentContainerStyle={styles.row}
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                >
                                    <DelayChoiceChip
                                        accessibilityLabel="Apply delay to entire dispatch job"
                                        isSelected={selectedAssetId === null}
                                        label="Whole job"
                                        onPress={() => setSelectedAssetId(null)}
                                        testID="asset-chip-whole-job"
                                    />
                                    {job.asset_assignments.map((assignment) => (
                                        <DelayChoiceChip
                                            accessibilityLabel={`Apply delay to ${assignment.asset_code}, ${assignment.asset_name}`}
                                            isSelected={
                                                selectedAssetId ===
                                                assignment.operational_asset_id
                                            }
                                            key={assignment.id}
                                            label={`${assignment.asset_code} (${assignment.asset_name})`}
                                            onPress={() =>
                                                setSelectedAssetId(
                                                    assignment.operational_asset_id,
                                                )
                                            }
                                            testID={`asset-chip-${assignment.operational_asset_id}`}
                                        />
                                    ))}
                                </ScrollView>
                            </View>
                        ) : null}

                        <FieldLabel note="Required" spaced title="Reason" />
                        <View
                            accessibilityRole="radiogroup"
                            style={styles.reasonsList}
                        >
                            {reasons.map((option, index) => (
                                <DelayReasonCard
                                    divided={index > 0}
                                    isSelected={selectedReason === option.code}
                                    key={option.code}
                                    onSelect={() =>
                                        setSelectedReason(option.code)
                                    }
                                    option={option}
                                />
                            ))}
                        </View>

                        {selectedReason === 'equipment_issue' ? (
                            <DvirDefectNotice
                                onOpenDvir={
                                    onNavigateDvir
                                        ? () => {
                                              onClose();
                                              onNavigateDvir();
                                          }
                                        : undefined
                                }
                            />
                        ) : null}

                        <FieldLabel spaced title="How late?" />
                        <View
                            accessibilityRole="radiogroup"
                            style={styles.minutesRow}
                        >
                            {ESTIMATE_OPTIONS.map((mins) => (
                                <DelayChoiceChip
                                    accessibilityLabel={`${mins} minute estimated impact`}
                                    grid
                                    isSelected={estimatedMinutes === mins}
                                    key={mins}
                                    label={`+${mins}m`}
                                    onPress={() => setEstimatedMinutes(mins)}
                                    testID={`minute-chip-${mins}`}
                                />
                            ))}
                        </View>

                        <FieldLabel note="Optional" spaced title="Notes" />
                        <TextInput
                            accessibilityLabel="Delay details and notes"
                            multiline
                            numberOfLines={3}
                            onChangeText={setNotes}
                            placeholder="Root cause, expected fix, or site hold details"
                            placeholderTextColor={theme.textSecondary}
                            style={styles.notesInput}
                            testID="delay-notes-input"
                            value={notes}
                        />

                        {errorMsg ? (
                            <View
                                accessibilityLiveRegion="assertive"
                                accessibilityRole="alert"
                                style={styles.errorBox}
                                testID="delay-error"
                            >
                                <Icon
                                    color={theme.hazardRedText}
                                    name="alert"
                                    size={16}
                                />
                                <Text style={styles.errorText}>{errorMsg}</Text>
                            </View>
                        ) : null}
                    </ScrollView>

                    <View style={styles.actionRow}>
                        <Pressable
                            accessibilityLabel="Cancel delay report"
                            accessibilityRole="button"
                            accessibilityState={{ disabled: isSubmitting }}
                            disabled={isSubmitting}
                            onPress={onClose}
                            style={({ pressed }) => [
                                styles.cancelBtn,
                                pressed && styles.pressed,
                            ]}
                            testID="cancel-delay-btn"
                        >
                            <Text style={styles.cancelBtnText}>Cancel</Text>
                        </Pressable>

                        <Pressable
                            accessibilityLabel="Submit delay report to dispatch"
                            accessibilityRole="button"
                            accessibilityState={{
                                busy: isSubmitting,
                                disabled: isSubmitting,
                            }}
                            disabled={isSubmitting}
                            onPress={handleSubmit}
                            style={({ pressed }) => [
                                styles.submitBtn,
                                isSubmitting && styles.submitBtnDisabled,
                                pressed && styles.pressed,
                            ]}
                            testID="submit-delay-btn"
                        >
                            {isSubmitting ? (
                                <ActivityIndicator
                                    color={theme.surfaceDark}
                                    size="small"
                                />
                            ) : (
                                <Text style={styles.submitBtnText}>
                                    Report to dispatch
                                </Text>
                            )}
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        overlay: {
            flex: 1,
        },
        sheetContainer: {
            backgroundColor: theme.surface,
            flex: 1,
        },
        scrollContent: {
            paddingBottom: 24,
            paddingHorizontal: 16,
            paddingTop: 24,
        },
        labelRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            gap: 8,
            marginBottom: 8,
        },
        sectionHeading: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        labelNote: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        sectionMargin: {
            marginTop: 24,
        },
        row: {
            flexDirection: 'row',
            gap: 8,
        },
        // One grouped surface; the rows draw their own inset dividers.
        reasonsList: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        minutesRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
        },
        notesInput: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 96,
            padding: 12,
            textAlignVertical: 'top',
        },
        errorBox: {
            alignItems: 'center',
            backgroundColor: theme.hazardRedLight,
            borderColor: theme.hazardRed,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            marginTop: 16,
            padding: 12,
        },
        errorText: {
            color: theme.hazardRedText,
            flexShrink: 1,
            fontSize: 14,
            fontWeight: '500',
        },
        actionRow: {
            alignItems: 'center',
            borderTopColor: theme.border,
            borderTopWidth: 1,
            flexDirection: 'row',
            gap: 12,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        cancelBtn: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        cancelBtnText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        submitBtn: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 2,
            justifyContent: 'center',
            minHeight: 56,
        },
        submitBtnDisabled: {
            opacity: 0.6,
        },
        submitBtnText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
