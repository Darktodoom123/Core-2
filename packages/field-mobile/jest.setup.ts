/* eslint-disable @typescript-eslint/no-require-imports */
import * as matchers from '@testing-library/react-native/matchers';

expect.extend(matchers);

Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: jest.fn(),
    writable: true,
});

jest.mock('expo-secure-store', () => ({
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    deleteItemAsync: jest.fn(),
    getItemAsync: jest.fn(),
    setItemAsync: jest.fn(),
}));

jest.mock('expo-crypto', () => ({
    randomUUID: jest.fn(() => '157849b3-e318-4892-88e6-3f705394d299'),
}));

jest.mock('react-native-safe-area-context', () => {
    const safeAreaMock = jest.requireActual(
        'react-native-safe-area-context/jest/mock',
    );

    return safeAreaMock.default;
});

jest.mock('react-native-webview', () => {
    const React = require('react');
    const { View } = require('react-native');

    return {
        WebView: (props: any) =>
            React.createElement(View, { testID: 'mock-webview', ...props }),
    };
});

jest.mock('@expo/vector-icons', () => {
    const React = require('react');
    const { Text } = require('react-native');

    return {
        Ionicons: (props: any) =>
            React.createElement(
                Text,
                { testID: `icon-ionicons-${props.name}`, ...props },
                props.name,
            ),
        MaterialCommunityIcons: (props: any) =>
            React.createElement(
                Text,
                { testID: `icon-mci-${props.name}`, ...props },
                props.name,
            ),
    };
});

jest.mock('expo-location', () => ({
    Accuracy: {
        Lowest: 1,
        Low: 2,
        Balanced: 3,
        High: 4,
        Highest: 5,
        BestForNavigation: 6,
    },
    getForegroundPermissionsAsync: jest.fn(async () => ({
        granted: true,
        canAskAgain: true,
        status: 'granted',
        expires: 'never',
    })),
    requestForegroundPermissionsAsync: jest.fn(async () => ({
        granted: true,
        canAskAgain: true,
        status: 'granted',
        expires: 'never',
    })),
    getBackgroundPermissionsAsync: jest.fn(async () => ({
        granted: true,
        canAskAgain: true,
        status: 'granted',
        expires: 'never',
    })),
    requestBackgroundPermissionsAsync: jest.fn(async () => ({
        granted: true,
        canAskAgain: true,
        status: 'granted',
        expires: 'never',
    })),
    getLastKnownPositionAsync: jest.fn(async () => null),
    getCurrentPositionAsync: jest.fn(async () => ({
        coords: {
            latitude: 14.6091,
            longitude: 121.0223,
            accuracy: 10,
            altitude: 20,
            altitudeAccuracy: 5,
            heading: 0,
            speed: 0,
        },
        timestamp: Date.now(),
    })),
    reverseGeocodeAsync: jest.fn(async () => [
        {
            city: 'Quezon City',
            subregion: 'Metro Manila',
            district: 'Diliman',
            region: 'NCR',
            country: 'Philippines',
            postalCode: '1101',
            name: 'Quezon City',
            isoCountryCode: 'PH',
            timezone: 'Asia/Manila',
            street: null,
            streetNumber: null,
            formattedAddress: 'Quezon City, Metro Manila, Philippines',
        },
    ]),
    hasStartedLocationUpdatesAsync: jest.fn(async () => false),
    startLocationUpdatesAsync: jest.fn(async () => undefined),
    stopLocationUpdatesAsync: jest.fn(async () => undefined),
}));

const mockFileSystem = {
    documentDirectory: 'file:///mock/data/user/0/com.core2.fieldmobile/files/',
    EncodingType: {
        Base64: 'base64',
        UTF8: 'utf8',
    },
    makeDirectoryAsync: jest.fn(async () => undefined),
    copyAsync: jest.fn(async () => undefined),
    writeAsStringAsync: jest.fn(async () => undefined),
    readAsStringAsync: jest.fn(async () => 'mock-base64'),
    getInfoAsync: jest.fn(async (uri: string) => ({
        exists: true,
        isDirectory: false,
        size: 1024,
        uri,
    })),
    deleteAsync: jest.fn(async () => undefined),
};

jest.mock('expo-file-system', () => mockFileSystem);
jest.mock('expo-file-system/legacy', () => mockFileSystem);

const mockExpoNotifications = {
    getPermissionsAsync: jest.fn(async () => ({
        status: 'granted',
        granted: true,
        canAskAgain: true,
        expires: 'never',
    })),
    requestPermissionsAsync: jest.fn(async () => ({
        status: 'granted',
        granted: true,
        canAskAgain: true,
        expires: 'never',
    })),
    getExpoPushTokenAsync: jest.fn(async () => ({
        data: 'ExponentPushToken[mock-field-device-token]',
        type: 'expo',
    })),
    setNotificationChannelAsync: jest.fn(async () => null),
    setNotificationHandler: jest.fn(),
    addNotificationReceivedListener: jest.fn(() => ({
        remove: jest.fn(),
    })),
    addNotificationResponseReceivedListener: jest.fn(() => ({
        remove: jest.fn(),
    })),
    getLastNotificationResponseAsync: jest.fn(async () => null),
    addPushTokenListener: jest.fn(() => ({
        remove: jest.fn(),
    })),
    AndroidImportance: {
        MAX: 5,
        HIGH: 4,
        DEFAULT: 3,
        LOW: 2,
        MIN: 1,
        NONE: 0,
    },
};

jest.mock('expo-notifications', () => mockExpoNotifications);

const mockExpoUpdates = {
    __esModule: true,
    isEnabled: false,
    channel: null as string | null,
    updateId: null as string | null,
    runtimeVersion: '1.1.0' as string | null,
    createdAt: null as Date | null,
    isEmbeddedLaunch: true,
    isEmergencyLaunch: false,
    emergencyLaunchReason: null as string | null,
    launchDuration: null as number | null,
    checkAutomatically: 'ON_LOAD',
    manifest: {},
    checkForUpdateAsync: jest.fn(async () => ({
        isAvailable: false,
        manifest: undefined,
        isRollBackToEmbedded: false,
        reason: 'noUpdateAvailableOnServer',
    })),
    fetchUpdateAsync: jest.fn(async () => ({
        isNew: false,
        manifest: undefined,
        isRollBackToEmbedded: false,
    })),
    reloadAsync: jest.fn(async () => undefined),
    useUpdates: jest.fn(() => ({
        currentlyRunning: {
            updateId: undefined,
            channel: undefined,
            createdAt: undefined,
            isEmbeddedLaunch: true,
            isEmergencyLaunch: false,
            emergencyLaunchReason: null,
            runtimeVersion: '1.1.0',
            manifest: {},
        },
        isStartupProcedureRunning: false,
        availableUpdate: undefined,
        downloadedUpdate: undefined,
        isUpdateAvailable: false,
        isUpdatePending: false,
        isChecking: false,
        isDownloading: false,
        isRestarting: false,
        restartCount: 0,
        checkError: undefined,
        downloadError: undefined,
        lastCheckForUpdateTimeSinceRestart: undefined,
        downloadProgress: undefined,
    })),
};

jest.mock('expo-updates', () => mockExpoUpdates);

jest.mock('expo-constants', () => ({
    __esModule: true,
    default: {
        expoConfig: {
            // A real build carries the app.json version.
            version: require('./app.json').expo.version,
            extra: {
                eas: {
                    projectId: '157849b3-e318-4892-88e6-3f705394d299',
                },
            },
        },
        easConfig: {
            projectId: '157849b3-e318-4892-88e6-3f705394d299',
        },
    },
}));
