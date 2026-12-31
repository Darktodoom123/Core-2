import { Pressable, Text, View } from 'react-native';
import {
    EmergencyContactActions,
    withEmergencyFallback,
} from './emergency-contact-actions';
import { SosCancelWindow } from './sos-cancel-window';
import { SosHoldButton } from './sos-hold-button';
import type { EmergencySosSheetState } from './use-emergency-sos-sheet';

function FailedActions({ state }: { state: EmergencySosSheetState }) {
    const { sosEnabled, onClose, onRetryFailed, onDismissFailed, styles } =
        state;

    return (
        <View style={styles.failedActionsRow}>
            {onRetryFailed && sosEnabled !== false ? (
                <Pressable
                    accessibilityLabel="Retry Emergency SOS"
                    accessibilityRole="button"
                    onPress={onRetryFailed}
                    style={({ pressed }) => [
                        styles.failedActionPrimary,
                        pressed && styles.pressed,
                    ]}
                    testID="sos-retry-btn"
                >
                    <Text style={styles.failedActionPrimaryText}>Retry</Text>
                </Pressable>
            ) : null}
            <Pressable
                accessibilityLabel="Dismiss Emergency SOS error"
                accessibilityRole="button"
                onPress={onDismissFailed ?? onClose}
                style={({ pressed }) => [
                    styles.failedActionSecondary,
                    pressed && styles.pressed,
                ]}
                testID="sos-dismiss-btn"
            >
                <Text style={styles.failedActionSecondaryText}>Dismiss</Text>
            </Pressable>
        </View>
    );
}

/**
 * The hold control is always here, whatever happened to the last alert, so an
 * operator can raise SOS at once. Only the cancel window takes its place for
 * five seconds, and a company that turned SOS off shows the contacts instead.
 */
export function SosSheetFooter({ state }: { state: EmergencySosSheetState }) {
    const {
        deliveryState,
        sosEnabled,
        isOnline,
        actions,
        onClose,
        onDone,
        onCancelAlert,
        styles,
        holdProgress,
        isActivating,
        isHolding,
        cancelUntil,
        isSosDisabled,
        isFailedState,
        isPreparing,
        isTerminalState,
        isAlertOut,
        isRepeatPress,
        closeCancelWindow,
        handleCancelAlert,
        startHold,
        endHold,
        handleAccessibilityAction,
        secondsLeft,
    } = state;

    return (
        <>
            {cancelUntil !== null && onCancelAlert && !isFailedState ? (
                <SosCancelWindow
                    isRepeat={isRepeatPress}
                    isSavedOffline={deliveryState === 'not_delivered_offline'}
                    onCancel={handleCancelAlert}
                    onExpire={closeCancelWindow}
                    until={cancelUntil}
                />
            ) : isSosDisabled ? (
                <EmergencyContactActions
                    actions={withEmergencyFallback(actions)}
                />
            ) : (
                <>
                    {isFailedState ? <FailedActions state={state} /> : null}
                    {isTerminalState ? (
                        <Pressable
                            accessibilityLabel="Close Emergency SOS"
                            accessibilityRole="button"
                            onPress={onDone ?? onClose}
                            style={({ pressed }) => [
                                styles.done,
                                pressed && styles.pressed,
                            ]}
                            testID="sos-done-btn"
                        >
                            <Text style={styles.doneText}>Done</Text>
                        </Pressable>
                    ) : null}
                    {sosEnabled !== false ? (
                        <SosHoldButton
                            isActivating={isActivating}
                            isHolding={isHolding}
                            isRepeat={isAlertOut}
                            onAccessibilityAction={handleAccessibilityAction}
                            onPressIn={startHold}
                            onPressOut={endHold}
                            progress={holdProgress}
                            secondsLeft={secondsLeft}
                        />
                    ) : null}
                    {isPreparing ? (
                        <Text
                            style={[
                                styles.hint,
                                isOnline === false && styles.hintAlert,
                            ]}
                        >
                            {isOnline === false
                                ? 'No signal. The alert will be saved and sent automatically when you reconnect.'
                                : "A quick tap won't send. You can cancel for 5 s after it goes."}
                        </Text>
                    ) : null}
                    {deliveryState !== 'preparing' && !isTerminalState ? (
                        <EmergencyContactActions
                            actions={withEmergencyFallback(actions)}
                            muted={deliveryState === 'acknowledged'}
                        />
                    ) : null}
                </>
            )}
        </>
    );
}
