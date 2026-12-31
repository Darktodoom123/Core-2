import {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { AccessibilityInfo, Animated, Vibration } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { usePlaceName } from '../../services/placeNames';
import { useTheme, useThemedStyles } from '../../theme';
import type {
    SosIncidentCategory,
    SosLocationSnapshot,
} from '../../types/index';
import { ListRow } from '../common/list-row';
import { createStyles } from './emergency-sos-sheet-styles';
import { HOLD_DURATION_MS, HOLD_TICK_MS } from './emergency-sos-sheet-types';
import type { EmergencySosSheetProps } from './emergency-sos-sheet-types';
import { SOS_CANCEL_WINDOW_MS } from './sos-cancel-window';
import {
    EMERGENCY_CATEGORIES,
    SosCategorySelector,
    SITUATION_CHIPS,
} from './sos-category-selector';
import { SOS_BAND_COPY, sosDetailsRoute, sosNextSteps } from './sos-copy';
import type { SosSentState } from './sos-copy';
import { LOCATION_REFRESH_MS, preferLocationFix } from './sos-location';

export function useEmergencySosSheet({
    visible,
    jobs,
    activeIncident,
    deliveryState,
    repeatPress = null,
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
}: EmergencySosSheetProps) {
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
    const [isRepeatPress, setIsRepeatPress] = useState(false);
    const [cancelUntil, setCancelUntil] = useState<number | null>(null);
    const [escalationNow, setEscalationNow] = useState(() => Date.now());
    const [reduceMotion, setReduceMotion] = useState(false);
    const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const holdCompletedRef = useRef(false);
    // The hold timer outlives the render that started it, so it sends through
    // this ref: a GPS fix or an incident that arrives mid-hold still counts.
    const completeHoldRef = useRef<() => void>(() => {});
    const alertShownRef = useRef(false);
    const pressCountRef = useRef(0);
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
                setIsActivating(false);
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

    // The sheet stays mounted between alerts, so the details of one alert must
    // not be sent with the next.
    const resetDetails = useCallback(() => {
        setSelectedCategory('unclassified');
        setSelectedChips([]);
        setSituationNote('');
        setDetailsOpen(false);
        setDetailsError(null);
    }, []);

    const hasTerminalIncident =
        activeIncident?.status === 'resolved' ||
        activeIncident?.status === 'cancelled';
    const isTerminalState =
        hasTerminalIncident ||
        deliveryState === 'resolved' ||
        deliveryState === 'cancelled';
    const isFailedState = !activeIncident && deliveryState === 'failed';
    // An alert that expired or was never confirmed is over for this phone: the
    // sheet says so and is ready for a new one at once.
    const isReadyForNew =
        !activeIncident &&
        (deliveryState === 'preparing' ||
            deliveryState === 'expired' ||
            deliveryState === 'unresolved');
    const isSosDisabled = sosEnabled === false && isReadyForNew;
    const isPreparing = isReadyForNew && !isActivating && !awaitingDelivery;
    const isAlertOut = !isReadyForNew && !isFailedState && !isTerminalState;

    useEffect(() => {
        if (isAlertOut) {
            // "Sending" can still fail before anything is saved; the operator
            // then retries with the details they already typed.
            if (activeIncident || deliveryState !== 'sending') {
                alertShownRef.current = true;
            }
        } else if (alertShownRef.current || isFailedState) {
            alertShownRef.current = false;
            queueMicrotask(resetDetails);
        }
    }, [
        activeIncident,
        deliveryState,
        isAlertOut,
        isFailedState,
        resetDetails,
    ]);

    const beacon =
        deliveryState !== 'preparing' ? SOS_BAND_COPY[deliveryState] : null;
    const beaconIsLive =
        beacon !== null &&
        (beacon.tone === 'critical' || beacon.tone === 'pending') &&
        !isTerminalState &&
        !isFailedState;

    useEffect(() => {
        if (hasTerminalIncident) {
            return;
        }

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
        hasTerminalIncident,
    ]);

    useEffect(() => {
        if (!visible || !onGetLocation) {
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
    }, [onGetLocation, visible]);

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
        if (holdCompletedRef.current) {
            return;
        }

        if (sosEnabled === false || isActivating) {
            clearHold();
            setIsHolding(false);
            setHoldProgress(0);

            return;
        }

        holdCompletedRef.current = true;
        pressCountRef.current += 1;
        const press = pressCountRef.current;
        clearHold();
        setHoldProgress(1);
        setIsHolding(false);
        // The hold is the deliberate act (FR-SOS-001): send now, then offer
        // a short window to cancel a false alarm.
        setAwaitingDelivery(true);
        setIsActivating(true);
        setIsRepeatPress(isAlertOut);
        setDetailsError(null);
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
                // A newer press owns the hold control by now.
                if (pressCountRef.current !== press) {
                    return;
                }

                setIsActivating(false);
                setHoldProgress(0);
                holdCompletedRef.current = false;
            });
    }, [
        cachedLocation,
        clearHold,
        isActivating,
        isAlertOut,
        onActivate,
        selectedAssetId,
        selectedCategory,
        selectedJobId,
        situationNote,
        sosEnabled,
    ]);

    useEffect(() => {
        completeHoldRef.current = completeHold;
    }, [completeHold]);

    // A send can hang for a minute on a poor connection. Once the cancel
    // window is over the operator can press again instead of waiting for it.
    const closeCancelWindow = useCallback(() => {
        setCancelUntil(null);
        setIsActivating(false);
        setHoldProgress(0);
    }, []);
    const handleCancelAlert = useCallback(() => {
        closeCancelWindow();
        setAwaitingDelivery(false);
        void Promise.resolve(onCancelAlert?.()).then(
            () => {
                // Calling off a repeat leaves the first alert and its details.
                if (!isRepeatPress) {
                    resetDetails();
                }
            },
            () => {
                setDetailsOpen(true);
                setDetailsError(
                    'The alert could not be cancelled and may still be active. Tell your manager it was a false alarm.',
                );
            },
        );
    }, [closeCancelWindow, isRepeatPress, onCancelAlert, resetDetails]);

    const startHold = useCallback(() => {
        if (sosEnabled === false || isActivating || holdTimerRef.current) {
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
                completeHoldRef.current();
            }
        }, HOLD_TICK_MS);
    }, [isActivating, sosEnabled]);

    const endHold = useCallback(() => {
        setIsHolding(false);
        clearHold();

        if (!holdCompletedRef.current) {
            setHoldProgress(0);
        }
    }, [clearHold]);

    // The sheet stays mounted while hidden, so closing it has to stop the hold
    // itself: pressOut may never arrive, and a screen-reader hold has none.
    useEffect(() => {
        if (!visible) {
            return;
        }

        return () => {
            clearHold();
            queueMicrotask(() => {
                setIsHolding(false);
                setHoldProgress(0);
            });
        };
    }, [clearHold, visible]);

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

    return {
        visible,
        jobs,
        activeIncident,
        deliveryState,
        repeatPress,
        sosEnabled,
        errorMessage,
        isOnline,
        actions,
        onClose,
        onDone,
        onRetryFailed,
        onDismissFailed,
        onActivate,
        onClassify,
        onCancelAlert,
        onGetLocation,
        theme,
        styles,
        detailsOpen,
        setDetailsOpen,
        cachedLocation,
        setCachedLocation,
        locationFailed,
        setLocationFailed,
        selectedJobId,
        setSelectedJobId,
        selectedAssetId,
        setSelectedAssetId,
        selectedCategory,
        setSelectedCategory,
        selectedChips,
        setSelectedChips,
        situationNote,
        setSituationNote,
        isUpdatingNote,
        setIsUpdatingNote,
        detailsError,
        setDetailsError,
        holdProgress,
        setHoldProgress,
        isActivating,
        setIsActivating,
        isHolding,
        setIsHolding,
        cancelUntil,
        setCancelUntil,
        escalationNow,
        setEscalationNow,
        reduceMotion,
        setReduceMotion,
        holdTimerRef,
        holdCompletedRef,
        contextInitializedRef,
        pulse,
        selectedJob,
        selectedAssetCode,
        jobContextLabel,
        locationStatus,
        nearestPlace,
        accuracyText,
        locationLabel,
        awaitingDelivery,
        setAwaitingDelivery,
        hasTerminalIncident,
        isSosDisabled,
        isFailedState,
        isPreparing,
        isTerminalState,
        isAlertOut,
        isRepeatPress,
        beacon,
        beaconIsLive,
        handleToggleChip,
        handleCategoryChange,
        handleTransmitNotes,
        clearHold,
        completeHold,
        closeCancelWindow,
        handleCancelAlert,
        startHold,
        endHold,
        escalationDueAt,
        trackEscalationCountdown,
        handleAccessibilityAction,
        insets,
        topInset,
        bottomInset,
        secondsLeft,
        footerPadding,
        chosenCategory,
        hasDetails,
        detailsSummary,
        steps,
        detailsRow,
        details,
    };
}

export type EmergencySosSheetState = ReturnType<typeof useEmergencySosSheet>;
