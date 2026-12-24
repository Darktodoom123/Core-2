import React, {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    AccessibilityInfo,
    Animated,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    Vibration,
    View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { usePlaceName } from '../../services/placeNames';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type {
    ActivateSosIncidentPayload,
    DispatchJob,
    SosDeliveryState,
    SosEmergencyAction,
    SosIncident,
    SosIncidentCategory,
    SosLocationSnapshot,
} from '../../types/index';
import { Icon } from '../common/Icon';
import { ListRow, ListSurface } from '../common/list-row';
import {
    EmergencyContactActions,
    withEmergencyFallback,
} from './emergency-contact-actions';
import { SOS_CANCEL_WINDOW_MS, SosCancelWindow } from './sos-cancel-window';
import {
    EMERGENCY_CATEGORIES,
    SosCategorySelector,
    SITUATION_CHIPS,
} from './sos-category-selector';
import { SOS_BAND_COPY, sosDetailsRoute, sosNextSteps } from './sos-copy';
import type { SosSentState } from './sos-copy';
import { SosHoldButton } from './sos-hold-button';
import { LOCATION_REFRESH_MS, preferLocationFix } from './sos-location';
import { SosReadySummary } from './sos-ready-summary';
import { SosStatusBand } from './sos-status-band';

const HOLD_DURATION_MS = 2_000;
const HOLD_TICK_MS = 50;
export interface EmergencySosSheetProps {
    visible: boolean;
    jobs: DispatchJob[];
    activeIncident?: SosIncident | null;
    deliveryState: SosDeliveryState;
    sosEnabled?: boolean;
    errorMessage?: string | null;
    isOnline: boolean | null;
    actions: SosEmergencyAction[];
    onClose: () => void;
    onDone?: () => void;
    onRetryFailed?: () => void;
    onDismissFailed?: () => void;
    onActivate: (payload: ActivateSosIncidentPayload) => Promise<void>;
    onClassify: (category: SosIncidentCategory, note?: string) => Promise<void>;
    /** Calls off a false alarm during the short window after sending. */
    onCancelAlert?: () => Promise<void>;
    onGetLocation?: () => Promise<{
        latitude: number;
        longitude: number;
        accuracyMetres?: number | null;
        observedAt?: string | null;
    } | null>;
}

export const EmergencySosSheet: React.FC<EmergencySosSheetProps> = ({
    visible,
    jobs,
    activeIncident,
    deliveryState,
    sosEnabled = true,
    errorMessage = null,
    isOnline,
    actions = [],
    onClose,
    onDone,
    onRetryFailed,
    onDismissFailed,
    onActivate,
    onClassify,
    onCancelAlert,
    onGetLocation,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [cachedLocation, setCachedLocation] =
        useState<SosLocationSnapshot | null>(null);
    const [locationFailed, setLocationFailed] = useState(false);
    const [selectedJobId, setSelectedJobId] = useState<number | null>(
        jobs[0]?.id ?? null,
    );
    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(
        jobs[0]?.asset_assignments?.[0]?.operational_asset_id ?? null,
    );
    const [selectedCategory, setSelectedCategory] =
        useState<SosIncidentCategory>(
            activeIncident?.category ?? 'unclassified',
        );
    const [selectedChips, setSelectedChips] = useState<string[]>([]);
    const [situationNote, setSituationNote] = useState<string>(
        activeIncident?.worker_note ?? activeIncident?.note ?? '',
    );
    const [isUpdatingNote, setIsUpdatingNote] = useState(false);
    const [detailsError, setDetailsError] = useState<string | null>(null);
    const [holdProgress, setHoldProgress] = useState(0);
    const [isActivating, setIsActivating] = useState(false);
    const [isHolding, setIsHolding] = useState(false);
    const [cancelUntil, setCancelUntil] = useState<number | null>(null);
    const [escalationNow, setEscalationNow] = useState(() => Date.now());
    const [reduceMotion, setReduceMotion] = useState(false);
    const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const holdCompletedRef = useRef(false);
    const contextInitializedRef = useRef(jobs.length > 0);
    const [pulse] = useState(() => new Animated.Value(1));

    const selectedJob = useMemo(
        () => jobs.find((job) => job.id === selectedJobId) ?? null,
        [jobs, selectedJobId],
    );
    const selectedAssetCode =
        selectedJob?.asset_assignments?.find(
            (assignment) => assignment.operational_asset_id === selectedAssetId,
        )?.asset_code ?? null;
    const jobContextLabel = selectedJob
        ? `${selectedJob.reference}${selectedAssetCode ? ` · ${selectedAssetCode}` : ''}`
        : null;

    const locationStatus: 'ready' | 'locating' | 'unavailable' = cachedLocation
        ? 'ready'
        : onGetLocation && !locationFailed
          ? 'locating'
          : 'unavailable';
    const nearestPlace = usePlaceName(
        cachedLocation?.latitude,
        cachedLocation?.longitude,
    );
    const accuracyText =
        cachedLocation?.accuracy_metres != null
            ? `±${Math.round(cachedLocation.accuracy_metres)} m`
            : null;
    const locationLabel =
        locationStatus === 'ready'
            ? nearestPlace.status === 'resolved'
                ? [nearestPlace.primary, accuracyText]
                      .filter(Boolean)
                      .join(' · ')
                : accuracyText
                  ? `GPS ${accuracyText}`
                  : 'GPS locked'
            : locationStatus === 'locating'
              ? 'Locating…'
              : 'No GPS fix';

    const [awaitingDelivery, setAwaitingDelivery] = useState(false);

    useEffect(() => {
        if (!visible) {
            queueMicrotask(() => {
                setAwaitingDelivery(false);
                setCancelUntil(null);
                setDetailsError(null);
            });
        }
    }, [visible]);

    useEffect(() => {
        if (activeIncident || deliveryState !== 'preparing') {
            queueMicrotask(() => {
                setAwaitingDelivery(false);
            });
        }
    }, [activeIncident, deliveryState]);

    const hasTerminalIncident =
        activeIncident?.status === 'resolved' ||
        activeIncident?.status === 'cancelled';
    const isSosDisabled =
        sosEnabled === false &&
        !activeIncident &&
        deliveryState === 'preparing';
    const isFailedState = !activeIncident && deliveryState === 'failed';
    const isPreparing =
        !activeIncident &&
        deliveryState === 'preparing' &&
        !isActivating &&
        !awaitingDelivery;
    const isTerminalState =
        hasTerminalIncident ||
        deliveryState === 'resolved' ||
        deliveryState === 'cancelled';
    const beacon =
        deliveryState !== 'preparing' ? SOS_BAND_COPY[deliveryState] : null;
    const beaconIsLive =
        beacon !== null &&
        (beacon.tone === 'critical' || beacon.tone === 'pending') &&
        !isTerminalState &&
        !isFailedState;

    useEffect(() => {
        if (activeIncident?.category) {
            const category = activeIncident.category;

            queueMicrotask(() => {
                setSelectedCategory(category);
            });
        }

        if (activeIncident?.worker_note || activeIncident?.note) {
            const note =
                activeIncident.worker_note || activeIncident.note || '';

            queueMicrotask(() => {
                setSituationNote((prev) => prev || note);
            });
        }
    }, [
        activeIncident?.category,
        activeIncident?.note,
        activeIncident?.worker_note,
    ]);

    useEffect(() => {
        if (!visible || !onGetLocation || activeIncident) {
            return;
        }

        let isMounted = true;
        let inFlight = false;

        // Keep the fix current while the operator fills in details, so the
        // alert carries where they are now, not where they opened the sheet.
        const refresh = () => {
            if (inFlight) {
                return;
            }

            inFlight = true;
            void onGetLocation()
                .then((loc) => {
                    if (!isMounted) {
                        return;
                    }

                    if (loc) {
                        const next: SosLocationSnapshot = {
                            latitude: loc.latitude,
                            longitude: loc.longitude,
                            accuracy_metres: loc.accuracyMetres ?? null,
                            captured_at:
                                loc.observedAt ?? new Date().toISOString(),
                        };
                        setCachedLocation((previous) =>
                            preferLocationFix(previous, next),
                        );
                        setLocationFailed(false);
                    } else {
                        setLocationFailed(true);
                    }
                })
                .catch(() => {
                    // Pre-warming is opportunistic; errors will not block emergency broadcast
                    if (isMounted) {
                        setLocationFailed(true);
                    }
                })
                .finally(() => {
                    inFlight = false;
                });
        };

        refresh();
        const timer = setInterval(refresh, LOCATION_REFRESH_MS);

        return () => {
            isMounted = false;
            clearInterval(timer);
        };
    }, [activeIncident, onGetLocation, visible]);

    useEffect(() => {
        if (!beaconIsLive || reduceMotion) {
            pulse.setValue(1);

            return;
        }

        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, {
                    duration: 700,
                    toValue: 0.25,
                    useNativeDriver: true,
                }),
                Animated.timing(pulse, {
                    duration: 700,
                    toValue: 1,
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();

        return () => {
            loop.stop();
        };
    }, [beaconIsLive, pulse, reduceMotion]);

    const handleToggleChip = useCallback(
        (chipId: string) => {
            const prevChips = selectedChips;
            const prevNote = situationNote;
            const isCurrentlySelected = selectedChips.includes(chipId);
            const nextChips = isCurrentlySelected
                ? selectedChips.filter((id) => id !== chipId)
                : [...selectedChips, chipId];
            setSelectedChips(nextChips);
            setDetailsError(null);

            const chip = SITUATION_CHIPS.find((c) => c.id === chipId);

            if (chip && !isCurrentlySelected) {
                const tag = `[${chip.tag}]`;
                const updated = situationNote.includes(tag)
                    ? situationNote
                    : situationNote.trim()
                      ? `${situationNote.trim()} ${tag}`
                      : tag;

                setSituationNote(updated);

                if (activeIncident && !hasTerminalIncident) {
                    void onClassify(selectedCategory, updated).catch(
                        (error: unknown) => {
                            setSelectedChips(prevChips);
                            setSituationNote(prevNote);
                            setDetailsError(
                                error instanceof Error && error.message
                                    ? error.message
                                    : 'Could not update emergency details. Please try again.',
                            );
                        },
                    );
                }
            }
        },
        [
            activeIncident,
            hasTerminalIncident,
            onClassify,
            selectedCategory,
            selectedChips,
            situationNote,
        ],
    );

    const handleCategoryChange = useCallback(
        (nextCategory: SosIncidentCategory) => {
            const prevCategory = selectedCategory;
            setSelectedCategory(nextCategory);
            setDetailsError(null);

            if (activeIncident && !hasTerminalIncident) {
                void onClassify(
                    nextCategory,
                    situationNote.trim() || undefined,
                ).catch((error: unknown) => {
                    setSelectedCategory(prevCategory);
                    setDetailsError(
                        error instanceof Error && error.message
                            ? error.message
                            : 'Could not update emergency category. Please try again.',
                    );
                });
            }
        },
        [
            activeIncident,
            hasTerminalIncident,
            onClassify,
            selectedCategory,
            situationNote,
        ],
    );

    const handleTransmitNotes = useCallback(async () => {
        if (!situationNote.trim() || isUpdatingNote) {
            return;
        }

        setIsUpdatingNote(true);
        setDetailsError(null);

        try {
            if (activeIncident && !hasTerminalIncident) {
                await onClassify(selectedCategory, situationNote.trim());
            }
        } catch (error: unknown) {
            setDetailsError(
                error instanceof Error && error.message
                    ? error.message
                    : 'Could not send note update. Your note is kept here so you can retry.',
            );
        } finally {
            setIsUpdatingNote(false);
        }
    }, [
        activeIncident,
        hasTerminalIncident,
        isUpdatingNote,
        onClassify,
        selectedCategory,
        situationNote,
    ]);

    useEffect(() => {
        let mounted = true;
        void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
            if (mounted) {
                setReduceMotion(enabled);
            }
        });

        const subscription = AccessibilityInfo.addEventListener(
            'reduceMotionChanged',
            setReduceMotion,
        );

        return () => {
            mounted = false;
            subscription.remove();
        };
    }, []);

    useEffect(() => {
        if (!contextInitializedRef.current && jobs.length > 0) {
            contextInitializedRef.current = true;
            setSelectedJobId(jobs[0].id);
            setSelectedAssetId(
                jobs[0].asset_assignments?.[0]?.operational_asset_id ?? null,
            );
        }
    }, [jobs]);

    const clearHold = useCallback(() => {
        if (holdTimerRef.current) {
            clearInterval(holdTimerRef.current);
            holdTimerRef.current = null;
        }
    }, []);

    const completeHold = useCallback(() => {
        if (
            sosEnabled === false ||
            holdCompletedRef.current ||
            isActivating ||
            activeIncident
        ) {
            return;
        }

        holdCompletedRef.current = true;
        clearHold();
        setHoldProgress(1);
        setIsHolding(false);
        // The hold is the deliberate act (FR-SOS-001): send now, then offer
        // a short window to cancel a false alarm.
        setAwaitingDelivery(true);
        setIsActivating(true);
        Vibration.vibrate(90);
        setCancelUntil(Date.now() + SOS_CANCEL_WINDOW_MS);

        void onActivate({
            category: selectedCategory,
            device_activated_at: new Date().toISOString(),
            dispatch_job_id: selectedJobId,
            operational_asset_id: selectedAssetId,
            location: cachedLocation ?? null,
            note: situationNote.trim() || null,
        })
            .catch(() => {
                setAwaitingDelivery(false);
            })
            .finally(() => {
                setIsActivating(false);
                setHoldProgress(0);
                holdCompletedRef.current = false;
            });
    }, [
        activeIncident,
        cachedLocation,
        clearHold,
        isActivating,
        onActivate,
        selectedAssetId,
        selectedCategory,
        selectedJobId,
        situationNote,
        sosEnabled,
    ]);

    const closeCancelWindow = useCallback(() => setCancelUntil(null), []);
    const handleCancelAlert = useCallback(() => {
        setCancelUntil(null);
        setAwaitingDelivery(false);
        void onCancelAlert?.();
    }, [onCancelAlert]);

    const startHold = useCallback(() => {
        if (
            sosEnabled === false ||
            isActivating ||
            activeIncident ||
            holdTimerRef.current
        ) {
            return;
        }

        setIsHolding(true);
        holdCompletedRef.current = false;
        setHoldProgress(0);
        const startedAt = Date.now();
        holdTimerRef.current = setInterval(() => {
            const progress = Math.min(
                1,
                (Date.now() - startedAt) / HOLD_DURATION_MS,
            );
            setHoldProgress(progress);

            if (progress >= 1) {
                completeHold();
            }
        }, HOLD_TICK_MS);
    }, [activeIncident, completeHold, isActivating, sosEnabled]);

    const endHold = useCallback(() => {
        setIsHolding(false);
        clearHold();

        if (!holdCompletedRef.current) {
            setHoldProgress(0);
        }
    }, [clearHold]);

    useEffect(() => clearHold, [clearHold]);

    const escalationDueAt = activeIncident?.escalation_due_at ?? null;
    const trackEscalationCountdown =
        visible &&
        !isTerminalState &&
        Boolean(escalationDueAt) &&
        (deliveryState === 'sending' || deliveryState === 'delivered');

    useEffect(() => {
        if (!trackEscalationCountdown) {
            return;
        }

        const immediate = setTimeout(() => {
            setEscalationNow(Date.now());
        }, 0);
        const timer = setInterval(() => {
            setEscalationNow(Date.now());
        }, 1000);

        return () => {
            clearTimeout(immediate);
            clearInterval(timer);
        };
    }, [trackEscalationCountdown]);

    const handleAccessibilityAction = () => {
        // A screen-reader activation is a deliberate action. It receives the
        // same two-second progress window rather than bypassing the safety hold.
        startHold();
    };

    const insets = useContext(SafeAreaInsetsContext);
    const topInset = insets?.top ?? 0;
    const bottomInset = insets?.bottom ?? 0;
    const secondsLeft = Math.max(1, Math.ceil((1 - holdProgress) * 2));
    const footerPadding = { paddingBottom: Math.max(bottomInset, 12) + 4 };

    const chosenCategory = EMERGENCY_CATEGORIES.find(
        (category) => category.value === selectedCategory,
    );
    const hasDetails =
        Boolean(chosenCategory) ||
        selectedChips.length > 0 ||
        situationNote.trim().length > 0;
    const detailsSummary = [
        chosenCategory?.title,
        selectedChips.length > 0
            ? `${selectedChips.length} hazard${selectedChips.length === 1 ? '' : 's'}`
            : null,
        situationNote.trim() ? '1 note' : null,
    ]
        .filter(Boolean)
        .join(' · ');
    const steps = beacon
        ? sosNextSteps(
              deliveryState as SosSentState,
              activeIncident?.responder?.name ?? null,
              cancelUntil !== null,
              escalationDueAt,
              escalationNow,
          )
        : [];

    const detailsRow = (
        <ListRow
            accessibilityHint="Opens the optional details"
            icon="file-text"
            onPress={() => setDetailsOpen((open) => !open)}
            subtitle={
                isPreparing
                    ? hasDetails
                        ? detailsSummary
                        : 'Optional · type, hazards, a note'
                    : sosDetailsRoute(deliveryState)
            }
            testID="sos-add-details"
            title={isPreparing && hasDetails ? 'Details added' : 'Add details'}
        />
    );

    const details =
        detailsOpen && !hasTerminalIncident ? (
            <SosCategorySelector
                alertSent={!isPreparing}
                disabled={isActivating}
                errorMessage={detailsError}
                isUpdatingNote={isUpdatingNote}
                note={situationNote}
                onChange={handleCategoryChange}
                onNoteChange={setSituationNote}
                onToggleChip={handleToggleChip}
                onTransmitNotes={
                    activeIncident ? handleTransmitNotes : undefined
                }
                selectedChips={selectedChips}
                value={selectedCategory}
            />
        ) : null;

    return (
        <Modal
            accessibilityViewIsModal
            animationType={reduceMotion ? 'none' : 'slide'}
            onRequestClose={onClose}
            transparent={false}
            visible={visible}
        >
            <View style={styles.root} testID="emergency-sos-sheet">
                <View style={[styles.appBar, { paddingTop: topInset }]}>
                    <Text accessibilityRole="header" style={styles.title}>
                        Emergency SOS
                    </Text>
                    <Pressable
                        accessibilityLabel="Close Emergency SOS"
                        accessibilityRole="button"
                        onPress={onClose}
                        style={({ pressed }) => [
                            styles.close,
                            pressed && styles.pressed,
                        ]}
                    >
                        <Icon
                            color={theme.textPrimary}
                            name="close"
                            size={24}
                        />
                    </Pressable>
                </View>

                <ScrollView
                    contentContainerStyle={styles.scroll}
                    contentInsetAdjustmentBehavior="automatic"
                    keyboardDismissMode="on-drag"
                    keyboardShouldPersistTaps="handled"
                    scrollEnabled={!isHolding}
                >
                    {beacon ? (
                        <SosStatusBand copy={beacon} pulse={pulse} />
                    ) : null}

                    <View style={styles.content}>
                        {isSosDisabled ? (
                            <View
                                accessibilityRole="alert"
                                style={styles.errorBanner}
                                testID="sos-disabled-banner"
                            >
                                <Text style={styles.errorBannerTitle}>
                                    Emergency SOS is disabled
                                </Text>
                                <Text style={styles.errorBannerBody}>
                                    Emergency SOS alerts are currently disabled
                                    by operations. Use the direct emergency
                                    contacts below if you need help.
                                </Text>
                            </View>
                        ) : null}

                        {isFailedState ? (
                            <View
                                accessibilityRole="alert"
                                style={styles.errorBanner}
                                testID="sos-failed-error"
                            >
                                <Text style={styles.errorBannerTitle}>
                                    Delivery error
                                </Text>
                                <Text style={styles.errorBannerBody}>
                                    {errorMessage ||
                                        'The server rejected this emergency alert. Retry or contact emergency help directly.'}
                                </Text>
                            </View>
                        ) : null}

                        {isPreparing && !isSosDisabled ? (
                            <SosReadySummary
                                isOnline={isOnline}
                                jobContextLabel={jobContextLabel}
                                locationLabel={locationLabel}
                                locationStatus={locationStatus}
                            >
                                <ListSurface>{detailsRow}</ListSurface>
                                {details}
                            </SosReadySummary>
                        ) : null}

                        {!isPreparing && !isTerminalState && !isFailedState ? (
                            <>
                                {steps.length > 0 ? (
                                    <>
                                        <Text style={styles.section}>
                                            What happens next
                                        </Text>
                                        <ListSurface testID="sos-next-steps">
                                            {steps.map((step) => (
                                                <ListRow
                                                    icon={step.icon}
                                                    key={step.key}
                                                    subtitle={step.subtitle}
                                                    title={step.title}
                                                />
                                            ))}
                                        </ListSurface>
                                    </>
                                ) : null}

                                <Text style={styles.section}>Your alert</Text>
                                <ListSurface>
                                    {locationStatus === 'ready' ? (
                                        <ListRow
                                            icon="location"
                                            subtitle={jobContextLabel}
                                            title={locationLabel}
                                        />
                                    ) : null}
                                    {detailsRow}
                                </ListSurface>
                                {details}
                            </>
                        ) : null}

                        {isTerminalState && activeIncident?.dispatch ? (
                            <Text selectable style={styles.note}>
                                Sent with: job{' '}
                                {activeIncident.dispatch.reference}
                                {activeIncident.asset
                                    ? ` · unit ${activeIncident.asset.code}`
                                    : ''}
                            </Text>
                        ) : null}
                    </View>
                </ScrollView>

                <View style={[styles.footer, footerPadding]}>
                    {cancelUntil !== null && onCancelAlert && !isFailedState ? (
                        <SosCancelWindow
                            onCancel={handleCancelAlert}
                            onExpire={closeCancelWindow}
                            until={cancelUntil}
                        />
                    ) : isSosDisabled ? (
                        <EmergencyContactActions
                            actions={withEmergencyFallback(actions)}
                        />
                    ) : isFailedState ? (
                        <>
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
                                        <Text
                                            style={
                                                styles.failedActionPrimaryText
                                            }
                                        >
                                            Retry
                                        </Text>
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
                                    <Text
                                        style={styles.failedActionSecondaryText}
                                    >
                                        Dismiss
                                    </Text>
                                </Pressable>
                            </View>
                            <EmergencyContactActions
                                actions={withEmergencyFallback(actions)}
                            />
                        </>
                    ) : isPreparing ? (
                        <>
                            <SosHoldButton
                                isActivating={isActivating}
                                isHolding={isHolding}
                                onAccessibilityAction={
                                    handleAccessibilityAction
                                }
                                onPressIn={startHold}
                                onPressOut={endHold}
                                progress={holdProgress}
                                secondsLeft={secondsLeft}
                            />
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
                        </>
                    ) : isTerminalState ? (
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
                    ) : (
                        <EmergencyContactActions
                            actions={withEmergencyFallback(actions)}
                            muted={deliveryState === 'acknowledged'}
                        />
                    )}
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        root: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        appBar: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            minHeight: 56,
            paddingLeft: 16,
            paddingRight: 4,
        },
        title: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 18,
            fontWeight: '700',
        },
        close: {
            alignItems: 'center',
            borderRadius: 24,
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
        scroll: {
            paddingBottom: 24,
        },
        content: {
            paddingHorizontal: 16,
        },
        section: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
            marginTop: 24,
        },
        note: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            marginTop: 12,
        },
        footer: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 8,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 12,
            textAlign: 'center',
        },
        hintAlert: {
            color: theme.hazardRedText,
            fontWeight: '700',
        },
        done: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        doneText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        errorBanner: {
            backgroundColor: theme.hazardRedLight,
            borderColor: theme.hazardRed,
            borderRadius: 12,
            borderWidth: 1,
            gap: 4,
            marginTop: 16,
            padding: 14,
        },
        errorBannerTitle: {
            color: theme.hazardRedText,
            fontSize: 15,
            fontWeight: '700',
        },
        errorBannerBody: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        failedActionsRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 4,
        },
        failedActionPrimary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        failedActionPrimaryText: {
            color: theme.surfaceDark,
            fontSize: 15,
            fontWeight: '700',
        },
        failedActionSecondary: {
            alignItems: 'center',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        failedActionSecondaryText: {
            color: theme.textPrimary,
            fontSize: 15,
            fontWeight: '600',
        },
    });
