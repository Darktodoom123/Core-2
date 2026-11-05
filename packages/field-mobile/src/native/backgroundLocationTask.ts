import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { resolveApiBaseUrl } from '../auth/config';
import { defaultTokenStorage } from '../auth/tokenStorage';
import { defaultNetworkMonitor } from '../connectivity/networkMonitor';
import { FieldApiClient } from '../services/apiClient';
import { CommandOutboxManager } from '../services/commandOutbox';
import {
    createDefaultOutboxRepository,
    ExpoPayloadHasher,
} from '../storage/outboxRepository';
import {
    clearBackgroundLocationContext,
    loadBackgroundLocationContext,
    saveBackgroundLocationContext,
} from './backgroundLocationContext';
import type { BackgroundLocationContext } from './backgroundLocationContext';
import { createBackgroundLocationTaskExecutor } from './backgroundLocationExecutor';
import type { BackgroundLocationTaskData } from './backgroundLocationExecutor';
import { createBackgroundOutboxDrain } from './backgroundOutboxDrain';

export const FIELD_BACKGROUND_LOCATION_TASK = 'core2-field-background-location';

const backgroundOutbox = new CommandOutboxManager({
    repository: createDefaultOutboxRepository(),
    hasher: new ExpoPayloadHasher(),
});

const drainBackgroundOutbox = createBackgroundOutboxDrain({
    getToken: () => defaultTokenStorage.getToken(),
    isOnline: () => defaultNetworkMonitor.fetchIsOnline(),
    // Built per run: a missing API address then fails one send, not startup.
    createClient: (token) =>
        new FieldApiClient({
            baseUrl: resolveApiBaseUrl(),
            getToken: () => token,
        }),
    outbox: backgroundOutbox,
});

const executeBackgroundLocationTask = createBackgroundLocationTaskExecutor({
    loadContext: loadBackgroundLocationContext,
    outbox: backgroundOutbox,
    drain: async () => {
        const outcome = await drainBackgroundOutbox();

        if (outcome.status === 'failed') {
            console.warn('Background outbox send failed:', outcome.error);
        }

        return outcome;
    },
});

let registrationOperation = Promise.resolve();

function enqueueRegistrationOperation(
    operation: () => Promise<void>,
): Promise<void> {
    const next = registrationOperation.then(operation);
    registrationOperation = next.catch(() => undefined);

    return next;
}

// Expo requires this registration at module scope because the task can run
// after the React tree has been suspended or the app process has been rebuilt.
TaskManager.defineTask<BackgroundLocationTaskData>(
    FIELD_BACKGROUND_LOCATION_TASK,
    executeBackgroundLocationTask,
);

export async function registerBackgroundLocationUpdates(
    context: BackgroundLocationContext,
): Promise<void> {
    return enqueueRegistrationOperation(async () => {
        const foreground = await Location.getForegroundPermissionsAsync();
        const background = await Location.getBackgroundPermissionsAsync();

        if (!foreground.granted || !background.granted) {
            throw new Error(
                'Foreground and background location permissions are required for background tracking.',
            );
        }

        await saveBackgroundLocationContext(context);

        try {
            const alreadyStarted =
                await Location.hasStartedLocationUpdatesAsync(
                    FIELD_BACKGROUND_LOCATION_TASK,
                );

            if (!alreadyStarted) {
                await Location.startLocationUpdatesAsync(
                    FIELD_BACKGROUND_LOCATION_TASK,
                    {
                        // GPS, not Wi-Fi or cell: a site pin needs metres, not ~100 m.
                        accuracy: Location.Accuracy.High,
                        timeInterval: 15_000,
                        distanceInterval: 0,
                        deferredUpdatesInterval: 15_000,
                        pausesUpdatesAutomatically: false,
                        foregroundService: {
                            notificationTitle:
                                'Alibaton location sharing active',
                            notificationBody:
                                'Location updates are queued securely for the active assignment.',
                            killServiceOnDestroy: true,
                        },
                    },
                );
            }
        } catch (error: unknown) {
            await clearBackgroundLocationContext();

            throw error;
        }
    });
}

export async function stopBackgroundLocationUpdates(): Promise<void> {
    return enqueueRegistrationOperation(async () => {
        try {
            const alreadyStarted =
                await Location.hasStartedLocationUpdatesAsync(
                    FIELD_BACKGROUND_LOCATION_TASK,
                );

            if (alreadyStarted) {
                await Location.stopLocationUpdatesAsync(
                    FIELD_BACKGROUND_LOCATION_TASK,
                );
            }
        } finally {
            await clearBackgroundLocationContext();
            backgroundOutbox.deactivateActor();
        }
    });
}
