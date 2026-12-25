import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import { deriveDvirStatusFromInspections } from '../../screens/dvir/dvir-readiness';
import { serverClockOffsetMs } from '../../screens/hos/hos-duty-command';
import {
    registerDevicePushToken,
    requestNotificationPermissions,
} from '../../services/notificationService';
import { placeLabel, resolvePlace } from '../../services/placeNames';
import type { SosIncident } from '../../types/index';
import type { captureBoundedEmergencyLocation } from '../emergencyLocation';
import { mapHosCycleHistory } from '../hosCycleHistory';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { UnitLocationAndSosState } from './useUnitLocationAndSos';

export function useFieldStatusRefresh({
    status,
    apiClient,
    isOnline,
    setActiveSosIncident,
    clientVersionTag,
    serverClockOffsetRef,
    setTimelineHistory,
    applyShift,
    rememberShift,
    setDvirStatus,
    setWeather,
    setIsLoadingWeather,
    setWeatherError,
    setPushNotificationsEnabled,
    isUnitLinked,
    getCurrentLocation,
}: NavigatorCoreState & UnitLocationAndSosState) {
    const handleRequestPushPermissions = useCallback(async () => {
        const granted = await requestNotificationPermissions();
        setPushNotificationsEnabled(granted);

        if (granted) {
            void registerDevicePushToken(
                apiClient,
                clientVersionTag,
                Platform.OS === 'ios' ? 'ios' : 'android',
            );
        }
    }, [apiClient, clientVersionTag, setPushNotificationsEnabled]);

    const refreshWeather = useCallback(async () => {
        if (!isUnitLinked) {
            return;
        }

        setIsLoadingWeather(true);
        setWeatherError(null);

        try {
            let lat: number;
            let lon: number;

            try {
                const loc = await getCurrentLocation(false);

                if (
                    loc?.latitude === undefined ||
                    loc?.longitude === undefined ||
                    loc?.latitude === null ||
                    loc?.longitude === null
                ) {
                    throw new Error('Device GPS location is unavailable.');
                }

                lat = loc.latitude;
                lon = loc.longitude;
            } catch (geoErr) {
                const raw =
                    geoErr instanceof Error ? geoErr.message.toLowerCase() : '';
                let friendly =
                    'Turn on GPS or step into an open area, then tap retry.';

                if (
                    raw.includes('permission') ||
                    raw.includes('denied') ||
                    raw.includes('settings')
                ) {
                    friendly =
                        'Allow location in your phone settings to see site wind and safety.';
                }

                setWeatherError(friendly);
                setWeather(null);

                return;
            }

            try {
                const [placeResult, weatherResult] = await Promise.allSettled([
                    resolvePlace(lat, lon),
                    apiClient.fetchLocationWeather(lat, lon),
                ]);

                if (weatherResult.status === 'rejected') {
                    throw weatherResult.reason;
                }

                const data = weatherResult.value;
                const nearest =
                    placeResult.status === 'fulfilled'
                        ? placeLabel(placeResult.value)
                        : null;

                // Nearest address only; never coordinates dressed as a name.
                data.location_name =
                    nearest ?? (data.location_name?.trim() || null);

                setWeather(data);
                setWeatherError(null);
            } catch {
                setWeatherError(
                    'Check your Wi-Fi or cellular data, then tap retry.',
                );
                setWeather(null);
            }
        } finally {
            setIsLoadingWeather(false);
        }
    }, [
        apiClient,
        getCurrentLocation,
        isUnitLinked,
        setIsLoadingWeather,
        setWeather,
        setWeatherError,
    ]);

    const refreshHosClocks = useCallback(async () => {
        if (status !== 'authenticated' || isOnline !== true) {
            return;
        }

        try {
            const currentShift = await apiClient.fetchCurrentHosShift();

            try {
                const cycleHistory = await apiClient.fetchHosCycleHistory(8);
                setTimelineHistory(mapHosCycleHistory(cycleHistory));
            } catch {
                // Keep the last server-accepted history when the audit request
                // is temporarily unavailable.
            }

            serverClockOffsetRef.current = serverClockOffsetMs(
                currentShift?.clocks?.server_time,
                Date.now(),
            );

            if (currentShift?.clocks) {
                applyShift(currentShift);
                rememberShift(currentShift);
            }
        } catch {
            // Keep local shift info if offline or fetch fails
        }
    }, [
        apiClient,
        applyShift,
        isOnline,
        rememberShift,
        status,
        serverClockOffsetRef,
        setTimelineHistory,
    ]);

    const enrichSosLocation = useCallback(
        async (
            incident: SosIncident | null,
            commandId: string,
            locationPromise: ReturnType<typeof captureBoundedEmergencyLocation>,
        ) => {
            if (!incident || incident.location) {
                return;
            }

            const location = await locationPromise;

            if (!location) {
                return;
            }

            try {
                setActiveSosIncident(
                    await apiClient.updateSosLocation(
                        incident.id,
                        location,
                        commandId,
                    ),
                );
            } catch {
                // Delivery remains truthful; an optional location
                // enrichment failure does not undo the alert.
            }
        },
        [apiClient, setActiveSosIncident],
    );

    const dvirTargetRef = useRef<{
        assetId: number | null;
        assetCode: string | null;
        shiftStartedAt: string | null;
    }>({
        assetId: null,
        assetCode: null,
        shiftStartedAt: null,
    });

    const refreshDvirStatus = useCallback(async () => {
        if (status !== 'authenticated' || isOnline !== true) {
            return;
        }

        const target = dvirTargetRef.current;

        if (!target.assetId && !target.assetCode) {
            return;
        }

        try {
            const response = await apiClient.fetchDvirInspections(
                2,
                target.assetId ?? undefined,
            );

            if (Array.isArray(response?.inspections)) {
                setDvirStatus(
                    deriveDvirStatusFromInspections(response.inspections, {
                        assetCode: target.assetCode,
                        assetId: target.assetId,
                        shiftStartedAt: target.shiftStartedAt,
                    }),
                );
            }
        } catch {
            // Keep last known DVIR readiness when offline or inspections endpoint is unavailable.
        }
    }, [apiClient, isOnline, status, setDvirStatus]);

    return {
        handleRequestPushPermissions,
        refreshWeather,
        refreshHosClocks,
        enrichSosLocation,
        dvirTargetRef,
        refreshDvirStatus,
    };
}

export type FieldStatusRefreshState = ReturnType<typeof useFieldStatusRefresh>;
