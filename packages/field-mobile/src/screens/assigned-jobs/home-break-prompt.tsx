import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { styles } from './assigned-jobs-styles';
import type { AssignedJobsScreenState } from './use-assigned-jobs-screen';

export function HomeBreakPrompt({ state }: { state: AssignedJobsScreenState }) {
    const { onChangeDutyStatus, onOpenHos, isDarkHud, hosCompliance } = state;

    return (
        <>
            {/* DOLE 4.5-Hour Continuous Operation Rest Prompter Banner */}
            {hosCompliance.breakSuggestion ? (
                <View
                    accessibilityRole="alert"
                    style={[
                        styles.doleContinuousRestBanner,
                        hosCompliance.isContinuousRestRequired &&
                            styles.doleContinuousRestRequiredBanner,
                        isDarkHud && styles.darkDoleContinuousRestBanner,
                    ]}
                    testID="dole-continuous-rest-banner"
                >
                    <View style={styles.doleContinuousRestContent}>
                        <View style={styles.doleContinuousRestHeader}>
                            <Icon
                                color={
                                    hosCompliance.isContinuousRestRequired
                                        ? isDarkHud
                                            ? '#F59E0B'
                                            : '#B45309'
                                        : isDarkHud
                                          ? '#38BDF8'
                                          : '#0284C7'
                                }
                                name="clock"
                                size={18}
                            />
                            <Text
                                style={[
                                    styles.doleContinuousRestTitle,
                                    isDarkHud &&
                                        styles.darkDoleContinuousRestTitle,
                                ]}
                            >
                                {hosCompliance.breakSuggestion.title}
                            </Text>
                            <View
                                style={[
                                    styles.continuousPill,
                                    isDarkHud && styles.darkContinuousPill,
                                ]}
                                testID="dole-continuous-counter-pill"
                            >
                                <Text
                                    style={[
                                        styles.continuousPillText,
                                        isDarkHud &&
                                            styles.darkContinuousPillText,
                                    ]}
                                >
                                    {hosCompliance.continuousCounterLabel}
                                </Text>
                            </View>
                        </View>
                        <Text
                            style={[
                                styles.doleContinuousRestMessage,
                                isDarkHud &&
                                    styles.darkDoleContinuousRestMessage,
                            ]}
                        >
                            {hosCompliance.breakSuggestion.message}
                        </Text>
                    </View>
                    <Pressable
                        accessibilityLabel={
                            hosCompliance.breakSuggestion.actionLabel
                        }
                        accessibilityRole="button"
                        onPress={() => {
                            if (onChangeDutyStatus) {
                                onChangeDutyStatus('on_break');
                            } else {
                                onOpenHos?.();
                            }
                        }}
                        style={({ pressed }) => [
                            styles.doleContinuousRestBtn,
                            isDarkHud && styles.darkDoleContinuousRestBtn,
                            pressed && styles.pressed,
                        ]}
                        testID="dole-continuous-break-btn"
                    >
                        <Text
                            style={[
                                styles.doleContinuousRestBtnText,
                                isDarkHud &&
                                    styles.darkDoleContinuousRestBtnText,
                            ]}
                        >
                            {hosCompliance.breakSuggestion.actionLabel}
                        </Text>
                    </Pressable>
                </View>
            ) : null}
        </>
    );
}
